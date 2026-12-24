/**
 * Connect-style middleware — SPEC §10.
 *
 * One handler that routes the four auth ingress paths
 * (login/logout/refresh/mfa-verify) to the SDK and falls through to bearer
 * verification for everything else. Designed to mount on Express, Polka, or
 * raw http with no extra dependencies.
 *
 * Two SPEC §10 features wire here:
 *  - `tokenDelivery: "cookie" | "body"` controls how the refresh token
 *    flows back to the client. `body` mode is for native / mobile apps
 *    that can't use cookies; the refresh token appears in the JSON body
 *    instead, and logout/refresh read it from `req.body.refresh_token`.
 *  - `mfaProtectedPaths` is a glob list. On a verified-but-no-MFA token
 *    hitting one of those paths, the middleware responds 412 with a
 *    challenge-token envelope so the client can prompt and re-mint.
 */

import type { Realm } from "./realm.js";
import { RealmError } from "./errors.js";
import type { PasskeyCeremony } from "./passkeys.js";
import type { Claims } from "./claims.js";
import type { LoginRequest, TenantRef } from "./auth.js";
import type { NotOpenedTenant } from "./sign-in-directory.js";
import type { Logger } from "./logger.js";
import { NOOP_LOGGER } from "./logger.js";
import { lockKey, outKey } from "./session-store.js";
import {
  LOCK_TTL_MS, OUTCOME_TTL_MS, POLL_MS, POLL_TRIES, MFA_VERIFY_FP, sleepMs,
  boundedOutcome, boundedStore, outcomeRelayStatus, readOutcome, relayStatus, rotatedRefreshToken, withSessionLock,
  type RefreshOutcome,
} from "./session-lock.js";

/**
 * One entry in {@link MiddlewareConfig.mfaProtectedPaths}.
 *
 * Per-route MFA freshness policy (SPEC §10.4):
 *  - `maxAgeSeconds` — accept any token whose `mfa_at` claim is at most
 *    that old. Omit to inherit the realm-default (`mfaDefaultMaxAgeSeconds`).
 *    `0` is equivalent to `requireFresh: true` (no stale proof allowed).
 *  - `requireFresh` — require `mfa_at` within ~30 s. Use for irreversible /
 *    high-risk operations.
 */
export interface MFARule {
  path: string;
  maxAgeSeconds?: number;
  requireFresh?: boolean;
}

/** Reason the gate rejected. Mirrors the wire `reason` field. */
export type MFAGateReason = "no_mfa" | "stale_mfa" | "fresh_required";
/** The SPEC §10.5 `stage` of an auth failure. This middleware reports `origin` and `verify`. */
export type AuthFailureStage = "origin" | "before_login" | "login" | "refresh" | "mfa_verify" | "on_success" | "verify";

export interface MiddlewareConfig {
  exemptPaths?: string[];
  /**
   * Paths that require MFA. A bare string is sugar for
   * `{ path, maxAgeSeconds: undefined }` — inherits the realm-default
   * window. Use the {@link MFARule} object form for per-route overrides.
   */
  mfaProtectedPaths?: Array<string | MFARule>;
  /**
   * Realm-wide default freshness window (in seconds) applied to bare-string
   * entries in `mfaProtectedPaths` and to `MFARule` entries that omit
   * `maxAgeSeconds`. Default 900 (15 min). Mirrors
   * `realms.config.mfa_session_ttl_seconds` server-side.
   */
  mfaDefaultMaxAgeSeconds?: number;
  loginPath?: string;
  logoutPath?: string;
  refreshPath?: string;
  mfaVerifyPath?: string;
  /**
   * Recovery-code redeem route (SPEC §10.1 step 5a, go `0.64.1`): `POST` here
   * calls `auth.redeemRecoveryCode`. **NO default and OFF unless set** — a partner
   * that does not use recovery codes gets no route it never asked for. It takes the
   * SAME per-session refresh lock as the verify route, stores the same outcome, and
   * answers the verify body plus `"reenroll_required": true`.
   */
  recoveryPath?: string;
  /**
   * Passkey ceremony-start routes (SPEC §16.4). Both are OPT-IN with NO default (the `recoveryPath`
   * precedent): an anonymous ceremony-minting route is exactly the kind a partner that does not use
   * passkeys must not get unasked. Unset = route off. Partners SHOULD use `"/passkey/login/options"` and
   * `"/mfa/passkey/options"`, the browser SDK's defaults. Both forward the end user's IP (`clientIp`) and
   * are answered without a bearer; the answer is `{ceremonyId, publicKey, expiresAt}` (camelCase,
   * `publicKey` un-recased). `mfaPasskeyOptionsPath` reads `challengeToken` from the body.
   */
  passkeyLoginOptionsPath?: string;
  mfaPasskeyOptionsPath?: string;
  /**
   * The end user's IP, forwarded as `X-On-Behalf-Of-IP` on the MFA verify and recovery calls
   * (SPEC §10.1 steps 5, 5a) so the issuer's per-IP limiter counts the user, not this server's
   * egress IP. Default: `req.socket.remoteAddress`. Behind a proxy, supply it; the SDK never
   * trusts `X-Forwarded-For` itself.
   */
  clientIp?: (req: ConnectReq) => string | undefined;
  /** "cookie" (default, browser SPAs) or "body" (native/mobile clients). */
  tokenDelivery?: "cookie" | "body";
  cookieName?: string;
  cookieDomain?: string;
  /**
   * Scopes a previous deployment wrote the refresh cookie under ("" = host-only).
   * Emitted as deletions on every write and on logout (SPEC §10.2, "Changing
   * `cookieDomain` on a live deployment"). Needed when TIGHTENING or removing a domain.
   */
  cookieDomainMigrateFrom?: string[];
  cookieSecure?: boolean;
  cookieSameSite?: "lax" | "strict" | "none";
  /**
   * Origin guard on the login, refresh, MFA-verify and recovery routes (SPEC §10.5).
   * "auto" (default) enforces iff `realm.info().origin_enforcement` is "required".
   */
  originEnforcement?: "auto" | "on" | "off";
  /** Observe-only: called on every auth failure; the SDK always writes the error envelope (SPEC §10.5). */
  onAuthFailure?: (req: ConnectReq, err: RealmError, stage?: AuthFailureStage) => void | Promise<void>;
  /** Logger override; falls back to the realm handle's logger. */
  logger?: Logger;
}

interface NormalizedMFARule {
  path: string;
  maxAgeSeconds?: number;
  requireFresh: boolean;
}

