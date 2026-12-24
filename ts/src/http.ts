/**
 * Internal HTTP client. Wraps fetch and translates non-2xx responses + network
 * failures into RealmError. Server error envelopes are expected in the shape:
 *   { error: { code, message }, ...siblings }
 * where siblings (e.g. mfa_challenge_token) flow into RealmError.details.
 *
 * Authorization is sourced from a platform-token manager (SPEC §4.0):
 * every outbound request — including `auth.login` — uses the
 * short-lived platform token. The raw API key only travels on the
 * `POST /auth/platform-token` call inside `PlatformTokenManager`.
 */

import { RealmError, parseRetryAfterSeconds, statusToCode, isKnownCode, type ErrorCode } from "./errors.js";
import { parseErrorEnvelope } from "./envelope.js";
import { ActorRequiredError } from "./actor-required.js";
import { DeviceApprovalNotAllowedError } from "./device-approval-not-allowed.js";
import { typedPasskeyError } from "./passkey-errors.js";
import { DirectorySignInRequiredError } from "./sign-in-directory.js";
import type { Logger } from "./logger.js";
import { NOOP_LOGGER, redactCredential } from "./logger.js";
import type { PlatformTokenManager } from "./platform-token-manager.js";

export interface HttpClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  /**
   * Source of the platform token used for normal management/auth calls.
   * When omitted, requests go out unauthenticated (e.g. JWKS, public
   * info routes).
   */
  platformTokens?: PlatformTokenManager;
  logger?: Logger;
  /**
   * The end user's *verified* access JWT, forwarded as `X-User-Token` on every
   * request this client makes (SPEC §4 verified on-behalf-of; ADR-056). Set by
   * `realm.withUserToken(jwt)` rather than directly: a client carrying a user
   * token is a DERIVED client, so a user's identity can never leak onto the
   * long-lived realm handle. A per-call `headers["x-user-token"]` still wins.
   */
  userToken?: string;
}

export interface RequestOptions {
  method?: string;
  path: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  /**
   * The call acts AS a person, key or service account (R60/R61): with no `X-User-Token` (from
   * `realm.withUserToken` or a per-call header) it is refused locally as `ActorRequiredError` and
   * nothing is sent. The platform token is ALWAYS the bearer; no mode puts a user token there.
   */
  requireActor?: boolean;
  /** Extra headers (e.g. Origin) merged after defaults. */
  headers?: Record<string, string>;
  /**
   * Skip the platform-token mint for this call (used internally so the
   * manager itself doesn't recurse). Defaults to false.
   */
  skipPlatformToken?: boolean;
  /**
   * Re-labels a failure to get the platform token, so a caller can tell it from a refusal of the
   * request itself. Not called for anything the request answers.
   */
  onPlatformTokenError?: (e: unknown) => unknown;
}

export class HttpClient {
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;
  private readonly platformTokens?: PlatformTokenManager;
  private readonly logger: Logger;
  private readonly opts: HttpClientOptions;
  private readonly userToken?: string;

  constructor(opts: HttpClientOptions) {
    this.opts = opts;
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.fetch = opts.fetch ?? globalThis.fetch.bind(globalThis);
    this.platformTokens = opts.platformTokens;
    this.logger = opts.logger ?? NOOP_LOGGER;
    this.userToken = opts.userToken;
  }

  /**
   * Returns a COPY of this client that forwards `accessJWT` as `X-User-Token`.
   * The platform-token manager is shared, so the derived client reuses the
   * cached platform token instead of re-minting one per user.
   */
  withUserToken(accessJWT: string): HttpClient {
    return new HttpClient({ ...this.opts, userToken: accessJWT });
  }

  async request<T = unknown>(opts: RequestOptions): Promise<T> {
    const url = this.buildUrl(opts.path, opts.query);
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "accept": "application/json",
    };

    if (opts.requireActor && !this.userToken && !hasHeader(opts.headers, "x-user-token")) {
      throw new ActorRequiredError();
    }
    let bearer: string | undefined;
    if (!opts.skipPlatformToken && this.platformTokens) {
      try {
        bearer = await this.platformTokens.getToken();
      } catch (e) {
        throw opts.onPlatformTokenError ? opts.onPlatformTokenError(e) : e;
      }
    }
    if (bearer) headers["authorization"] = `Bearer ${bearer}`;
    // The client-scoped user token is ADDITIVE — the platform token stays the
    // wire bearer (ADR-056). Set before the per-call merge so an explicit
    // header still wins. Per-call keys are lower-cased on the way in: `fetch`
    // treats header names case-insensitively and would otherwise APPEND a
    // differently-cased duplicate ("a, b") instead of overriding it.
    if (this.userToken) headers["x-user-token"] = this.userToken;
    if (opts.headers) {
      for (const [k, v] of Object.entries(opts.headers)) headers[k.toLowerCase()] = v;
    }

