export type ErrorCode =
  | "network_error"
  | "unauthorized"
  | "forbidden"
  | "session_expired"
  | "session_replaced"
  | "session_revoked"
  // ADR-107 D10 — the access token was minted before the subject's authority
  // changed. NOT a session failure: the remedy is one refresh, and the session
  // continues (D11 is explicit that demotion does not evict it).
  //
  // It has to be its own code precisely because it arrives as a 401. Collapsed
  // into `unauthorized` it would be swept into the sign-out branch, and the
  // user would be signed out on PROMOTION — on a grant that just widened their
  // access.
  | "token_stale"
  | "mfa_required"
  | "mfa_registration_required"
  | "mfa_failed"
  | "session_limit_reached"
  | "tenants_required"
  | "tenant_not_found"
  | "no_pending_login"
  | "bad_request"
  | "server_error"
  | "unsupported_provider"
  | "provider_not_configured"
  | "oidc_state_mismatch"
  // The IdP came back with `?error=` instead of `?code=` — the user declined
  // consent, the app is misconfigured, the provider is down. `completeSignIn`
  // used to return `null` here, which is the same value it returns for "this
  // is not a callback at all", so every app had to re-parse the query string
  // itself to tell a refusal from an ordinary page load. `message` is already
  // the user-facing sentence; `body` carries the raw
  // `{ error, error_description }` for logging.
  | "oidc_provider_error"
  | "no_browser"
  // Device approval (SPEC §3.1, §15). Carried verbatim from the BFF / issuer.
  | "device_code_attempts_exceeded"
  | "subject_suspended"
  | "device_authorization_not_pending"
  | "device_authorization_collected"
  | "revoke_existing_sessions_required"
  | "invalid_client_id"
  | "tenant_not_member"
  | "device_approval_not_allowed"
  // Passkeys (SPEC §3.1, §16.7). The first five are BROWSER-ONLY: raised from a DOMException, never
  // sent by a server. The last three are server codes a passkey login can answer (§16.12), kept so a
  // screen can tell them from a generic 403 / 409.
  | "passkey_cancelled"
  | "passkey_aborted"
  | "passkey_origin_mismatch"
  | "passkey_unsupported"
  | "passkey_failed"
  | "passkey_already_registered"
  | "passkey_second_factor_only"
  | "passkey_sign_in_disabled"
  | "passkey_wrong_org"
  // BFF-only (SPEC §3.1 amendment 2026-12-03, owner ruling A): the passkey enrol-options route answers 400
  // `tenant_mismatch` when the `tenant_id` sent is not the session's org. The issuer never sends it.
  | "tenant_mismatch"
  // SPEC §18.3: the organization accepts only company accounts for this address. The session is
  // kept; `details` carries `tenant_id`, `domain` and, for Google or Microsoft only, `provider`.
  | "directory_sign_in_required"
  // A "may arrive" literal (SPEC §3.3): typed so `e.code === "mfa_too_many_fails"` compiles without a cast, but
  // NOT registered in KNOWN_ERROR_CODES. On the MFA routes (`classifyKeepingServerCode`) it arrives on `code`;
  // elsewhere it stays in `details.server_code`.
  | "mfa_too_many_fails"
  | "unknown";

/**
 * Every `ErrorCode`, as a set. `Record<ErrorCode, true>` makes the compiler refuse a union member missing
 * here, so `isKnownErrorCode` cannot drift from the type (SPEC §3.3/§3.4: a code NOT in here is preserved
 * as `details.server_code`).
 */
// `mfa_too_many_fails` is excluded on purpose: a may-arrive literal is typed, never registered (SPEC §3.3), so
// `isKnownErrorCode` and the envelope are unchanged.
const KNOWN_ERROR_CODES: Record<Exclude<ErrorCode, "mfa_too_many_fails">, true> = {
  network_error: true, unauthorized: true, forbidden: true, session_expired: true, session_replaced: true,
  session_revoked: true, token_stale: true, mfa_required: true, mfa_registration_required: true,
  mfa_failed: true, session_limit_reached: true, tenants_required: true, tenant_not_found: true,
  no_pending_login: true, bad_request: true, server_error: true, unsupported_provider: true,
  provider_not_configured: true, oidc_state_mismatch: true, oidc_provider_error: true, no_browser: true,
  device_code_attempts_exceeded: true, subject_suspended: true, device_authorization_not_pending: true,
  device_authorization_collected: true, revoke_existing_sessions_required: true, invalid_client_id: true,
  tenant_not_member: true, device_approval_not_allowed: true, passkey_cancelled: true, passkey_aborted: true,
  passkey_origin_mismatch: true, passkey_unsupported: true, passkey_failed: true,
  passkey_already_registered: true, passkey_second_factor_only: true, passkey_sign_in_disabled: true,
  passkey_wrong_org: true, tenant_mismatch: true, directory_sign_in_required: true, unknown: true,
};

export function isKnownErrorCode(code: string): code is ErrorCode {
  return Object.prototype.hasOwnProperty.call(KNOWN_ERROR_CODES, code);
}

/** Every passkey code `ErrorCode` names (SPEC §3.1). Browser-only codes live here and nowhere else. */
export const PASSKEY_CODES: readonly ErrorCode[] = [
  "passkey_cancelled",
  "passkey_aborted",
  "passkey_origin_mismatch",
  "passkey_unsupported",
  "passkey_failed",
  "passkey_already_registered",
  "passkey_second_factor_only",
  "passkey_sign_in_disabled",
  "passkey_wrong_org",
];