/** Window (seconds) within which a `requireFresh: true` route accepts mfa_at. */
const REQUIRE_FRESH_WINDOW_SECONDS = 30;
/** Default freshness window when neither rule nor config specifies one. */
const DEFAULT_MFA_MAX_AGE_SECONDS = 900;

interface IncomingMessageLike {
  url?: string | undefined;
  method?: string | undefined;
  headers: Record<string, string | string[] | undefined>;
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
  body?: unknown;
  socket?: { remoteAddress?: string | undefined } | undefined;
}

interface ServerResponseLike {
  statusCode: number;
  setHeader(name: string, value: string | string[] | number): unknown;
  getHeader?(name: string): string | string[] | number | undefined;
  end(chunk?: string): unknown;
  writeHead?(status: number, headers?: Record<string, string | string[] | number>): unknown;
  headersSent?: boolean;
}

export type ConnectReq = IncomingMessageLike & { realmid?: Claims };
export type ConnectRes = ServerResponseLike;
export type NextFn = (err?: unknown) => void;

export type ConnectMiddleware = (
  req: ConnectReq,
  res: ConnectRes,
  next: NextFn,
) => void | Promise<void>;

interface Resolved {
  exemptPaths: string[];
  mfaRules: NormalizedMFARule[];
  mfaDefaultMaxAgeSeconds: number;
  loginPath: string;
  logoutPath: string;
  refreshPath: string;
  mfaVerifyPath: string;
  recoveryPath: string | undefined;
  passkeyLoginOptionsPath: string | undefined;
  mfaPasskeyOptionsPath: string | undefined;
  clientIp: (req: ConnectReq) => string | undefined;
  logger: Logger;
  tokenDelivery: "cookie" | "body";
  cookieName: string;
  cookieDomain?: string;
  cookieDomainMigrateFrom: string[];
  cookieSecure: boolean;
  cookieSameSite: "lax" | "strict" | "none";
  originEnforcement: "auto" | "on" | "off";
}

function requireFiniteMaxAge(v: number | undefined, what: string): void {
  if (v !== undefined && !(typeof v === "number" && Number.isFinite(v))) {
    throw new RealmError({ code: "bad_request", message: `realmid: ${what} maxAge must be a finite number` });
  }
}

function normalizeMfaRule(entry: string | MFARule): NormalizedMFARule {
  if (typeof entry === "string") {
    return { path: entry, requireFresh: false };
  }
  return {
    path: entry.path,
    maxAgeSeconds: entry.maxAgeSeconds,
    requireFresh: entry.requireFresh ?? false,
  };
}

export function createMiddleware(realm: Realm, cfg: MiddlewareConfig = {}): ConnectMiddleware {
  const merged: Resolved = {
    exemptPaths: cfg.exemptPaths ?? ["/health", "/public/*"],
    mfaRules: (cfg.mfaProtectedPaths ?? []).map(normalizeMfaRule).map((r) => {
      canonicalMatch(r.path, "mfa", "/"); // refuse a malformed `{...}` at construction
      return r;
    }),
    mfaDefaultMaxAgeSeconds: cfg.mfaDefaultMaxAgeSeconds ?? DEFAULT_MFA_MAX_AGE_SECONDS,
    originEnforcement: cfg.originEnforcement ?? "auto",
    loginPath: cfg.loginPath ?? "/login",
    logoutPath: cfg.logoutPath ?? "/logout",
    refreshPath: cfg.refreshPath ?? "/token",
    mfaVerifyPath: cfg.mfaVerifyPath ?? "/mfa/verify",
    recoveryPath: cfg.recoveryPath || undefined,
    passkeyLoginOptionsPath: cfg.passkeyLoginOptionsPath || undefined,
    mfaPasskeyOptionsPath: cfg.mfaPasskeyOptionsPath || undefined,
    clientIp: cfg.clientIp ?? ((r) => r.socket?.remoteAddress),
    logger: cfg.logger ?? NOOP_LOGGER,
    tokenDelivery: cfg.tokenDelivery ?? realm.tokenDelivery,
    cookieName: cfg.cookieName ?? "realmid_refresh",
    cookieDomain: cfg.cookieDomain,
    cookieDomainMigrateFrom: cfg.cookieDomainMigrateFrom ?? [],
    cookieSecure: cfg.cookieSecure ?? true,
    cookieSameSite: cfg.cookieSameSite ?? "lax",
  };
  requireFiniteMaxAge(cfg.mfaDefaultMaxAgeSeconds, "mfaDefaultMaxAgeSeconds");
  for (const r of merged.mfaRules) requireFiniteMaxAge(r.maxAgeSeconds, `mfa rule ${r.path}`);
  const onFail = cfg.onAuthFailure;
  const logger: Logger = cfg.logger ?? NOOP_LOGGER;

  return async function realmidMiddleware(req, res, next) {
    try {
      const path = pathOnly(req.url ?? "/");
      const method = (req.method ?? "GET").toUpperCase();

      // 1. Exempt path?
      for (const pat of merged.exemptPaths) {
        if (canonicalMatch(pat, "exempt", path)) {
          return next();
        }
      }

      // 1a (SPEC §10.5): Origin guard on the unauthenticated ingress routes. Logout is not guarded.
      if (method === "POST" && (path === merged.loginPath || path === merged.refreshPath || path === merged.mfaVerifyPath
        || (merged.recoveryPath !== undefined && path === merged.recoveryPath)
        || (merged.passkeyLoginOptionsPath !== undefined && path === merged.passkeyLoginOptionsPath)
        || (merged.mfaPasskeyOptionsPath !== undefined && path === merged.mfaPasskeyOptionsPath))) {
        const refusal = await checkOrigin(realm, req, merged, logger);
        if (refusal) return void await respondAuthFailure(res, refusal, req, "origin", onFail);
      }

      // 2-5. Auth ingress routes.
      if (method === "POST" && path === merged.loginPath) {
        return void await handleLogin(realm, req, res, merged);
      }
      if (method === "POST" && path === merged.logoutPath) {
        return void await handleLogout(realm, req, res, merged);
      }
      if (method === "POST" && path === merged.refreshPath) {
        return void await handleRefresh(realm, req, res, merged);
      }
      if (method === "POST" && path === merged.mfaVerifyPath) {
        return void await handleMfaVerify(realm, req, res, merged);
      }
      if (method === "POST" && merged.recoveryPath !== undefined && path === merged.recoveryPath) {
        return void await handleMfaRecovery(realm, req, res, merged);
      }
      if (method === "POST" && merged.passkeyLoginOptionsPath !== undefined && path === merged.passkeyLoginOptionsPath) {
        return void await handlePasskeyLoginOptions(realm, req, res, merged);
      }
      if (method === "POST" && merged.mfaPasskeyOptionsPath !== undefined && path === merged.mfaPasskeyOptionsPath) {
        return void await handleMfaPasskeyOptions(realm, req, res, merged);
      }

      // 6. Bearer verification fall-through.
      const auth = headerStr(req.headers["authorization"]);
      if (!auth || !auth.toLowerCase().startsWith("bearer ")) {
        const err = new RealmError({
          code: "unauthorized",
          message: "missing bearer token",
          httpStatus: 401,
        });
        logger.warn("realmid: auth failure", { path, code: err.code });
        return void await respondAuthFailure(res, err, req, "verify", onFail);
      }
      const token = auth.slice("bearer ".length).trim();
      let claims: Claims;
      try {
        claims = await realm.verify(token);
      } catch (e) {
        const err = e instanceof RealmError
          ? e
          : new RealmError({ code: "unauthorized", message: (e as Error).message ?? "verify failed", cause: e });
        logger.warn("realmid: auth failure", { path, code: err.code });
        // Verification's own key fetch is not a call made for this request: no Retry-After.
        return void await respondAuthFailure(res, err, req, "verify", onFail, false);
      }

      // 6a (SPEC §10.1): the §6.7 logout / superseded check, on the realm's own
      // TokensClient, before the MFA check and before claims are attached. A
      // revoked token on an MFA-protected route is a 401, never the 412.
      try {
        await realm.tokens.gateRequest(token);
      } catch (e) {
        const err = e instanceof RealmError ? e : new RealmError({ code: "unauthorized", message: "access token revoked", cause: e });
        logger.warn("realmid: auth failure", { path, code: err.code });
        return void await respondAuthFailure(res, err, req, "verify", onFail);
      }

      // MFA gating (SPEC §10.1, §10.4).
      if (merged.mfaRules.length > 0) {
        const rule = findMfaRule(merged.mfaRules, path);
        if (rule) {
          const verdict = evaluateMfaFreshness(claims, rule, merged.mfaDefaultMaxAgeSeconds);
          if (verdict !== null) {
            await respondMfaRequired(realm, res, token, verdict.reason, verdict.maxAgeSeconds, logger);
            return;
          }
        }
      }

      req.realmid = claims;
      return next();
    } catch (e) {
      next(e);
    }
  };
}

