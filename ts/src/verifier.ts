/**
 * Verifier: parses a Realm-ID-issued JWT, resolves kid -> public key from the
 * realm's JWKS, validates the RSA signature, and checks issuer/audience/exp.
 *
 * SPEC §2 lists what is cached (the JWKS: 10 min TTL, unknown-kid forces a
 * bounded refetch; other caches are described where their feature is).
 * Audience can be auto-discovered (realm metadata) when not pinned in config.
 */

import { RealmError, type ErrorCode } from "./errors.js";
import type { Claims } from "./claims.js";
import { checkPayloadKeys } from "./custom-claims.js";
import type { Logger } from "./logger.js";
import { NOOP_LOGGER } from "./logger.js";
import { sessionKeyOf } from "./session-store.js";

export interface VerifierConfig {
  /** Issuer host, no trailing slash. e.g. "https://auth.realmid.dev" */
  baseUrl: string;
  /**
   * The host the issuer stamps into `iss` (SPEC §1). Default: `baseUrl`. Only the `iss`
   * check reads it; every fetch stays on `baseUrl`. Trailing slash trimmed; blank = unset.
   */
  issuerUrl?: string;
  /** The realm this verifier serves, REQUIRED: an `iss` naming another realm is `wrong_issuer` (SPEC §5). Blank is refused at construction. */
  realmId: string;
  /**
   * Pinned audience. Optional — if omitted, the verifier calls
   * `audienceResolver` lazily on first verify (and caches per realm).
   */
  audience?: string;
  /** Resolver invoked when no audience is pinned. Result is cached. */
  audienceResolver?: (realmId: string) => Promise<string>;
  /** Optional fetch override. Default: globalThis.fetch */
  fetch?: typeof fetch;
  /** JWKS cache TTL in ms. Default 10m. */
  cacheTtlMs?: number;
  /** Bound on one JWKS fetch, in ms; a slower endpoint fails `jwks_fetch_failed`. Default 5000 (java's bound). */
  jwksTimeoutMs?: number;
  /** Clock skew leeway in seconds. Default 30. */
  leewaySeconds?: number;
  /** Clock override for tests. Default () => new Date(). */
  now?: () => Date;
  /** Optional logger. Default no-op. */
  logger?: Logger;
  /**
   * Optional shared revocation cache consulted after signature + claim
   * checks (ADR-041 follow-up). Cache hit on the JWT's `jti` → reject
   * as `unauthorized`. Nil → no-op.
   */
  revocation?: import("./revocation.js").RevocationCache;
  /**
   * Optional SUBJECT-keyed authority cache consulted after the jti denylist
   * (ADR-107). A token whose `iat` predates the subject's marker is rejected
   * as `token_stale`. Undefined → no-op.
   */
  authority?: import("./authority.js").AuthorityCache;
  /**
   * Replaces the JWKS fetch entirely: resolves the verifying key for (realm, kid) from a source the
   * caller owns, and never touches the issuer's JWKS (split signing, SPEC §14.4, R39). It throws
   * the coded error itself (`unpinned_kid`, `share_load_failed`).
   */
  keyResolver?: (realmId: string, kid: string) => Promise<CryptoKey>;
}

export interface VerifyOptions {
  /** Per-call audience override (skips resolver/pinned aud). */
  audience?: string;
}

interface CachedKeys {
  keys: Map<string, CryptoKey>;
  fetchedAt: number;
}

/** Shortest gap between two JWKS fetches that an unknown kid may trigger. */
const UNKNOWN_KID_REFETCH_MS = 5000;