const TOKEN_KEYS = ["accessToken", "access_token", "refreshToken", "refresh_token", "session_token"];

/**
 * Single error type used across the SDK. `code` is the canonical reason
 * partners switch on; `body` carries gate-specific payloads (mfa
 * challengeToken, session-limit revocationToken, tenants_required picker).
 */
export class RealmError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly body: unknown;
  /**
   * The server's envelope siblings (gate payloads such as `revocation_token`), and for a step-up `412`
   * from `realm.device.*` the classified `details.stepUp` challenge (SPEC §15.8). Absent when the
   * call that raised this error did not collect any.
   */
  readonly details?: Record<string, unknown>;
  /** Seconds to wait, from the `Retry-After` header (also in `details.retryAfter`). SPEC §15.9. */
  readonly retryAfter?: number;

  constructor(
    code: ErrorCode,
    message: string,
    status = 0,
    body: unknown = undefined,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "RealmError";
    this.code = code;
    this.status = status;
    this.body = body;
    if (details) {
      this.details = details;
      if (typeof details.retryAfter === "number") this.retryAfter = details.retryAfter;
    }
    // This refusal leaves the session alive, and apps log it: no token is printed or serialised.
    // `body` stays readable, for the refresh token a backend hands back in it.
    if (code === "directory_sign_in_required") {
      Object.defineProperty(this, "body", { enumerable: false });
      if (details) this.details = Object.fromEntries(Object.entries(details).filter(([k]) => !TOKEN_KEYS.includes(k)));
    }
  }
}

export function classifyHttpStatus(status: number, body?: unknown): ErrorCode {
  // A passkey code the server sent keeps its own name whatever the status: a 403 `passkey_wrong_org`
  // collapsed into `forbidden` is a screen that cannot say what went wrong (SPEC §16.12).
  for (const path of DEFAULT_CODE_PATHS) {
    const wire = pluckPath(body, path);
    if (typeof wire === "string" && (PASSKEY_CODES as readonly string[]).includes(wire)) return wire as ErrorCode;
    // Likewise `directory_sign_in_required` (SPEC §18.3): as `forbidden` no screen could offer the other sign-in.
    if (wire === "directory_sign_in_required") return wire;
  }
  // A backend on an SDK that does not know the code sends it as `server_code` beside a 403 `forbidden`.
  if (status === 403 && DEFAULT_CODE_PATHS.some((p) => pluckPath(body, p) === "forbidden")) {
    for (const path of [["server_code"], ["error", "server_code"]]) {
      if (pluckPath(body, path) === "directory_sign_in_required") return "directory_sign_in_required";
    }
  }
  if (status === 401) {
    // The ONE wire code this classifier reads from the body rather than
    // inferring from the message. It is deliberately not a general "trust the
    // body's code" rule: the classifier's contract is a CLASSIFICATION, and
    // `.body.code` stays the fact. But `token_stale` cannot be inferred — it is
    // a plain 401 whose message is prose — and misreading it as `unauthorized`
    // signs the user out on promotion (ADR-107 D10).
    for (const path of DEFAULT_CODE_PATHS) {
      if (pluckPath(body, path) === "token_stale") return "token_stale";
    }
    const msg = extractMessage(body);
    if (/replaced|invalidated/i.test(msg)) return "session_replaced";
    if (/revoked/i.test(msg)) return "session_revoked";
    if (/expired/i.test(msg)) return "session_expired";
    return "unauthorized";
  }
  if (status === 403) return "forbidden";
  if (status === 404) return "tenant_not_found";
  if (status >= 400 && status < 500) return "bad_request";
  if (status >= 500) return "server_error";
  return "unknown";
}

/** The classifications `classifyHttpStatus` falls back to from the STATUS alone; a body code may replace these. */
const STATUS_ONLY_CODES: readonly ErrorCode[] = ["unauthorized", "forbidden", "tenant_not_found", "bad_request", "server_error", "unknown"];

/**
 * `classifyHttpStatus`, except that a server code the SDK has no mapping for survives (SPEC §16.7):
 * when the status classification is only a status-class fallback and the body carries its own string
 * code, that code is the answer. Codes the SDK already maps (token_stale, session_*, PASSKEY_CODES)
 * are untouched. Used by the passkey sign-in, MFA and enrol calls only.
 */
export function classifyKeepingServerCode(status: number, body?: unknown): ErrorCode {
  const base = classifyHttpStatus(status, body);
  if (!STATUS_ONLY_CODES.includes(base)) return base;
  for (const path of DEFAULT_CODE_PATHS) {
    const wire = pluckPath(body, path);
    if (typeof wire === "string" && wire.length > 0) return wire as ErrorCode;
  }
  return base;
}

export function extractMessage(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const b = body as Record<string, unknown>;
  if (typeof b.message === "string") return b.message;
  const err = b.error;
  if (err && typeof err === "object" && typeof (err as Record<string, unknown>).message === "string") {
    return (err as Record<string, string>).message;
  }
  return "";
}

/** Read a dotted/array path out of a parsed body. Returns undefined if any segment is missing. */
export function pluckPath(body: unknown, path: string[] | undefined): unknown {
  if (!path || path.length === 0) return undefined;
  let cur: unknown = body;
  for (const seg of path) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

/** Default body locations the SDK probes for a `code` field, in order. */
export const DEFAULT_CODE_PATHS: string[][] = [["code"], ["error", "code"]];