// ---- route handlers ----

/**
 * SPEC10_1_4_no_client_claims (§10.1 steps 2, 4, 5, 5a): a body carrying `custom_claims` or
 * `customClaims` with ANY value is answered 400 before any issuer call. Returns true when it answered.
 */
function refuseClientClaims(res: ConnectRes, body: Record<string, unknown>): boolean {
  if (!Object.prototype.hasOwnProperty.call(body, "custom_claims") && !Object.prototype.hasOwnProperty.call(body, "customClaims")) return false;
  sendJson(res, 400, { error: { code: "custom_claims_not_accepted", message: "custom claims are set by the server's customClaims handler, not by the client" } });
  return true;
}

async function handleLogin(realm: Realm, req: ConnectReq, res: ConnectRes, cfg: Resolved) {
  const body = await readJsonBody(req);
  if (refuseClientClaims(res, body)) return;
  const loginReq: LoginRequest = {
    method: (body["method"] as LoginRequest["method"]) ?? "firebase",
    providerToken: String(body["provider_token"] ?? body["providerToken"] ?? ""),
  };
  if (loginReq.method === "passkey") {
    // SPEC §16.4: dispatches to passkeyLogin through the same login path, so the MFA gate and the
    // mint behave as for a provider login. The credential is opaque and forwarded unchanged.
    loginReq.ceremonyId = stringField(body, "ceremonyId", "ceremony_id");
    loginReq.credential = body["credential"];
    loginReq.tenantId = stringField(body, "tenantId", "tenant_id") || undefined;
  }
  try {
    const out = await realm.auth.login(loginReq);
    finishSession(res, cfg, out, await realm.orgSessionMode(), passkeyResponseFields(out));
  } catch (raw) {
    // A post-login tenant mint the issuer refused (user_suspended, escort_suspended, tenant_disabled,
    // mfa_required, ...) rides a LoginMintError; relay the ISSUER's refusal, never the wrapper (go asRealmError).
    const e = unwrapMintError(raw);
    if (e instanceof RealmError && e.code === "mfa_required") {
      const d = e.details ?? {};
      sendJson(res, 200, {
        status: "mfa_required",
        mfa_challenge_token: d["mfa_challenge_token"],
        methods: d["methods"] ?? d["mfa_methods"],
      });
      return;
    }
    sendError(res, e);
  }
}

/**
 * The issuer's own refusal sitting DIRECTLY inside a LoginMintError; a partner hook's error (or any
 * other cause) becomes a generic server_error so its text never reaches the SPA. Anything else passes through.
 */
function unwrapMintError(e: unknown): unknown {
  if (!(e instanceof Error) || e.name !== "LoginMintError") return e;
  const c = (e as { cause?: unknown }).cause;
  return c instanceof RealmError ? c : new RealmError({ code: "server_error", message: "mint failed", httpStatus: 500 });
}

async function handleLogout(realm: Realm, req: ConnectReq, res: ConnectRes, cfg: Resolved) {
  const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
  const candidates = readRefreshCandidates(req, cfg, body);
  const all = body["all"] === true; // boolean true only (SPEC §10.1 step 3)
  // §10.1 step 3a: `auth.logout` revokes the session the ISSUER names; the
  // bearer is only the fallback, and is VERIFIED there (expiry included).
  const auth = headerStr(req.headers["authorization"]);
  const accessToken = auth && auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : undefined;
  // Every candidate is revoked, not just the first (SPEC §10.2).
  for (const refreshToken of candidates) {
    try {
      await realm.auth.logout({ refreshToken, accessToken, ...(all ? { all: true } : {}) });
    } catch {
      // best-effort logout — clear cookie regardless; logout never 401s
    }
  }
  // No refresh token at all: nothing to tell the issuer, only the bearer fallback.
  if (candidates.length === 0 && accessToken) {
    await realm.auth.revokeFromBearer(accessToken).catch(() => undefined);
  }
  if (cfg.tokenDelivery === "cookie") {
    clearRefreshCookie(res, cfg);
  }
  sendJson(res, 200, { status: "ok" });
}

function send503(res: ConnectRes, message: string, extra: Record<string, unknown> = {}): void {
  sendJson(res, 503, { error: { code: "server_error", message }, ...extra });
}