export class Verifier {
  private readonly baseUrl: string;
  private readonly issuerUrl: string;
  private readonly realmId: string;
  private readonly audiencePinned?: string;
  private readonly resolver?: (realmId: string) => Promise<string>;
  private readonly fetchImpl: typeof fetch;
  private readonly cacheTtlMs: number;
  private readonly jwksTimeoutMs: number;
  private readonly leewaySeconds: number;
  private readonly now: () => Date;
  private readonly cache = new Map<string, CachedKeys>();
  private readonly attempts = new Map<string, { at: number; err?: unknown }>();
  private readonly inflight = new Map<string, Promise<Map<string, CryptoKey>>>();
  private readonly audCache = new Map<string, string>();
  private readonly logger: Logger;
  private readonly revocation?: import("./revocation.js").RevocationCache;
  private readonly authority?: import("./authority.js").AuthorityCache;
  private readonly keyResolver?: (realmId: string, kid: string) => Promise<CryptoKey>;

  constructor(cfg: VerifierConfig) {
    if (!cfg.baseUrl) throw new Error("realmid: baseUrl required");
    // SPEC §5: a verifier is always bound to one realm; there is no realm-less form.
    if (typeof cfg.realmId !== "string" || cfg.realmId.trim() === "") throw new Error("realmid: realmId required");
    if (!cfg.audience && !cfg.audienceResolver) {
      throw new Error("realmid: audience or audienceResolver required");
    }
    this.baseUrl = cfg.baseUrl.replace(/\/+$/, "");
    // SPEC §1: issuerUrl defaults to baseUrl; blank/whitespace is unset.
    this.issuerUrl = (cfg.issuerUrl ?? "").trim().replace(/\/+$/, "") || this.baseUrl;
    this.realmId = cfg.realmId.trim();
    this.audiencePinned = cfg.audience;
    this.resolver = cfg.audienceResolver;
    this.fetchImpl = cfg.fetch ?? globalThis.fetch.bind(globalThis);
    this.cacheTtlMs = cfg.cacheTtlMs ?? 10 * 60 * 1000;
    this.jwksTimeoutMs = cfg.jwksTimeoutMs ?? 5_000;
    if (!Number.isFinite(this.jwksTimeoutMs) || this.jwksTimeoutMs <= 0) {
      throw new Error("realmid: jwksTimeoutMs must be a positive number");
    }
    this.leewaySeconds = cfg.leewaySeconds ?? 30;
    this.now = cfg.now ?? (() => new Date());
    this.logger = cfg.logger ?? NOOP_LOGGER;
    this.revocation = cfg.revocation;
    this.authority = cfg.authority;
    this.keyResolver = cfg.keyResolver;
  }

  async verify(token: string, opts?: VerifyOptions): Promise<Claims> {
    try {
      return await this.verifyInner(token, opts);
    } catch (e) {
      if (e instanceof RealmError) {
        this.logger.error("realmid: verify failed", { code: e.code, message: e.message });
      }
      throw e;
    }
  }

