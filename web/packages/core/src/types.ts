/**
 * Public types for @realm-id/web. The SDK speaks a *canonical* internal
 * shape (camelCase, expiresIn-or-expiresAt). Partner BFFs whose wire
 * shape diverges plug in `adapters` (see ResponseAdapters) and `gates`
 * (see GateRule) to translate. Defaults match BFF-SPEC.md.
 */

import type { StorageAdapter } from "./storage.js";
import type { StepUpPrompt } from "./stepup.js";

/** Login methods the spec recognises; partners may add their own. */
export type LoginMethod = "firebase" | "google" | "microsoft" | "password" | "otp" | (string & {});

/** ADR-117 D6: what an invitation sign-up link points at (`inspectInvitation`). */
export interface InvitationInspection {
  tenantId: string;
  tenantDisplayName: string;
  /** When the link stops working (ISO-8601, as the issuer sent it). */
  expiresAt: string;
}

/** ADR-117 D6: the sign-up form (`acceptInvitation`). The token is the credential. */
export interface AcceptInvitationRequest {
  token: string;
  username: string;
  password: string;
}

export interface LoginRequest {
  method: LoginMethod;
  providerToken?: string;
  email?: string;
  password?: string;
  otpCode?: string;
  /**
   * ADR-103/104 — the handle for a CREDENTIAL grant (`method: "password"` or
   * `"otp"`): an email, an E.164 phone, or a username.
   *
   * ⚠️ Passed through VERBATIM. The issuer classifies it ONCE against three
   * disjoint grammars, so nothing between the input field and the issuer may
   * reshape it: a layer that trimmed or lower-cased or "fixed" a phone number
   * would make the resolved identity depend on which door the request came
   * through. Normalising a phone is the UI's job, at the input, exactly once.
   */
  identifier?: string;
  /** The password (ADR-104) or the OTP value (ADR-103). */
  presented?: string;
  /**
   * ADR-111 (SPEC §4.1.8) — the replacement password, sent ONLY after a login
   * answered `403 password_must_change`; `presented` is then the CURRENT
   * (administrator-set) password. Wire: `new_password`. Not pre-validated here:
   * the issuer answers `password_too_short` / `password_too_long` /
   * `password_unchanged`.
   */
  newPassword?: string;
  /** Optional tenant pin — server may use to scope discovery / signup. */
  tenantId?: string;
  /** Pass-through for partner-specific fields (e.g. realmId, captchaToken). */
  [k: string]: unknown;
}

export interface UserSummary {
  id: string;
  email?: string;
  displayName?: string;
  [k: string]: unknown;
}

export interface TenantRef {
  id: string;
  role: string;
  displayName?: string;
  /** Per-tenant MFA policy hint surfaced by some BFFs. Optional; partners ignore if unused. */
  mfaRequired?: boolean;
  /** SPEC §18.4: this session cannot open the org, which accepts only the company accounts `directory` names. */
  directorySignInRequired?: boolean;
  /** `provider` is absent for any company account of `domain`. */
  directory?: { provider?: string; domain: string };
}

/** An organization a sign-in did not open (SPEC §18.4). */
export interface NotOpenedTenant {
  tenantId: string;
  displayName?: string;
  /** `directory_sign_in_required` or `contact_admin_required`; the latter has no provider or domain. */
  code: string;
  provider?: string;
  domain?: string;
}

/**
 * Canonical login response. Adapters normalise partner BFFs into this
 * shape. All fields are optional because:
 *
 *  - `tenantsRequired: true` branch carries no tokens, just a picker.
 *  - `mfa` branch (success-body MFA gate) carries no tokens until verify.
 *  - HTTP-status gates surface as errors before this object is built.
 */