/** Hands over a rotated refresh token exactly as a winner's response does. */
function handOver(res: ConnectRes, cfg: Resolved, refreshToken: string | undefined): Record<string, unknown> {
  if (!refreshToken) return {};
  if (cfg.tokenDelivery === "cookie") {
    setRefreshCookie(res, cfg, refreshToken);
    return {};
  }
  return { refresh_token: refreshToken };
}

function respondOutcome(res: ConnectRes, cfg: Resolved, fp: string, o: RefreshOutcome): void {
  if (!o.ok && o.refreshToken && o.fp !== fp) {
    // SPEC4_2_carry_all rule 3: a waiter for a DIFFERENT request never sees the winner's handler error
    // (it names the other tenant); it takes the same 503 retry hand-over as a success would.
    send503(res, "refresh superseded, retry", { retry: true, ...handOver(res, cfg, o.refreshToken) });
    return;
  }
  if (!o.ok) {
    // SPEC4_2_rotate_handover rule 5: a failure after the rotation answers the error AND hands over the
    // rotated token exactly like the 503 retry below (Set-Cookie, or `refresh_token` in the body).
    const handed = handOver(res, cfg, o.refreshToken);
    if (o.retryAfterSeconds !== undefined) res.setHeader("retry-after", String(o.retryAfterSeconds));
    const status = outcomeRelayStatus(o);
    // SPEC.md:1447-1449: the carried 503 body says `retry: true`.
    const retry = o.refreshToken && status === 503 ? { retry: true } : {};
    sendJson(res, status, { ...((o.body ?? {}) as Record<string, unknown>), ...retry, ...handed });
    return;
  }
  if (o.fp !== fp) {
    // Different request than the winner's (tenant, custom_claims, or an MFA
    // verify): the loser does NOT mint. Both responses set the SAME token.
    send503(res, "refresh superseded, retry", { retry: true, ...handOver(res, cfg, o.refreshToken) });
    return;
  }
  const m = o.mint!;
  const base = { access_token: m.accessToken, expires_in: m.expiresIn, tenant_id: m.tenantId, role: m.role };
  if (cfg.tokenDelivery === "cookie") {
    setRefreshCookie(res, cfg, o.refreshToken ?? "");
    sendJson(res, 200, { ...base, org_session_mode: o.mode });
  } else {
    sendJson(res, 200, {
      access_token: m.accessToken, refresh_token: o.refreshToken, expires_in: m.expiresIn,
      tenant_id: m.tenantId, role: m.role, org_session_mode: o.mode,
    });
  }
}

async function handleRefresh(realm: Realm, req: ConnectReq, res: ConnectRes, cfg: Resolved) {
  const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
  // SPEC10_1_4_no_client_claims (owner ruling 2026-11-14, audit e-01): refuse, do not ignore, a
  // browser-sent custom_claims of ANY value — before the lock, before the issuer is called.
  if (refuseClientClaims(res, body)) return;
  const candidates = readRefreshCandidates(req, cfg, body);
  const refreshToken = candidates[0];
  if (!refreshToken) {
    sendError(res, new RealmError({
      code: "unauthorized",
      message: cfg.tokenDelivery === "cookie" ? "refresh cookie missing" : "refresh_token missing from body",
      httpStatus: 401,
    }));
    return;
  }
  const tenantId = String(body["tenant_id"] ?? body["tenantId"] ?? "");
  if (!tenantId) {
    sendError(res, new RealmError({ code: "tenant_required", message: "tenant_id required", httpStatus: 400 }));
    return;
  }
  const fp = tenantId; // SPEC10_1_4a_fingerprint: no custom_claims in it; the handler's output is a function of (tenant, user)
  const store = realm.sessionStore;
  const lk = await lockKey(refreshToken);
  const ok = await outKey(refreshToken);

  let lock;
  try {
    lock = await store.acquireRefreshLock(lk, LOCK_TTL_MS);
  } catch {
    return send503(res, "session store unavailable");
  }

  try {
    if (!lock.acquired) {
      // Loser: wait for the winner's outcome (50 ms x 60).
      for (let i = 0; i < POLL_TRIES; i++) {
        const o = await readOutcome(store, ok).catch(() => undefined);
        if (o) return respondOutcome(res, cfg, fp, o);
        await sleepMs(POLL_MS);
      }
      return send503(res, "refresh in progress");
    }
    // Winner. A request that lost the previous winner's response gets its outcome.
    let prior: RefreshOutcome | undefined;
    try {
      prior = await readOutcome(store, ok);
    } catch (e) {
      // Could not find out whether a previous winner already rotated: minting could
      // re-present a spent token (a reuse revokes the session). Fail closed.
      cfg.logger.warn("realmid: reading refresh outcome failed", { message: (e as Error).message });
      return send503(res, "session store unavailable");
    }
    if (prior) return respondOutcome(res, cfg, fp, prior);

    // The outcome is stored by `settle`; a mint that finishes after the 504
    // settles late, so a rotation the issuer performed is never lost.
    const settle = async (o: RefreshOutcome) => {
      await boundedStore(store.putRefreshResult(ok, JSON.stringify(o), OUTCOME_TTL_MS)).catch(() => undefined);
      // §10.1 step 4b: only a ROTATING refresh supersedes older tokens; compare
      // against the candidate that MINTED. A loser never reaches here.
      if (o.ok && o.refreshToken && o.refreshToken !== o.minter && o.mint) {
        await realm.tokens.recordRefresh(o.mint.accessToken);
      }
    };
    const outcome = await mintBounded(realm, candidates, tenantId, fp, settle);
    await settle(outcome);
    respondOutcome(res, cfg, fp, outcome);
  } finally {
    await boundedStore(lock.release()).catch((e) => cfg.logger.warn("realmid: refresh lock release failed", { message: (e as Error).message }));
  }
}

/** The mint runs independent of the request and is bounded at 10 s. */
async function mintBounded(
  realm: Realm,
  candidates: string[],
  tenantId: string,
  fp: string,
  onLate: (o: RefreshOutcome) => Promise<void>,
): Promise<RefreshOutcome> {
  return boundedOutcome(fp, async (): Promise<RefreshOutcome> => {
    let out: Awaited<ReturnType<Realm["auth"]["token"]>> | undefined;
    let minter = "";
    let firstErr: unknown;
    let failed = false;
    for (const refreshToken of candidates) {
      try {
        // The UNLOCKED mint: this handler already holds the per-session lock (not re-entrant).
        out = await realm.auth.tokenUnlocked({ refreshToken, tenantId });
        minter = refreshToken;
        break;
      } catch (e) {
        if (!failed) { failed = true; firstErr = e; } // the FIRST failure is reported (Go/Java parity)
      }
    }
    if (!out) throw firstErr;
    // The derived claims (ADR-102 `product_roles`, ADR-097 `scope`) are resolved
    // PER MINT, and a refresh is a mint — see derived-claims-refresh.ts.
    await realm.auth.enrichRefresh(out, tenantId);
    return {
      fp, ok: true, refreshToken: out.refreshToken, minter, mode: await realm.orgSessionMode(),
      mint: { accessToken: out.accessToken, expiresIn: out.expiresIn, tenantId: out.tenantId, role: out.role },
    } as RefreshOutcome;
  }, onLate);
}