  private async verifyInner(token: string, opts?: VerifyOptions): Promise<Claims> {
    const { header, claims, signedInput, signature } = parseToken(token);

    if (header.alg !== "RS256") {
      throw rerr("wrong_algorithm", `unexpected alg: ${header.alg}`);
    }
    if (typeof claims.iss !== "string") {
      throw rerr("malformed", "iss missing");
    }

    // §5.1.1: only an ACCESS token verifies. Before the kid lookup, so a wrongly
    // typed token never triggers a JWKS fetch. No trimming; ASCII lower-casing.
    const typ = (header as { typ?: unknown }).typ;
    const typOk = typeof typ === "string" && ["jwt", "at+jwt", "application/at+jwt"].includes(typ.toLowerCase());
    if (!typOk) {
      throw rerr("malformed", `unexpected token type: ${typeof typ === "string" ? typ : "<absent>"}`);
    }

    const realmId = extractRealmId(claims.iss);
    // SPEC §5: iss must be ${issuerUrl}/${realmId}. Checked before any key is resolved, so a token
    // naming another realm never triggers a JWKS fetch. Only the received iss is named.
    if (!claims.iss.startsWith(this.issuerUrl + "/") || realmId !== this.realmId) {
      throw rerr("wrong_issuer", `iss mismatch: ${claims.iss}`);
    }
    const key = await this.resolveKey(realmId, header.kid);

    const ok = await globalThis.crypto.subtle.verify(
      { name: "RSASSA-PKCS1-v1_5" },
      key,
      signature as BufferSource,
      signedInput as BufferSource,
    );
    if (!ok) throw rerr("bad_signature", "signature invalid");

    const expectedAud = await this.expectedAudience(realmId, opts?.audience);
    if (claims.aud !== expectedAud) {
      throw rerr("wrong_audience", `aud mismatch: ${claims.aud}`);
    }

    const now = Math.floor(this.now().getTime() / 1000);
    const leeway = this.leewaySeconds;
    if (typeof claims.exp === "number" && now - leeway >= claims.exp) {
      throw rerr("expired", "token expired");
    }
    if (typeof claims.nbf === "number" && now + leeway < claims.nbf) {
      throw rerr("not_yet_valid", "token not yet valid");
    }

    // §5.1: a blank/absent sub is refused BEFORE either cache, so it can never
    // skip the ADR-107 demotion check. ASCII whitespace only (not U+00A0).
    if (typeof claims.sub !== "string" || /^[ \t\n\r\f\v]*$/.test(claims.sub)) {
      throw rerr("malformed", "sub missing or blank");
    }
    // §5.1.1: an `events` member (any value, null included) marks a non-access token.
    if (Object.prototype.hasOwnProperty.call(claims, "events")) {
      throw rerr("malformed", "token carries an events claim");
    }

    // ADR-041 follow-up: shared revocation cache check. Runs AFTER
    // signature + claim verification so a junk JTI never reaches the
    // cache. Opt-in: nil cache → no-op. Cache errors fail closed
    // (request rejected).
    const sessionKey = sessionKeyOf(claims);
    if (this.revocation) {
      // Keyed on the session key AND, when it differs, the jti: a partner that calls
      // revoke(claims.jti, …) itself (the pre-0.63 documented use) must stay effective
      // once sid != jti (go verifier.go parity).
      const keys: string[] = sessionKey ? [sessionKey] : [];
      const jti = typeof claims.jti === "string" ? claims.jti : "";
      if (jti && jti !== sessionKey) keys.push(jti);
      let revoked = false;
      try {
        for (const k of keys) {
          if (!k) continue;
          if (await this.revocation.isRevoked(k)) { revoked = true; break; }
        }
      } catch (e) {
        throw rerr("unauthorized", "revocation cache: " + (e as Error).message);
      }
      if (revoked) {
        throw rerr("unauthorized", "token revoked");
      }
    }

    // ADR-107: subject-keyed authority check. Runs after the jti denylist and
    // under the same fail-closed posture. Opt-in: no cache → no-op.
    //
    // `iat` is compared, never `exp`: exp moves with the realm's
    // access_ttl_seconds, so a realm that changed its token lifetime would have
    // the comparison silently misjudge which tokens predate the change.
    if (this.authority && typeof claims.sub === "string" && claims.sub) {
      let notBeforeMs: number | null = null;
      try {
        notBeforeMs = await this.authority.staleSince(claims.sub);
      } catch (e) {
        // Fail closed — but as `unauthorized`, deliberately NOT as
        // token_stale. Answering token_stale on a cache OUTAGE would tell every
        // client to refresh at once, which is C5's loop with an unrelated
        // dependency as the trigger.
        throw rerr("unauthorized", "authority cache: " + (e as Error).message);
      }
      if (notBeforeMs !== null) {
        const notBefore = Math.floor(notBeforeMs / 1000);
        // A plain `iat < notBefore`: the clock-skew allowance is applied once,
        // when the marker is stamped, and `leewaySeconds` never enters here.
        //
        // A token with no `iat` cannot be shown to postdate the marker, so it
        // is refused for as long as one stands. The issuer always mints `iat`;
        // this is the fail-closed branch, not a live path.
        const iat = typeof claims.iat === "number" ? claims.iat : null;
        if (iat === null || iat < notBefore) {
          // The 401 is set HERE rather than left to the middleware's default,
          // so a partner verifying tokens by hand (no SDK middleware in the
          // path) still gets the status the ADR-107 D10 contract promises.
          throw new RealmError({
            code: "token_stale",
            message: "token minted before the subject's authority changed",
            httpStatus: 401,
          });
        }
      }
    }

    return claims as Claims;
  }