export interface LoginResponse {
  accessToken?: string;
  expiresIn?: number;
  expiresAt?: string | number;
  user?: UserSummary;
  tenants?: TenantRef[];
  defaultTenantId?: string;
  /** SPEC §18.4: organizations this sign-in was refused by; absent when nothing was. */
  notOpened?: NotOpenedTenant[];
  /** Issuer's re-enrol signal (SPEC §16.13); absent means "not said", never `false`. */
  passkeyReenrolSuggested?: boolean;
  /** Success-body MFA gate (BFF-SPEC v0.1). Status-based gates raise errors instead. */
  mfa?: { challengeId?: string; challengeToken?: string; method?: string };
  /** When set, no tokens were issued — caller must pick a tenant and re-login. */
  tenantsRequired?: boolean;
  /** Realm id echoed by some BFFs after login (informational). */
  realmId?: string;
  [k: string]: unknown;
}

export interface TokenResponse {
  /**
   * Access token, if rotated. Absent for "tokenless rotation" BFFs that
   * keep one opaque session bearer and only advance its expiry. The
   * SDK will keep using the previous bearer in that case.
   */
  accessToken?: string;
  expiresIn?: number;
  expiresAt?: string | number;
  /** BFF-SPEC v0.63.0; an adapter may surface it. Absent → `concurrent`. */
  orgSessionMode?: "concurrent" | "exclusive";
}