/**
 * SPEC §10.1 steps 5 / 5a: an MFA verify or recovery redeem that carries a
 * refresh-token candidate ROTATES that session's token, so it runs under the same
 * lock and stores the same `mfa-verify` outcome. It never adopts a refresh
 * outcome (its challenge is single-use) — it waits for the lock itself. The inner
 * call leaves `refreshToken` UNSET: the lock is not re-entrant.
 */
async function handleMfaLike(
  realm: Realm, req: ConnectReq, res: ConnectRes, cfg: Resolved,
  call: (challengeToken: string, code: string, body: Record<string, unknown>) => Promise<SessionEnvelope & { reenrollRequired?: boolean }>,
  extra: (out: SessionEnvelope & { reenrollRequired?: boolean }) => Record<string, unknown>,
) {
  const body = await readJsonBody(req);
  if (refuseClientClaims(res, body)) return;
  const challengeToken = String(body["mfa_challenge_token"] ?? body["challenge_token"] ?? body["challengeToken"] ?? "");
  const code = String(body["code"] ?? "");
  const candidate = readRefreshToken(req, cfg, body);
  try {
    const out = await withSessionLock({ store: realm.sessionStore, logger: cfg.logger }, candidate, () => call(challengeToken, code, body));
    finishSession(res, cfg, out, await realm.orgSessionMode(), extra(out));
  } catch (e) {
    // A post-verify MINT failure after the issuer rotated: the client must keep the live token, not the spent one.
    const rotated = candidate ? rotatedRefreshToken(undefined, e) : "";
    // The issuer's own refusal inside a LoginMintError is relayed; a partner hook's error is not leaked to the SPA.
    const inner = unwrapMintError(e);
    if (rotated) {
      if (cfg.tokenDelivery === "cookie") setRefreshCookie(res, cfg, rotated);
      else if (inner instanceof RealmError) {
        relayRetryAfter(res, inner);
        sendJson(res, relayStatus(inner, 500), { ...(inner.details ?? {}), error: { code: inner.code, message: inner.message }, refresh_token: rotated });
        return;
      }
    }
    sendError(res, inner);
  }
}

async function handleMfaVerify(realm: Realm, req: ConnectReq, res: ConnectRes, cfg: Resolved) {
  // SPEC §16.4: forwards ceremonyId + credential (opaque) and the emailRecoveryCodes opt-in; an empty
  // code is dropped by mfaVerify when a credential is present.
  return handleMfaLike(realm, req, res, cfg, (challengeToken, code, body) => {
    const credential = body["credential"];
    const hasCred = credential !== undefined && credential !== null;
    const m = body["method"];
    return realm.auth.mfaVerify({
      challengeToken, code: code || undefined, onBehalfOfIp: cfg.clientIp(req),
      ...(hasCred ? { ceremonyId: stringField(body, "ceremonyId", "ceremony_id"), credential } : {}),
      ...(hasCred && typeof m === "string" && m ? { method: m } : {}),
      ...(body["emailRecoveryCodes"] === true ? { emailRecoveryCodes: true } : {}),
    });
  }, (out) => passkeyResponseFields(out));
}

/** The first non-empty string among `keys` of a body (camelCase first, then snake_case). */
function stringField(body: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = body[k];
    if (typeof v === "string" && v !== "") return v;
  }
  return "";
}

/** The passkey answers added to a login or MFA-verify response body, only when present (SPEC §16.4, §16.13). */
function passkeyResponseFields(out: object): Record<string, unknown> {
  const s = out as { recoveryCodes?: string[]; recoveryCodesEmailed?: boolean; passkeyReenrolSuggested?: boolean };
  const r: Record<string, unknown> = {};
  if (s.recoveryCodes && s.recoveryCodes.length > 0) r["recovery_codes"] = s.recoveryCodes;
  if (typeof s.recoveryCodesEmailed === "boolean") r["recovery_codes_emailed"] = s.recoveryCodesEmailed;
  if (s.passkeyReenrolSuggested) r["passkey_reenrol_suggested"] = true;
  return r;
}

/** The BFF-to-browser camelCase shape of a ceremony (SPEC §16.5); `publicKey` is passed through un-recased. */
function ceremonyBody(c: PasskeyCeremony): Record<string, unknown> {
  const out: Record<string, unknown> = { ceremonyId: c.ceremonyId, publicKey: c.publicKey, expiresAt: c.expiresAt };
  if (c.mfaChallengeToken) out["mfaChallengeToken"] = c.mfaChallengeToken;
  return out;
}

/** `passkeyLoginOptionsPath`: anonymous, forwards the end user's IP. */
async function handlePasskeyLoginOptions(realm: Realm, req: ConnectReq, res: ConnectRes, cfg: Resolved) {
  let body: Record<string, unknown>;
  try { body = await readJsonBody(req); } catch (e) { return sendError(res, new RealmError({ code: "bad_request", message: (e as Error).message, httpStatus: 400 })); }
  try {
    const c = await realm.auth.passkeyLoginOptions({
      tenantId: stringField(body, "tenantId", "tenant_id") || undefined, onBehalfOfIp: cfg.clientIp(req),
    });
    sendJson(res, 200, ceremonyBody(c));
  } catch (e) {
    sendError(res, e);
  }
}

/** `mfaPasskeyOptionsPath`: authorised by the challenge token in the body. */
async function handleMfaPasskeyOptions(realm: Realm, req: ConnectReq, res: ConnectRes, cfg: Resolved) {
  let body: Record<string, unknown>;
  try { body = await readJsonBody(req); } catch (e) { return sendError(res, new RealmError({ code: "bad_request", message: (e as Error).message, httpStatus: 400 })); }
  try {
    const c = await realm.auth.mfaPasskeyOptions({
      challengeToken: stringField(body, "challengeToken", "challenge_token", "mfa_challenge_token"),
      onBehalfOfIp: cfg.clientIp(req),
    });
    sendJson(res, 200, ceremonyBody(c));
  } catch (e) {
    sendError(res, e);
  }
}