    const init: RequestInit = {
      method: opts.method ?? "GET",
      headers,
    };
    if (opts.body !== undefined) {
      init.body = JSON.stringify(opts.body);
    }

    this.logger.debug("realmid: outbound request", {
      method: init.method,
      path: opts.path,
      bearer: bearer ? redactCredential(bearer) : "<none>",
    });

    let resp: Response;
    try {
      resp = await this.fetch(url, init);
    } catch (e) {
      this.logger.error("realmid: network error", {
        method: init.method,
        path: opts.path,
        message: (e as Error).message,
      });
      throw new RealmError({
        code: "network",
        message: `network error calling ${opts.method ?? "GET"} ${opts.path}: ${(e as Error).message}`,
        cause: e,
      });
    }

    // SPEC §4.0 step 4: re-mint + retry ONCE when the platform bearer itself was refused.
    if (resp.status === 401) {
      const fresh = await this.refreshOnRefusal(resp, headers, opts.method ?? "GET", opts.path);
      if (fresh !== undefined) {
        headers["authorization"] = `Bearer ${fresh}`;
        try {
          resp = await this.fetch(url, init);
        } catch (e) {
          throw new RealmError({
            code: "network",
            message: `network error calling ${opts.method ?? "GET"} ${opts.path}: ${(e as Error).message}`,
            cause: e,
          });
        }
      }
    }

    if (resp.status === 204) {
      this.logger.debug("realmid: response 204", { path: opts.path });
      return undefined as T;
    }

    const text = await resp.text();
    let body: unknown;
    if (text.length === 0) {
      body = undefined;
    } else {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }

    if (!resp.ok) {
      const err = mapErrorResponse(
        resp.status, body, opts.method ?? "GET", opts.path, parseRetryAfterSeconds(resp.headers.get("retry-after")),
      );
      this.logger.error("realmid: request failed", {
        method: init.method,
        path: opts.path,
        status: resp.status,
        code: err.code,
      });
      throw err;
    }
    this.logger.debug("realmid: response ok", {
      method: init.method,
      path: opts.path,
      status: resp.status,
    });
    return body as T;
  }

  /**
   * Like {@link request} but returns the raw `Response` without mapping a non-2xx answer to an error:
   * for a relay (the integration token handler) that must pass an issuer's status, body and
   * `Retry-After` through unchanged. The platform token is the bearer; a network failure is a
   * `RealmError{network}`.
   */
  async requestRaw(opts: RequestOptions): Promise<Response> {
    const headers: Record<string, string> = { "content-type": "application/json", "accept": "application/json" };
    if (!opts.skipPlatformToken && this.platformTokens) headers["authorization"] = `Bearer ${await this.platformTokens.getToken()}`;
    if (this.userToken) headers["x-user-token"] = this.userToken;
    for (const [k, v] of Object.entries(opts.headers ?? {})) headers[k.toLowerCase()] = v;
    const init: RequestInit = { method: opts.method ?? "GET", headers };
    if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
    const url = this.buildUrl(opts.path, opts.query);
    const send = async (): Promise<Response> => {
      try {
        return await this.fetch(url, init);
      } catch (e) {
        throw new RealmError({
          code: "network",
          message: `network error calling ${opts.method ?? "GET"} ${opts.path}: ${(e as Error).message}`,
          cause: e,
        });
      }
    };
    const resp = await send();
    if (resp.status === 401) {
      const fresh = await this.refreshOnRefusal(resp, headers, opts.method ?? "GET", opts.path);
      if (fresh !== undefined) {
        headers["authorization"] = `Bearer ${fresh}`;
        return send();
      }
    }
    return resp;
  }

  /**
   * SPEC §4.0 step 4. Rule 4a: only a 401 that states `invalid_bearer`, or states no code at all,
   * on a call whose bearer is the cached platform token asks the manager for a replacement;
   * undefined = do not retry. The message text is never read. Rule 4b: a route on the closed
   * one-use-secret list is never resent. Reads a CLONE of the response, so the caller still owns
   * the original body.
   */
  private async refreshOnRefusal(
    resp: Response,
    headers: Record<string, string>,
    method: string,
    path: string,
  ): Promise<string | undefined> {
    if (!this.platformTokens) return undefined;
    if (neverResent(method, path)) return undefined;
    const m = /^Bearer (.+)$/.exec(headers["authorization"] ?? "");
    if (!m || !m[1]) return undefined;
    let stated: string | undefined;
    try {
      const text = await resp.clone().text();
      stated = parseErrorEnvelope(text.length ? JSON.parse(text) : undefined, 401).code;
    } catch {
      return undefined;
    }
    // Rule 4a: `invalid_bearer` OR no stated code (GoFr's auth middleware refuses an expired
    // bearer code-less: `{"error":{"message":"your session has expired, ..."}}`). `unauthorized`
    // is a stated code and never retried.
    if (stated !== undefined && stated !== "" && stated !== "invalid_bearer") return undefined;
    return this.platformTokens.refreshAfterRefusal(m[1]);
  }

  private buildUrl(path: string, query?: Record<string, string | number | undefined>): string {
    let url = this.baseUrl + (path.startsWith("/") ? path : `/${path}`);
    if (query) {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== "") {
          params.set(k, String(v));
        }
      }
      const qs = params.toString();
      if (qs) url += `?${qs}`;
    }
    return url;
  }
}