export interface IdentityProvider {
  id: string;
  provider: string;
  clientType: "web" | "ios" | "android" | "desktop" | "other" | (string & {});
  clientId?: string;
  allowedOrigins?: string[];
  enabled: boolean;
  /** Operator-chosen label for this provider, when one is configured. Render
   *  it in place of the raw provider name where present (ADR-047). */
  nickname?: string;
  /**
   * Provider-specific PUBLIC config served by RI for providers that need more
   * than a client_id to drive sign-in. For `firebase` this is the Firebase
   * web config (`apiKey`, `authDomain`, `projectId`, `appId`) — all public,
   * never secrets. Empty/absent for plain-OIDC providers.
   */
  config?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface ProvidersResponse {
  providers: IdentityProvider[];
  /**
   * ADR-111 (SPEC §4.1.4) — the realm's password promise, from discovery's
   * `password_policy`. ABSENT means "the server did not say": show no line,
   * never default to either copy.
   */
  passwordPolicy?: { requireVerifiedEmail: boolean };
  /**
   * The tenant the BFF resolved this discovery call to, when it resolved one.
   * Origin-bound and anonymous: a login page needs it to carry the tenant into
   * the subsequent `login`, and a realm-root origin legitimately has none
   * (ADR-047). ABSENT means "the server did not say", never "no tenant".
   */
  tenantId?: string | null;
  signupMode?: "closed" | "allowlist" | "open" | (string & {});
  allowedSignupDomains?: string[];
  /**
   * The NON-IdP login methods this realm can actually complete:
   * `"password"` (ADR-104) and `"otp"` (ADR-103).
   *
   * ⚠️ **They cannot ride in `providers`**, and this is not a stylistic choice.
   * That array is `identity_providers` rows, whose `type` is a closed enum of
   * IdPs and whose entries carry a `clientId`. A password is not an IdP and has
   * no client id, so a login screen driven off `providers` alone can never
   * offer one.
   *
   * **Advertised only when COMPLETABLE.** `password` appears only when the
   * deployment has a credential store wired, `otp` only when the realm's
   * `otp_login_enabled` is set. Offering a method the deployment cannot finish
   * is the "coming soon" failure — a user picks it and nothing happens.
   *
   * **ABSENT means "the server did not say"**, never "none": an older issuer
   * omits the field entirely, so a login page must not read absence as
   * "credential login is off" and hide a working method.
   */
  credentialMethods?: string[];
  /**
   * ADR-115 (SPEC §4.1.4a) — the phone channels the realm has configured AND
   * that are operational right now, in the fixed order `"whatsapp"`, `"sms"`.
   *
   * **ABSENT means "the server did not say"** (an older issuer); `[]` means
   * "this realm has no working phone channel". Do not read absence as `[]`.
   * Offer a phone option via `offersPhoneLogin`, and keep "send by SMS instead"
   * visible beside WhatsApp whenever `"sms"` is listed (WhatsApp can fail to
   * arrive after the issuer accepted it).
   */
  phoneChannels?: Array<"whatsapp" | "sms">;
}

export interface MeResponse {
  user: UserSummary;
  tenants: TenantRef[];
  currentTenantId?: string;
  expiresAt?: string | number;
}

export type AuthEvent =
  | { type: "ready"; user: UserSummary | null; tenants: TenantRef[]; currentTenantId: string | null }
  | { type: "login"; user: UserSummary; tenants: TenantRef[]; currentTenantId: string | null }
  | { type: "tenant_switched"; currentTenantId: string }
  | { type: "token_refreshed" }
  | { type: "logout"; reason: "user" | "expired" | "replaced" | "revoked" }
  | { type: "error"; reason: string };

export type AuthStatus = "loading" | "anonymous" | "authenticated" | "error";

export type AuthState = {
  status: AuthStatus;
  user: UserSummary | null;
  tenants: TenantRef[];
  currentTenantId: string | null;
  /** Populated transiently when login surfaces a tenants_required gate. */
  pendingTenants?: TenantRef[];
  /** Populated when restore failed for non-auth reasons (network/5xx). */
  errorReason?: string;
};

/* -------------------------------------------------- adapter layer */

export interface AdapterContext {
  status: number;
  headers: Headers;
  /** The access bearer the SDK is currently using; tokenless refreshes keep it. */
  currentAccessToken?: string;
}

export interface ResponseAdapters {
  login?: (raw: unknown, ctx: AdapterContext) => LoginResponse;
  me?: (raw: unknown, ctx: AdapterContext) => MeResponse;
  token?: (raw: unknown, ctx: AdapterContext) => TokenResponse;
  providers?: (raw: unknown, ctx: AdapterContext) => ProvidersResponse;
  /**
   * Passkey answers (SPEC §16.7), keyed by the `Endpoints` key of the call. Each defaults to the
   * identity: the canonical camelCase is `{ceremonyId, publicKey, expiresAt, challengeToken?}` for a
   * ceremony and a `Passkey` for an entry. `publicKey` and `credential` stay byte for byte.
   */
  passkeyLoginOptions?: (raw: unknown, ctx: AdapterContext) => PasskeyCeremony;
  mfaPasskeyOptions?: (raw: unknown, ctx: AdapterContext) => PasskeyCeremony;
  mfaEnrollPasskeyOptions?: (raw: unknown, ctx: AdapterContext) => PasskeyCeremony;
  passkeyRegisterOptions?: (raw: unknown, ctx: AdapterContext) => PasskeyCeremony;
  passkeyRegisterFinish?: (raw: unknown, ctx: AdapterContext) => Passkey;
  /** An array, or `{ passkeys }` as the BFF wraps its filtered list. */
  passkeyList?: (raw: unknown, ctx: AdapterContext) => Passkey[] | { passkeys: Passkey[] };
  passkeyItem?: (raw: unknown, ctx: AdapterContext) => Passkey;
}

/** One WebAuthn ceremony as the begin calls answer it (SPEC §16.2, canonical camelCase). */
export interface PasskeyCeremony {
  ceremonyId: string;
  /** Creation or request options, as the issuer's JSON (base64url fields undecoded). */
  publicKey: Record<string, unknown>;
  /** RFC 3339 date-time; lets a client restart a conditional ceremony before it lapses. */
  expiresAt?: string;
  /** Rides on the enrol begin only: the ENROLL-scoped challenge token. */
  challengeToken?: string;
}

/** A passkey entry (SPEC §16.7, §16.11). Timestamps are unix seconds. */
export interface Passkey {
  id: string;
  name: string;
  aaguid?: string | null;
  authenticatorName: string;
  createdAt: number;
  lastUsedAt?: number;
  backupEligible: boolean;
  backupState: boolean;
  transports: string[];
  state: "active" | "orphaned";
  rpId: string;
  /** Whether it can sign its person in on its own right now. Display only. */
  signIn?: boolean;
  /** `register` answer only (F4): present when this passkey became the first second factor. */
  recoveryCodes?: string[];
  /** `register` answer only: `false` = the person asked for the email and it was not sent. */
  recoveryCodesEmailed?: boolean;
}

export interface PasskeySupport {
  webauthn: boolean;
  platform: boolean;
  conditional: boolean;
  /** `undefined`, never `false`, when the browser does not say (SPEC §16.7). */
  relatedOrigins?: boolean;
}

/** `realm.mfa.enrollPasskey` answer: the canonical MFA-verify answer plus the F4 codes. */
export type MfaEnrollPasskeyResult = LoginResponse & {
  recoveryCodes?: string[];
  recoveryCodesEmailed?: boolean;
};

/**
 * Translate the SDK's canonical request bodies into whatever wire shape
 * the partner BFF expects. Symmetric to ResponseAdapters. Each adapter
 * returns the body the SDK should JSON.stringify and POST.
 *
 * Defaults (when no adapter is supplied) post the canonical SDK shape
 * unchanged: `{ method, providerToken, email, password, otpCode, tenantId }`
 * for login etc.
 */
export interface RequestAdapters {
  login?: (canonical: LoginRequest) => unknown;
  /** Body for POST /token. Canonical input is `{ tenantId }`. */
  token?: (canonical: { tenantId: string }) => unknown;
  /** Body for POST /switch-tenant. Canonical input is `{ tenantId }`. */
  switchTenant?: (canonical: { tenantId: string }) => unknown;
  /** Body for POST /mfa/challenge. */
  mfaChallenge?: (canonical: { method: string; destination?: string }) => unknown;
  /** Body for POST /mfa/verify. SDK passes the canonical
   *  `{ challengeId?, challengeToken?, code?, method?, ceremonyId?, credential? }`; a passkey answer
   *  carries `ceremonyId` + `credential` and no `code` (SPEC §16.7). */
  mfaVerify?: (canonical: {
    challengeId?: string;
    challengeToken?: string;
    code?: string;
    method?: string;
    ceremonyId?: string;
    credential?: unknown;
    emailRecoveryCodes?: boolean;
  }) => unknown;
  /** Passkey begin/finish bodies (SPEC §16.7), keyed by `Endpoints` key. Canonical in, wire out. */
  passkeyLoginOptions?: (canonical: { tenantId?: string }) => unknown;
  mfaPasskeyOptions?: (canonical: { challengeToken?: string }) => unknown;
  mfaEnrollPasskeyOptions?: (canonical: { tenantId?: string }) => unknown;
  passkeyRegisterFinish?: (canonical: {
    ceremonyId: string;
    credential: unknown;
    name?: string;
    emailRecoveryCodes?: boolean;
  }) => unknown;
  /** Body for POST /mfa/recovery. SDK passes the canonical `{ challengeToken?, code }`. */
  mfaRecovery?: (canonical: { challengeToken?: string; code: string }) => unknown;
}

/* -------------------------------------------------- gate layer */

export type GateCode =
  | "mfa_required"
  | "mfa_registration_required"
  | "session_limit_reached"
  | "tenants_required";

export interface GateRule {
  /** HTTP status to match. Use 200 for success-body gates. */
  status: number;
  /** Match a body-level `code` field (string or list). Optional. */
  code?: string | string[];
  /** Where in the body the `code` lives. Default: top-level "code", then "error.code". */
  codePath?: string[];
  /** Gate this rule fires. */
  gate: GateCode;
  /** Pluck the gate's payload (e.g. challengeToken, revocationToken). */
  extract?: (body: unknown) => Record<string, unknown>;
}

/* -------------------------------------------------- transport extras */

export interface CSRFConfig {
  headerName: string;
  /** Read the token from a cookie of this name (browser only). */
  cookieName?: string;
  /** Or compute the token on demand. Async-friendly. */
  tokenProvider?: () => string | Promise<string>;
}

export interface RefreshConfig {
  /** Send `Authorization: Bearer <current access>` on /token. Default false. */
  sendBearer?: boolean;
  /**
   * BFF rotates server-side and /token returns no accessToken (only an
   * advanced expiry). The SDK keeps using the existing bearer. Default false.
   */
  tokenless?: boolean;
}

export interface RealmConfig {
  /** Base URL of the partner BFF. Required. */
  baseUrl: string;
  /** Per-route overrides. Defaults follow BFF-SPEC.md. Set switchTenant: null to fall back to login. */
  endpoints?: Partial<Endpoints>;
  /** Override the underlying fetch. Useful for tests + Node SSR. */
  fetch?: typeof fetch;
  /** Skew (ms) before expiry at which proactive refresh fires. Default 60_000. */
  refreshSkewMs?: number;
  /** Auto-restore session by calling /me on construction. Default true. */
  autoRestore?: boolean;
  /** Multi-tab broadcast channel name. Default "realmid:{baseUrl}". */
  channelName?: string;
  /** Wire-shape adapters for response bodies. */
  adapters?: ResponseAdapters;
  /** Wire-shape adapters for request bodies. */
  requestAdapters?: RequestAdapters;
  /** Status/code-based gates (MFA, session-limit, …). Defaults are empty — all gates are partner-supplied. */
  gates?: GateRule[];
  /**
   * Answer an operation step-up `412` on `realm.fetch` itself (SPEC §16.7): collect the answer, verify,
   * adopt the new session and replay once. Omit it and the 412 reaches the caller (or the host's own
   * `withStepUpRetry`).
   */
  stepUpPrompt?: StepUpPrompt;
  /** CSRF header injection on unsafe methods. */
  csrf?: CSRFConfig;
  /** Refresh transport tweaks. */
  refresh?: RefreshConfig;
  /** Query-param name for tenant scope on /providers. Default "tenant_id". */
  tenantQueryParam?: string;
  /** Query-param name for client type on /providers. Default "client_type". */
  clientTypeQueryParam?: string;
  /**
   * Pluggable session persistence. The SDK writes on every successful
   * adopt/login/applyMe/switchTenant, clears on logout / session-lost,
   * and reads on construction to paint state synchronously before /me
   * resolves. Default `memoryStorage()` (no cross-reload persistence —
   * cookie-based BFFs survive reload via the cookie already).
   */
  storage?: StorageAdapter;
}

export interface Endpoints {
  providers: string;
  login: string;
  token: string;
  /** Null → SDK falls back to login({tenantId}). */
  switchTenant: string | null;
  mfaChallenge: string;
  mfaVerify: string;
  /** Recovery-code redeem (SPEC §4.3b). Opt-in on the backend: a 404 surfaces as a `RealmError`. */
  mfaRecovery: string;
  logout: string;
  me: string;
  /** Device approval (SPEC §15.8; BFF-SPEC § Device approval). */
  deviceInspect: string;
  deviceApprove: string;
  deviceDeny: string;
  deviceSignOut: string;
  /** Passkeys (SPEC §16.7): ONE KEY PER CALL, so a preset can point each at a different path. */
  passkeyLoginOptions: string;
  mfaPasskeyOptions: string;
  mfaEnrollPasskeyOptions: string;
  passkeyRegisterOptions: string;
  passkeyRegisterFinish: string;
  /** `GET` list. */
  passkeyList: string;
  /** `PATCH` / `DELETE` `{base}/{id}`. */
  passkeyItem: string;
}

export const DEFAULT_ENDPOINTS: Endpoints = {
  providers: "/providers",
  login: "/login",
  token: "/token",
  switchTenant: "/switch-tenant",
  mfaChallenge: "/mfa/challenge",
  mfaVerify: "/mfa/verify",
  mfaRecovery: "/mfa/recovery",
  logout: "/logout",
  me: "/me",
  deviceInspect: "/device/inspect",
  deviceApprove: "/device/approve",
  deviceDeny: "/device/deny",
  deviceSignOut: "/device/signout",
  passkeyLoginOptions: "/passkey/login/options",
  mfaPasskeyOptions: "/mfa/passkey/options",
  mfaEnrollPasskeyOptions: "/mfa/enroll/passkey/options",
  passkeyRegisterOptions: "/passkeys/register/options",
  passkeyRegisterFinish: "/passkeys/register/finish",
  passkeyList: "/passkeys",
  passkeyItem: "/passkeys",
};