/** Recovery route (SPEC §10.1 step 5a): the verify body plus `reenroll_required`. */
async function handleMfaRecovery(realm: Realm, req: ConnectReq, res: ConnectRes, cfg: Resolved) {
  return handleMfaLike(realm, req, res, cfg, (challengeToken, code) => realm.auth.redeemRecoveryCode({ challengeToken, code, onBehalfOfIp: cfg.clientIp(req) }),
    (out) => ({ reenroll_required: out.reenrollRequired === true }));
}

interface SessionEnvelope {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: unknown;
  tenants: unknown;
  notOpened?: unknown[];
}

function finishSession(res: ConnectRes, cfg: Resolved, out: SessionEnvelope, orgSessionMode: string, extra: Record<string, unknown> = {}): void {
  // SPEC §18.4: the marks and not_opened reach the browser in the wire's snake_case (SPEC §18).
  const notOpened = (out.notOpened ?? []) as NotOpenedTenant[];
  if (notOpened.length > 0) extra = { ...extra, not_opened: notOpened.map(wireNotOpened) };
  const tenants = Array.isArray(out.tenants) ? (out.tenants as TenantRef[]).map(wireTenantMark) : out.tenants;
  if (cfg.tokenDelivery === "cookie") {
    setRefreshCookie(res, cfg, out.refreshToken);
    sendJson(res, 200, {
      access_token: out.accessToken,
      expires_in: out.expiresIn,
      user: out.user,
      tenants,
      org_session_mode: orgSessionMode,
      ...extra,
    });
  } else {
    sendJson(res, 200, {
      access_token: out.accessToken,
      refresh_token: out.refreshToken,
      expires_in: out.expiresIn,
      user: out.user,
      tenants,
      org_session_mode: orgSessionMode,
      ...extra,
    });
  }
}

/** The directory mark under the wire's name; an entry without it is unchanged. */
function wireTenantMark(t: TenantRef): unknown {
  if (!t.directorySignInRequired) return t;
  const { directorySignInRequired, ...rest } = t;
  return { ...rest, directory_sign_in_required: directorySignInRequired };
}

function wireNotOpened({ tenantId, displayName, ...rest }: NotOpenedTenant): unknown {
  return { tenant_id: tenantId, ...(displayName !== undefined ? { display_name: displayName } : {}), ...rest };
}

/**
 * Every refresh-token candidate, in the order the browser sent them,
 * deduplicated, capped at 3 (SPEC §10.2). A cookieDomain change leaves a
 * browser holding two same-named cookies; the live one may be either.
 */
function readRefreshCandidates(req: ConnectReq, cfg: Resolved, body?: Record<string, unknown>): string[] {
  if (cfg.tokenDelivery === "cookie") return readCookies(req, cfg.cookieName).slice(0, 3);
  const one = readRefreshToken(req, cfg, body);
  return one ? [one] : [];
}

function readRefreshToken(req: ConnectReq, cfg: Resolved, body?: Record<string, unknown>): string | undefined {
  if (cfg.tokenDelivery === "cookie") return readCookies(req, cfg.cookieName)[0];
  if (body && typeof body["refresh_token"] === "string") return body["refresh_token"] as string;
  if (body && typeof body["refreshToken"] === "string") return body["refreshToken"] as string;
  return undefined;
}

function findMfaRule(rules: NormalizedMFARule[], path: string): NormalizedMFARule | undefined {
  for (const r of rules) {
    if (canonicalMatch(r.path, "mfa", path)) return r;
  }
  return undefined;
}

/** Source of the MFA proof: explicit timestamp, legacy marker, or absent. */
type MfaProofSource = "mfa_at" | "marker_fallback" | "none";

interface MfaProof {
  /** Effective mfa_at (unix-seconds). Set to "now" when only the legacy marker is present. */
  at: number;
  source: MfaProofSource;
}

/**
 * Read MFA proof from claims, with a backward-compat fallback:
 *  - explicit `mfa_at` → use it (source "mfa_at").
 *  - legacy `amr` ⊇ `["mfa"]` or `acr === "urn:realmid:mfa"` → treat as
 *    if minted now (source "marker_fallback"). Lets pre-mfa_at servers
 *    keep passing maxAge gates; `requireFresh` still rejects because we
 *    don't know how fresh the MFA actually was.
 *  - neither → source "none".
 */
function readMfaProof(claims: Claims): MfaProof {
  const v = (claims as Record<string, unknown>)["mfa_at"];
  let at = 0;
  if (typeof v === "number" && Number.isFinite(v)) at = v;
  else if (typeof v === "string") {
    const n = Number(v);
    if (Number.isFinite(n)) at = n;
  }
  if (at > 0) return { at, source: "mfa_at" };

  const amr = (claims as Record<string, unknown>)["amr"];
  const acr = (claims as Record<string, unknown>)["acr"];
  const hasMarker =
    (Array.isArray(amr) && amr.includes("mfa")) ||
    acr === "urn:realmid:mfa";
  if (hasMarker) return { at: Math.floor(Date.now() / 1000), source: "marker_fallback" };

  return { at: 0, source: "none" };
}

interface MfaVerdict {
  reason: MFAGateReason;
  maxAgeSeconds: number;
}

/**
 * Evaluate whether `claims` carries fresh-enough MFA proof for `rule`.
 * Returns `null` when the gate passes; an `MfaVerdict` describing the
 * failure mode and the window the client has to satisfy when it fails.
 */
function evaluateMfaFreshness(
  claims: Claims,
  rule: NormalizedMFARule,
  defaultMaxAgeSeconds: number,
): MfaVerdict | null {
  const proof = readMfaProof(claims);
  const nowSec = Math.floor(Date.now() / 1000);
  const age = nowSec - proof.at;

  // requireFresh requires an explicit mfa_at claim — the legacy marker
  // carries no timestamp, so we can't prove freshness from it.
  if (rule.requireFresh) {
    if (proof.source === "mfa_at" && age <= REQUIRE_FRESH_WINDOW_SECONDS) return null;
    return { reason: "fresh_required", maxAgeSeconds: 0 };
  }

  const maxAge = rule.maxAgeSeconds ?? defaultMaxAgeSeconds;
  // maxAge of 0 collapses to "fresh required" semantics.
  if (maxAge <= 0) {
    if (proof.source === "mfa_at" && age <= REQUIRE_FRESH_WINDOW_SECONDS) return null;
    return { reason: proof.source === "none" ? "no_mfa" : "stale_mfa", maxAgeSeconds: 0 };
  }

  if (proof.source === "none") return { reason: "no_mfa", maxAgeSeconds: maxAge };
  // marker_fallback yields age = 0; mfa_at within window also passes.
  if (age > maxAge) return { reason: "stale_mfa", maxAgeSeconds: maxAge };
  return null;
}