  private async expectedAudience(realmId: string, override?: string): Promise<string> {
    if (override) return override;
    if (this.audiencePinned) return this.audiencePinned;
    const cached = this.audCache.get(realmId);
    if (cached) return cached;
    if (!this.resolver) {
      throw rerr("wrong_audience", "no audience configured and no resolver");
    }
    const aud = await this.resolver(realmId);
    this.audCache.set(realmId, aud);
    return aud;
  }

  private async resolveKey(realmId: string, kid: string): Promise<CryptoKey> {
    if (this.keyResolver) return this.keyResolver(realmId, kid);
    const cached = this.cache.get(realmId);
    const now = this.now().getTime();
    if (cached && now - cached.fetchedAt < this.cacheTtlMs) {
      const hit = cached.keys.get(kid);
      if (hit) return hit;
    }

    // The window gates only the refetch a kid missing from a still-fresh set triggers: inside it
    // the caller gets the last answer with no new outbound call. A refetch because the set
    // expired, or none was ever fetched, is never refused by it.
    let flight = this.inflight.get(realmId);
    const last = this.attempts.get(realmId);
    const setFresh = cached !== undefined && now - cached.fetchedAt < this.cacheTtlMs;
    if (!flight && setFresh && last && now - last.at < UNKNOWN_KID_REFETCH_MS) {
      if (last.err) throw last.err;
      throw rerr("unknown_kid", `kid ${kid} not in JWKS`);
    }

    // Single flight: callers that miss the cache share one fetch.
    if (!flight) {
      flight = this.fetchJwks(realmId)
        .then(
          (fetched) => {
            this.cache.set(realmId, { keys: fetched, fetchedAt: now });
            this.attempts.set(realmId, { at: now });
            return fetched;
          },
          (err: unknown) => {
            this.attempts.set(realmId, { at: now, err });
            throw err;
          },
        )
        .finally(() => this.inflight.delete(realmId));
      this.inflight.set(realmId, flight);
    }
    const keys = await flight;
    const key = keys.get(kid);
    if (!key) throw rerr("unknown_kid", `kid ${kid} not in JWKS`);
    return key;
  }

  private async fetchJwks(realmId: string): Promise<Map<string, CryptoKey>> {
    const url = `${this.baseUrl}/${realmId}/.well-known/jwks.json`;
    let resp: Response;
    // Bound the shared fetch: a hung JWKS endpoint would otherwise hold every verify waiting on it.
    // The abort signal cancels a fetch that honours it; the race ends the wait for one that does not.
    // The same deadline covers the body read: headers followed by a stalled body must not hold verifies either.
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        ctl.abort();
        reject(new Error(`timed out after ${this.jwksTimeoutMs}ms`));
      }, this.jwksTimeoutMs);
    });
    deadline.catch(() => {}); // a deadline that fires after the work settled has no listener
    try {
      try {
        resp = await Promise.race([this.fetchImpl(url, { signal: ctl.signal }), deadline]);
      } catch (e) {
        throw new RealmError({
          code: "jwks_fetch_failed",
          message: `jwks fetch network error: ${(e as Error).message}`,
          cause: e,
        });
      }
      if (!resp.ok) {
        throw rerr("jwks_fetch_failed", `jwks fetch returned ${resp.status}`);
      }
      return await this.decodeJwks(resp, deadline);
    } finally {
      clearTimeout(timer);
    }
  }

  private async decodeJwks(resp: Response, deadline: Promise<never>): Promise<Map<string, CryptoKey>> {
    // Any failure past the status check is the same error as a failed fetch, and one bad key
    // fails the whole set (as in go and java).
    const bad = (what: string, cause: unknown) =>
      new RealmError({ code: "jwks_fetch_failed", message: `${what}: ${(cause as Error)?.message ?? cause}`, cause });
    let doc: { keys?: JWK[] } | null;
    try {
      doc = (await Promise.race([resp.json(), deadline])) as { keys?: JWK[] } | null;
    } catch (e) {
      throw bad("decode jwks", e);
    }
    // A top-level value that is not an object (`[]`, `"x"`, `5`) cannot be a key set; `null` is an absent `keys`.
    if (doc !== null && (typeof doc !== "object" || Array.isArray(doc))) {
      throw rerr("jwks_fetch_failed", "decode jwks: top-level value is not an object");
    }
    const keys = doc?.keys ?? [];
    if (!Array.isArray(keys)) throw rerr("jwks_fetch_failed", "decode jwks: keys is not a list");
    const out = new Map<string, CryptoKey>();
    for (const jwk of keys) {
      if (jwk?.kty !== "RSA" || typeof jwk.kid !== "string" || jwk.kid === "") continue;
      // The runtime's importer accepts an empty or non-base64url member; an unusable key fails the set.
      const b64u = /^[A-Za-z0-9_-]+$/;
      if (typeof jwk.n !== "string" || typeof jwk.e !== "string" || !b64u.test(jwk.n) || !b64u.test(jwk.e)) {
        throw rerr("jwks_fetch_failed", `unusable key material for kid ${jwk.kid}`);
      }
      try {
        const key = await globalThis.crypto.subtle.importKey(
          "jwk",
          { ...jwk, alg: "RS256", ext: true },
          { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
          false,
          ["verify"],
        );
        out.set(jwk.kid, key);
      } catch (e) {
        throw bad(`decode key ${jwk.kid}`, e);
      }
    }
    return out;
  }
}