/**
 * SPEC §4.0 rule 4b (SPEC.md:1019): the CLOSED list of issuer routes that carry a one-use secret
 * and are sent exactly once whatever the 401 says. Matched on method and path, query ignored;
 * `{…}` is one path segment.
 */
const NEVER_RESENT: ReadonlyArray<readonly [string, string]> = [
  ["POST", "/auth/login"],
  ["POST", "/auth/token"],
  ["POST", "/auth/token/partial"],
  ["POST", "/auth/refresh"],
  ["POST", "/auth/mfa/verify"],
  ["POST", "/auth/mfa/recovery"],
  ["POST", "/auth/otp/verify"],
  ["POST", "/auth/password/reset"],
  ["POST", "/auth/invitations/accept"],
  ["POST", "/auth/passkeys/register/finish"],
  ["POST", "/auth/device-authorizations/approve"],
  ["PUT", "/me/password"],
  ["POST", "/me/contacts/{contact_id}/proof/confirm"],
  ["DELETE", "/auth/mfa"],
  ["POST", "/tenants/{tenantId}/users/{uid}/mfa/confirm"],
  ["POST", "/auth/device-authorizations/deny"],
  ["POST", "/platforms/{id}/signing-keys/split/{kid}/handshake/complete"],
  ["POST", "/platforms/{id}/signing-keys/split/downgrade"],
];

function neverResent(method: string, path: string): boolean {
  const q = path.indexOf("?");
  const got = (q >= 0 ? path.slice(0, q) : path).replace(/^\/+|\/+$/g, "").split("/");
  const m = method.toUpperCase();
  return NEVER_RESENT.some(([rm, rp]) => {
    if (rm !== m) return false;
    const want = rp.slice(1).split("/");
    return (
      want.length === got.length &&
      want.every((seg, i) => (seg.startsWith("{") && seg.endsWith("}") ? got[i] !== "" : seg === got[i]))
    );
  });
}

function mapErrorResponse(
  status: number,
  body: unknown,
  method: string,
  path: string,
  retryAfterSeconds?: number,
): RealmError {
  // The three envelope shapes are parsed in ONE place (envelope.ts) and mapped
  // into the SDK taxonomy here. An unrecognised server code is preserved under
  // `details.server_code` rather than dropped: a code the union does not yet
  // name is still the only thing that tells a caller which remedy applies.
  const env = parseErrorEnvelope(body, status);
  const code: ErrorCode = isKnownCode(env.code) ? env.code : statusToCode(status);
  const message =
    env.message === `HTTP ${status}`
      ? `${method} ${path} failed with HTTP ${status}`
      : env.message;
  let details = env.details;
  if (env.code !== undefined && !isKnownCode(env.code)) {
    details = { ...(details ?? {}), server_code: env.code };
  }
  // R86: the server's `actor_required` is the SAME typed error as the SDK's local refusal.
  if (code === "actor_required") return new ActorRequiredError({ message, httpStatus: status, details });
  if (code === "device_approval_not_allowed") return new DeviceApprovalNotAllowedError({ message, httpStatus: status, details });
  if (code === "directory_sign_in_required") return new DirectorySignInRequiredError({ message, httpStatus: status, details, retryAfterSeconds });
  const pk = typedPasskeyError(code, { message, httpStatus: status, details, retryAfterSeconds });
  if (pk) return pk;
  return new RealmError({ code, message, httpStatus: status, details, retryAfterSeconds });
}

function hasHeader(h: Record<string, string> | undefined, name: string): boolean {
  if (!h) return false;
  return Object.keys(h).some((k) => k.toLowerCase() === name && h[k] !== "");
}