async function respondMfaRequired(
  realm: Realm,
  res: ConnectRes,
  accessToken: string,
  reason: MFAGateReason,
  maxAgeSeconds: number,
  logger: Logger,
): Promise<void> {
  let challenge: { mfaChallengeToken: string; methods: string[] } | undefined;
  let code: "mfa_required" | "mfa_registration_required" = "mfa_required";
  try {
    // Escort form (R60): the platform token is the bearer, the user's token rides in X-User-Token.
    challenge = await realm.withUserToken(accessToken).auth.mintMfaChallenge();
  } catch (e) {
    if (e instanceof RealmError && e.code === "mfa_registration_required") {
      // ADR-096 D4 amendment: the caller has no confirmed factor, so the issuer refused to mint a verify
      // challenge. That refusal is the answer: relay it with its ENROLL token, never an empty-token
      // `mfa_required` (a code prompt nobody can pass).
      code = "mfa_registration_required";
      const c = e.mfaChallenge();
      challenge = { mfaChallengeToken: c.mfaChallengeToken, methods: c.methods.length > 0 ? c.methods : ["totp"] };
    } else if (e instanceof RealmError && e.code === "mfa_required" && e.httpStatus === 412) {
      // A service principal: the issuer's deterministic "no challenge can be answered". Expected on every
      // request, so not a failure.
      logger.debug("realmid: mfa challenge mint refused (412 mfa_required); answering mfa_required without a token");
    } else {
      logger.warn("realmid: mfa challenge mint failed; answering mfa_required without a token", {
        message: (e as Error).message,
      });
    }
  }
  sendJson(res, 412, {
    error: {
      code,
      message: code === "mfa_registration_required" ? "mfa registration required" : "MFA required for this resource",
    },
    mfa_challenge_token: challenge?.mfaChallengeToken,
    methods: challenge?.methods ?? ["totp"],
    max_age_seconds: maxAgeSeconds,
    reason,
  });
}

// ---- response helpers ----

/** SPEC §10.5 origin guard: null when the request may proceed, else the refusal to write. */
async function checkOrigin(realm: Realm, req: ConnectReq, cfg: Resolved, logger: Logger): Promise<RealmError | null> {
  if (cfg.originEnforcement === "off") return null;
  if (cfg.originEnforcement === "auto") {
    try {
      const info = await realm.info();
      if (info["origin_enforcement"] !== "required") return null;
    } catch (e) {
      logger.warn("realmid: origin policy unreadable; not enforcing", { error: (e as Error).message });
      return null; // auto fails open on a discovery error
    }
  }
  const origin = headerStr(req.headers["origin"])?.trim();
  if (!origin) {
    return new RealmError({ code: "missing_origin", message: "Origin header required", httpStatus: 403 });
  }
  let ok: boolean;
  try {
    ok = await realm.origins.validate({ realmId: realm.realmId, origin });
  } catch (e) {
    logger.warn("realmid: origin allowlist unreadable", { error: (e as Error).message });
    return new RealmError({ code: "server_error", message: "origin allowlist unavailable", httpStatus: 502 });
  }
  return ok ? null : new RealmError({ code: "realm_origin_mismatch", message: "Origin not allowed for this realm", httpStatus: 403 });
}

async function respondAuthFailure(res: ConnectRes, err: RealmError, req: ConnectReq, stage: AuthFailureStage, hook?: MiddlewareConfig["onAuthFailure"], relay = true) {
  if (hook) {
    try {
      await hook(req, err, stage);
    } catch {
      // observe-only: a hook error never changes the response
    }
  }
  const revoked = err.details?.["revoked"] === true;
  if (relay) relayRetryAfter(res, err);
  sendJson(res, relayStatus(err, 401), {
    error: { code: err.code, message: err.message },
    ...(revoked ? { revoked: true } : {}),
  });
}

/** The issuer's `Retry-After` (whole seconds) goes to the browser; an error with none produces no header. */
function relayRetryAfter(res: ConnectRes, err: RealmError): void {
  if (err.retryAfterSeconds !== undefined && !res.headersSent) res.setHeader("retry-after", String(err.retryAfterSeconds));
}

function sendJson(res: ConnectRes, status: number, body: unknown): void {
  if (!res.headersSent) {
    res.statusCode = status;
    res.setHeader("content-type", "application/json; charset=utf-8");
  }
  res.end(JSON.stringify(body));
}

function sendError(res: ConnectRes, err: unknown): void {
  if (err instanceof RealmError) {
    relayRetryAfter(res, err);
    sendJson(res, relayStatus(err, 500), {
      ...(err.details ?? {}),
      error: { code: err.code, message: err.message }, // the envelope wins over a details key
    });
    return;
  }
  sendJson(res, 500, {
    error: { code: "server_error", message: (err as Error).message ?? "unknown" },
  });
}

// ---- cookie helpers ----

function setRefreshCookie(res: ConnectRes, cfg: Resolved, value: string) {
  const parts = [
    `${cfg.cookieName}=${encodeURIComponent(value)}`,
    "HttpOnly",
    `SameSite=${sameSiteToken(cfg.cookieSameSite)}`,
    "Path=/",
  ];
  if (cfg.cookieSecure) parts.push("Secure");
  if (cfg.cookieDomain) parts.push(`Domain=${cfg.cookieDomain}`);
  appendSetCookie(res, parts.join("; "));
  evictOtherScopes(res, cfg);
}

const normScope = (d: string): string => d.replace(/^\./, "").toLowerCase();