/**
 * Convenience factory for a verifier-only handle. The Go and Java SDKs
 * have no standalone verifier factory — they verify via the unified
 * handle (`realmid.NewRealm(...)` + `realm.Verify(...)` in Go;
 * `Realm.builder()...build()` + `realm.verify(...)` in Java).
 */
export function createVerifier(cfg: VerifierConfig): Verifier {
  return new Verifier(cfg);
}

// ---- helpers ----

function rerr(code: ErrorCode, message: string): RealmError {
  // A malformed token is a 401, set on the error itself.
  return new RealmError({ code, message, httpStatus: code === "malformed" ? 401 : undefined });
}

interface JWK {
  kty: string;
  use?: string;
  alg?: string;
  kid: string;
  n: string;
  e: string;
}

interface Header {
  alg: string;
  typ?: string;
  kid: string;
}

function parseToken(token: string) {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw rerr("malformed", "expected 3 dot-separated parts");
  }
  const [h, p, s] = parts as [string, string, string];

  let header: Header;
  let claims: Record<string, unknown>;
  let signature: Uint8Array;
  try {
    header = JSON.parse(decodeUtf8(b64urlDecode(h))) as Header;
    const payloadText = decodeUtf8(b64urlDecode(p));
    claims = JSON.parse(payloadText) as Record<string, unknown>;
    // SPEC §4.2 SPEC4_2_claim_fold rule 2: read the keys from the raw text, never the decoded map.
    const bad = checkPayloadKeys(payloadText);
    if (bad) throw new Error(bad);
    signature = b64urlDecode(s);
  } catch (e) {
    throw rerr("malformed", `could not parse: ${(e as Error).message}`);
  }

  // JSON `null`, an array or a scalar parses without error but is not a header object.
  if (typeof header !== "object" || header === null || Array.isArray(header)) {
    throw rerr("malformed", "header is not a JSON object");
  }
  if (!header.kid) {
    throw rerr("malformed", "kid missing from header");
  }

  const signedInput = new TextEncoder().encode(`${h}.${p}`);
  return { header, claims, signedInput, signature };
}

function b64urlDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function extractRealmId(iss: string): string {
  const idx = iss.lastIndexOf("/");
  if (idx < 0 || idx === iss.length - 1) {
    throw rerr("wrong_issuer", "iss has no realm segment");
  }
  return iss.slice(idx + 1);
}