/** Deletions for the scopes this config no longer (or never) writes (SPEC §10.2). */
function evictOtherScopes(res: ConnectRes, cfg: Resolved): void {
  const current = cfg.cookieDomain ? normScope(cfg.cookieDomain) : "";
  const scopes = new Set<string>();
  if (cfg.cookieDomain) scopes.add(""); // widening: evict the host-only twin
  for (const d of cfg.cookieDomainMigrateFrom) scopes.add(normScope(d));
  for (const sc of scopes) {
    if (sc === current) continue; // never delete the scope being written
    const parts = [
      `${cfg.cookieName}=`, "HttpOnly", `SameSite=${sameSiteToken(cfg.cookieSameSite)}`, "Path=/",
      "Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    ];
    if (cfg.cookieSecure) parts.push("Secure");
    if (sc) parts.push(`Domain=${sc}`);
    appendSetCookie(res, parts.join("; "));
  }
}

function clearRefreshCookie(res: ConnectRes, cfg: Resolved) {
  const parts = [
    `${cfg.cookieName}=`,
    "HttpOnly",
    `SameSite=${sameSiteToken(cfg.cookieSameSite)}`,
    "Path=/",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (cfg.cookieSecure) parts.push("Secure");
  if (cfg.cookieDomain) parts.push(`Domain=${cfg.cookieDomain}`);
  appendSetCookie(res, parts.join("; "));
  evictOtherScopes(res, cfg);
}

function sameSiteToken(s: "lax" | "strict" | "none"): string {
  if (s === "strict") return "Strict";
  if (s === "none") return "None";
  return "Lax";
}

function appendSetCookie(res: ConnectRes, cookie: string) {
  const existing = res.getHeader?.("set-cookie");
  if (!existing) {
    res.setHeader("set-cookie", cookie);
    return;
  }
  if (Array.isArray(existing)) {
    res.setHeader("set-cookie", [...existing, cookie]);
  } else {
    res.setHeader("set-cookie", [String(existing), cookie]);
  }
}

function readCookies(req: ConnectReq, name: string): string[] {
  const raw = headerStr(req.headers["cookie"]);
  const out: string[] = [];
  if (!raw) return out;
  for (const pair of raw.split(/;\s*/)) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    if (pair.slice(0, eq) !== name) continue;
    const v = decodeURIComponent(pair.slice(eq + 1));
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

// ---- request helpers ----

async function readJsonBody(req: IncomingMessageLike): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object") {
    return req.body as Record<string, unknown>;
  }
  // Pull from stream if available (raw http).
  if (typeof req.on !== "function") return {};
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    req.on!("data", (c: unknown) => {
      if (c instanceof Uint8Array) chunks.push(c);
      else if (typeof c === "string") chunks.push(new TextEncoder().encode(c));
      else chunks.push(new TextEncoder().encode(String(c)));
    });
    req.on!("end", () => {
      let total = 0;
      for (const c of chunks) total += c.byteLength;
      const merged = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
      const text = new TextDecoder().decode(merged);
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text) as Record<string, unknown>);
      } catch (e) {
        reject(e);
      }
    });
    req.on!("error", reject);
  });
}

function headerStr(v: string | string[] | undefined): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v;
}

export function pathOnly(url: string): string {
  const q = url.indexOf("?");
  return q < 0 ? url : url.slice(0, q);
}

// ---- glob matcher ----

export type MatchKind = "exempt" | "mfa" | "scope";

/**
 * SPEC §11.4.1 `SPEC11_4_1_canon` rules 1-3, shared by the pattern and the path: ONE trailing
 * slash is removed (when longer than `/`), then ASCII `A-Z` is lowercased. Never a regex `i`
 * flag (JS `/i` without `/u` folds non-ASCII), never decoding, collapsing or dot-segment work.
 */
export function canonicalPath(s: string): string {
  const t = s.length > 1 && s.endsWith("/") ? s.slice(0, -1) : s;
  return t.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

/**
 * The ONE matcher for `exemptPaths`, `mfaProtectedPaths` and `ScopeRule` paths (SPEC11_4_1_canon).
 * `{name}` is a placeholder for `mfa` and `scope`; `exempt` keeps braces literal.
 */
export function canonicalMatch(pattern: string, kind: MatchKind, path: string): boolean {
  const braces = kind !== "exempt";
  return globToRegex(canonicalPath(pattern), braces).test(canonicalPath(path));
}

/**
 * Tiny glob matcher. Supports `*` (one segment), `**` (zero or more
 * segments). No braces, no character classes — partners can use multiple
 * patterns if they need an alternation.
 *
 * @deprecated Use {@link canonicalMatch}: this one is case-sensitive and does not fold a trailing
 * slash, so a gate built on it leaves `/Admin/x` and `/admin/x/` open where the SDK gates them
 * (SPEC11_4_1_ts_exports). Still exported; removing it would be breaking.
 */
export function globMatch(pattern: string, path: string, opts: { braces?: boolean } = {}): boolean {
  return globToRegex(pattern, opts.braces === true).test(path);
}

/**
 * `braces: true` (mfaProtectedPaths, ScopeRule paths — SPEC §10.2 / §11.4.1)
 * turns a WHOLE-SEGMENT `{name}` into one non-empty segment (`[^/]+`); any
 * other brace form throws. `exemptPaths` keeps the default (braces literal): a
 * placeholder there would widen an exemption, the fail-open direction.
 * `/x/**` matches the bare `/x` (v0.63.0, BREAKING vs v0.62).
 */
function globToRegex(pat: string, braces = false): RegExp {
  if (braces) assertBracesWellFormed(pat);
  let re = "^";
  let i = 0;
  // A leading `**/` reads as `/**/`: zero or more whole segments, the boundary stays.
  if (pat.startsWith("**/")) {
    re += "(?:/.*)?/";
    i = 3;
  }
  while (i < pat.length) {
    const c = pat[i]!;
    if (c === "/" && pat[i + 1] === "*" && pat[i + 2] === "*" && (i + 3 === pat.length || pat[i + 3] === "/")) {
      // `/**` = zero or more segments, so it also matches the bare prefix.
      re += "(?:/.*)?";
      i += 3;
      // A following "/" is KEPT as the boundary before the next literal: `/a/**/b`
      // must not match `/ab` or `/a/xb` (that failed OPEN for exemptPaths).
      if (pat[i] === "/") { re += "/"; i++; }
    } else if (c === "*" && pat[i + 1] === "*") {
      if (pat[i + 2] === "/" && pat[i - 1] === "/") {
        // A whole-segment `**/` (after `/**/`): zero or more segments.
        re += "(?:.*/)?";
        i += 3;
      } else {
        // `**` shares its segment with a literal: the `/` written after it stays.
        re += ".*";
        i += 2;
      }
    } else if (c === "*") {
      re += "[^/]*";
      i++;
    } else if (braces && c === "{") {
      const close = pat.indexOf("}", i);
      re += "[^/]+";
      i = close + 1;
    } else if (/[.+?^${}()|[\]\\]/.test(c)) {
      re += "\\" + c;
      i++;
    } else {
      re += c;
      i++;
    }
  }
  re += "$";
  return new RegExp(re);
}

/** SPEC §11.4.1 grammar: `{name}` must be a whole segment, name = 1*(ALPHA/DIGIT/_/-). */
function assertBracesWellFormed(pat: string): void {
  if (!/[{}]/.test(pat)) return;
  for (const seg of pat.split("/")) {
    if (!/[{}]/.test(seg)) continue;
    if (!/^\{[A-Za-z0-9_-]+\}$/.test(seg)) {
      throw new RealmError({
        code: "invalid_config",
        message: `realmid: path "${pat}": "{name}" must be a whole path segment (name = letters, digits, _ or -)`,
      });
    }
  }
}

