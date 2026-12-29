/**
 * @realm-id/web-bff-realmid — preset wiring @realm-id/web to the realmid.dev
 * reference BFF (Realm-ID/api, formerly Realm-ID/bff-api).
 *
 * The reference BFF deviates from BFF-SPEC.md in 6 places:
 *
 *   1. Wire shape is snake_case (`session_token`, `expires_at`, …).
 *   2. /login carries a `status: "ok" | "tenants_required"` discriminator.
 *   3. /token is "tokenless rotation": returns only `{ expires_at }` and
 *      keeps the same opaque session bearer (rotated server-side in Redis).
 *   4. /me ships a flat `{user_id, realm_id, tenant_id, role, email,
 *      display_name, expires_at}` shape rather than nested user/tenants.
 *   5. MFA gate is HTTP 412 with `code: mfa_required | mfa_registration_required`
 *      and an `mfa_challenge_token`.
 *   6. Session-limit gate is HTTP 412 with `code: session_limit_reached`
 *      and a `revocation_token` (one-shot bearer for /sessions).
 *
 * Usage:
 *
 *   import { createRealm } from "@realm-id/web";
 *   import { realmidBffPreset } from "@realm-id/web-bff-realmid";
 *
 *   const realm = createRealm({
 *     baseUrl: "https://api.realmid.dev",
 *     ...realmidBffPreset(),
 *   });
 */

import type {
  AdapterContext,
  Endpoints,
  GateRule,
  LoginRequest,
  LoginResponse,
  MeResponse,
  Passkey,
  PasskeyCeremony,
  ProvidersResponse,
  RealmConfig,
  RequestAdapters,
  ResponseAdapters,
  TenantRef,
  TokenResponse,
  UserSummary,
} from "@realm-id/web";

interface RealmidLoginUser {
  id?: string;
  email?: string;
  display_name?: string;
}

interface RealmidLoginTenant {
  id?: string;
  role?: string;
  display_name?: string;
  mfa_required?: boolean;
  // SPEC §18.4: sent only for an organization this session cannot open.
  directory_sign_in_required?: boolean;
  directory?: { provider?: string; domain: string };
}

interface RealmidNotOpened {
  tenant_id?: string;
  display_name?: string;
  code?: string;
  provider?: string;
  domain?: string;
}

interface RealmidLoginBody {
  not_opened?: RealmidNotOpened[];
  status?: "ok" | "tenants_required";
  session_token?: string;
  expires_at?: number | string;
  realm_id?: string;
  user?: RealmidLoginUser;
  tenants?: RealmidLoginTenant[];
  // Passkey additions (SPEC §16.8): present only when the issuer sent them.
  recovery_codes?: string[];
  recovery_codes_emailed?: boolean | null;
  passkey_reenrol_suggested?: boolean;
}

interface RealmidMeMembership {
  tenant_id?: string;
  platform_id?: string;
  display_name?: string;
  role?: string;
  directory_sign_in_required?: boolean;
  directory?: { provider?: string; domain: string };
}

interface RealmidMeBody {
  user_id?: string;
  realm_id?: string;
  // tenant_id/role name the session's *current* pinned tenant (injected
  // by the BFF from the session record); memberships[] is the full
  // switchable set (issuer GET /me, resolved by contact join).
  tenant_id?: string;
  role?: string;
  email?: string;
  display_name?: string;
  memberships?: RealmidMeMembership[];
  expires_at?: number | string;
}

interface RealmidTokenBody {
  expires_at?: number | string;
}

interface RealmidProviderBody {
  id?: string;
  // Public discovery returns `type`; the admin shape uses `provider`.
  type?: string;
  provider?: string;
  client_type?: string;
  client_id?: string;
  allowed_origins?: string[];
  enabled?: boolean;
  nickname?: string;
  config?: Record<string, string>;
}

interface RealmidProvidersBody {
  providers?: RealmidProviderBody[];
  identity_providers?: RealmidProviderBody[];
  signup_mode?: string;
  allowed_signup_domains?: string[];
  tenant_id?: string | null;
  /** ADR-103/104 — the non-IdP login methods, absent on an older issuer. */
  credential_methods?: string[];
  /** ADR-111 — the realm's password promise; absent on an older issuer. */
  password_policy?: { require_verified_email?: unknown };
  /** ADR-115 — operational phone channels; absent on an older issuer, `[]` when none work. */
  phone_channels?: unknown;
}

/**
 * ADR-115: keep the known channel names, in the order sent. Returns `undefined`
 * when the server did not send a list at all, so absence is never mapped to `[]`.
 */
function mapPhoneChannels(v: unknown): Array<"whatsapp" | "sms"> | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: Array<"whatsapp" | "sms"> = [];
  for (const c of v) if (c === "whatsapp" || c === "sms") out.push(c);
  return out;
}

/** The mark under the SDK's names; nothing for an organization that is not refused. */
function directoryMark(t: RealmidLoginTenant | RealmidMeMembership): Partial<TenantRef> {
  return t.directory_sign_in_required === true ? { directorySignInRequired: true, directory: t.directory } : {};
}

function mapTenant(t: RealmidLoginTenant): TenantRef {
  return {
    id: t.id ?? "",
    role: t.role ?? "",
    displayName: t.display_name,
    mfaRequired: t.mfa_required,
    ...directoryMark(t),
  };
}

function mapNotOpened(list: RealmidNotOpened[] | undefined): Pick<LoginResponse, "notOpened"> {
  if (!Array.isArray(list)) return {};
  return {
    notOpened: list.map((n) => ({
      tenantId: n.tenant_id ?? "",
      ...(n.display_name !== undefined ? { displayName: n.display_name } : {}),
      code: n.code ?? "",
      ...(n.provider !== undefined ? { provider: n.provider } : {}),
      ...(n.domain !== undefined ? { domain: n.domain } : {}),
    })),
  };
}

function mapUser(u: RealmidLoginUser): UserSummary {
  return {
    id: u.id ?? "",
    email: u.email,
    displayName: u.display_name,
  };
}

const adaptLogin: NonNullable<ResponseAdapters["login"]> = (raw, _ctx: AdapterContext): LoginResponse => {
  const body = (raw ?? {}) as RealmidLoginBody;

  if (body.status === "tenants_required") {
    return {
      tenantsRequired: true,
      tenants: (body.tenants ?? []).map(mapTenant),
      realmId: body.realm_id,
      ...mapNotOpened(body.not_opened),
    };
  }

  const user = body.user ? mapUser(body.user) : undefined;
  const tenants = (body.tenants ?? []).map(mapTenant);
  const out: LoginResponse & { recoveryCodes?: string[]; recoveryCodesEmailed?: boolean } = {
    accessToken: body.session_token,
    expiresAt: body.expires_at,
    user,
    tenants,
    // Never a refused organization (SPEC §18.4); none when every one is refused.
    defaultTenantId: tenants.find((t) => !t.directorySignInRequired)?.id,
    realmId: body.realm_id,
    ...mapNotOpened(body.not_opened),
  };
  // Optional passkey fields, passed through only when sent. `false` is a real
  // value for the nullable `recovery_codes_emailed`; null/absent stay absent.
  if (Array.isArray(body.recovery_codes)) out.recoveryCodes = body.recovery_codes;
  if (typeof body.recovery_codes_emailed === "boolean") out.recoveryCodesEmailed = body.recovery_codes_emailed;
  if (typeof body.passkey_reenrol_suggested === "boolean") out.passkeyReenrolSuggested = body.passkey_reenrol_suggested;
  return out;
};

const adaptMe: NonNullable<ResponseAdapters["me"]> = (raw, _ctx): MeResponse => {
  const body = (raw ?? {}) as RealmidMeBody;
  const currentTenantId = body.tenant_id;
  // Full switchable set from memberships[]; fall back to the single
  // current tenant for older BFFs that don't surface memberships.
  const fromMemberships = (body.memberships ?? []).map(
    (m): TenantRef => ({
      id: m.tenant_id ?? "",
      role: m.role ?? "",
      displayName: m.display_name,
      ...directoryMark(m),
    }),
  );
  const tenants: TenantRef[] =
    fromMemberships.length > 0
      ? fromMemberships
      : currentTenantId
        ? [{ id: currentTenantId, role: body.role ?? "", displayName: undefined }]
        : [];
  return {
    user: {
      id: body.user_id ?? "",
      email: body.email,
      displayName: body.display_name,
    },
    tenants,
    currentTenantId,
    expiresAt: body.expires_at,
  };
};

const adaptToken: NonNullable<ResponseAdapters["token"]> = (raw, _ctx): TokenResponse => {
  const body = (raw ?? {}) as RealmidTokenBody;
  // Tokenless rotation: bearer is unchanged; only expiry advances.
  return { expiresAt: body.expires_at };
};

const adaptProviders: NonNullable<ResponseAdapters["providers"]> = (raw, _ctx): ProvidersResponse => {
  const body = (raw ?? {}) as RealmidProvidersBody;
  const list = body.providers ?? body.identity_providers ?? [];
  return {
    providers: list.map((p) => ({
      id: p.id ?? "",
      // Public discovery uses `type`; fall back to the admin `provider`.
      provider: p.type ?? p.provider ?? "",
      clientType: (p.client_type ?? "web") as ProvidersResponse["providers"][number]["clientType"],
      clientId: p.client_id,
      allowedOrigins: p.allowed_origins,
      enabled: p.enabled ?? true,
      nickname: p.nickname,
      config: p.config,
    })),
    signupMode: body.signup_mode as ProvidersResponse["signupMode"],
    // ADR-103/104 — the non-IdP methods. Passed through only when the server
    // sent it: an older issuer omits the field, and mapping absence to `[]`
    // would tell a login page "credential login is off" when the truth is "the
    // server did not say".
    ...(Array.isArray(body.credential_methods)
      ? { credentialMethods: body.credential_methods as string[] }
      : {}),
    // ADR-111 — only when the server stated a boolean; absent = "did not say".
    ...(typeof body.password_policy?.require_verified_email === "boolean"
      ? { passwordPolicy: { requireVerifiedEmail: body.password_policy.require_verified_email } }
      : {}),
    // ADR-115 — a list (possibly empty) only when the server sent one; absence
    // stays absent so a login page can tell "none work" from "did not say".
    ...(mapPhoneChannels(body.phone_channels) !== undefined
      ? { phoneChannels: mapPhoneChannels(body.phone_channels) }
      : {}),
    allowedSignupDomains: body.allowed_signup_domains,
    // Origin-bound discovery states the tenant it resolved to, or nothing at a
    // realm-root origin. Dropping it forced every console to re-fetch the same
    // route by hand just to read this one field.
    tenantId: body.tenant_id,
  };
};

/** Snake-case ceremony answer -> canonical; `publicKey` is passed byte for byte. */
const adaptCeremony = (raw: unknown, _ctx: AdapterContext): PasskeyCeremony => {
  const b = (raw ?? {}) as Record<string, unknown>;
  return {
    ceremonyId: b.ceremony_id as string,
    publicKey: b.public_key as Record<string, unknown>,
    ...(typeof b.expires_at === "string" ? { expiresAt: b.expires_at } : {}),
    ...(typeof b.mfa_challenge_token === "string" ? { challengeToken: b.mfa_challenge_token } : {}),
  };
};

/** One issuer passkey entry (snake_case) -> canonical `Passkey`. */
function mapPasskey(raw: unknown): Passkey {
  const b = (raw ?? {}) as Record<string, unknown>;
  const out: Passkey = {
    id: b.id as string,
    name: b.name as string,
    authenticatorName: b.authenticator_name as string,
    createdAt: b.created_at as number,
    backupEligible: b.backup_eligible as boolean,
    backupState: b.backup_state as boolean,
    transports: (b.transports as string[] | undefined) ?? [],
    state: b.state as Passkey["state"],
    rpId: b.rp_id as string,
  };
  if (b.aaguid !== undefined) out.aaguid = b.aaguid as string | null;
  if (typeof b.last_used_at === "number") out.lastUsedAt = b.last_used_at;
  if (typeof b.sign_in === "boolean") out.signIn = b.sign_in;
  if (Array.isArray(b.recovery_codes)) out.recoveryCodes = b.recovery_codes as string[];
  // Nullable: `false` is real ("not sent"), null/absent stay absent.
  if (typeof b.recovery_codes_emailed === "boolean") out.recoveryCodesEmailed = b.recovery_codes_emailed;
  return out;
}

const adaptPasskeyItem = (raw: unknown, _ctx: AdapterContext): Passkey => mapPasskey(raw);

const adaptPasskeyList = (raw: unknown, _ctx: AdapterContext): { passkeys: Passkey[] } => {
  const b = (raw ?? {}) as { authenticators?: unknown };
  const list = Array.isArray(raw) ? raw : Array.isArray(b.authenticators) ? b.authenticators : [];
  return {
    passkeys: (list as Array<Record<string, unknown>>).filter((a) => a?.type === "passkey").map(mapPasskey),
  };
};

export const realmidBffAdapters: ResponseAdapters = {
  passkeyLoginOptions: adaptCeremony,
  mfaPasskeyOptions: adaptCeremony,
  mfaEnrollPasskeyOptions: adaptCeremony,
  passkeyRegisterOptions: adaptCeremony,
  passkeyRegisterFinish: adaptPasskeyItem,
  passkeyList: adaptPasskeyList,
  passkeyItem: adaptPasskeyItem,
  login: adaptLogin,
  me: adaptMe,
  token: adaptToken,
  providers: adaptProviders,
};

/**
 * Request-shape adapters. The reference BFF expects:
 *
 *   POST /login          { method, token, tenant_id?, tenant_code?, realm_id? }
 *   POST /token          (no body — bearer-only)
 *   POST /auth/mfa/verify { mfa_challenge_token, code, method? }
 *
 * The SDK speaks `{ method, providerToken, tenantId, ... }` (camelCase),
 * `{ tenantId }` for /token, and `{ challengeId/Token, code, method }`
 * for /mfa/verify. These adapters translate.
 */
export const realmidBffRequestAdapters: RequestAdapters = {
  login: (canonical: LoginRequest) => {
    const body: Record<string, unknown> = {};
    // The web SDK speaks the BFF's OWN /login contract: { method, token,
    // tenant_id } (see api/internal/handlers/handlers.go — it requires
    // `method` + `token`). This `method` is NOT the ADR-051-deprecated issuer
    // field: the BFF is a typed translation layer, and the deprecated `method`
    // → grant_type migration lives on the BFF→issuer hop (the Go SDK), not
    // here. Sending grant_type to the BFF fails its `method and token are
    // required` check (regression 2026-07-05). Keep sending `method`.
    if (canonical.method && canonical.method !== "tenant-pin") body.method = canonical.method;
    if (canonical.providerToken) body.token = canonical.providerToken;
    if (canonical.tenantId) body.tenant_id = canonical.tenantId;
    const realmId = (canonical as unknown as { realmId?: unknown }).realmId;
    if (typeof realmId === "string") {
      body.realm_id = realmId;
    }
    if (canonical.email) body.email = canonical.email;
    if (canonical.password) body.password = canonical.password;
    if (canonical.otpCode) body.otp_code = canonical.otpCode;
    // ADR-103/104 credential grants. Verbatim — see LoginRequest.identifier on
    // why no layer here may reshape the handle.
    if (canonical.identifier) body.identifier = canonical.identifier;
    if (canonical.presented) body.presented = canonical.presented;
    // ADR-111 §4.1.8 — change-at-sign-in. This body is built field by field, so
    // an unlisted key is silently dropped and the must-change step would loop.
    if (canonical.newPassword) body.new_password = canonical.newPassword;
    // Sign-in by organization code. Same reason as above: unlisted is dropped.
    const tenantCode = (canonical as unknown as { tenantCode?: unknown }).tenantCode;
    if (typeof tenantCode === "string" && tenantCode) body.tenant_code = tenantCode;
    // SPEC §16.8 passkey sign-in: the BFF field is `method`, never grant_type.
    const pk = canonical as unknown as { ceremonyId?: unknown; credential?: unknown };
    if (pk.ceremonyId) body.ceremony_id = pk.ceremonyId;
    if (pk.credential !== undefined) body.credential = pk.credential;
    return body;
  },
  // /token is bearer-only on the reference BFF; send no body.
  token: () => undefined,
  // /switch-tenant: the SDK speaks { tenantId }, the BFF expects
  // { tenant_id }. The BFF re-pins the session server-side via the
  // user-scoped refresh and returns { expires_at } (session_token
  // unchanged), so the response flows through adaptToken.
  switchTenant: ({ tenantId }) => ({ tenant_id: tenantId }),
  mfaVerify: (canonical) => {
    // Built field by field: an unlisted key is silently dropped. A passkey
    // answer carries no `code`, so an empty one is dropped, not sent.
    const body: Record<string, unknown> = {};
    if (canonical.code) body.code = canonical.code;
    if (canonical.challengeToken) body.mfa_challenge_token = canonical.challengeToken;
    if (canonical.method) body.method = canonical.method;
    if (canonical.ceremonyId) body.ceremony_id = canonical.ceremonyId;
    if (canonical.credential !== undefined) body.credential = canonical.credential;
    if (canonical.emailRecoveryCodes !== undefined) body.email_recovery_codes = canonical.emailRecoveryCodes;
    return body;
  },
  passkeyLoginOptions: (canonical) => (canonical?.tenantId ? { tenant_id: canonical.tenantId } : {}),
  mfaPasskeyOptions: (canonical) => (canonical?.challengeToken ? { mfa_challenge_token: canonical.challengeToken } : {}),
  // The pending-MFA session_token rides as the bearer; the body carries the REQUIRED tenant_id (owner
  // ruling Q-W3c-1: the server never guesses the membership). core refuses locally without one.
  mfaEnrollPasskeyOptions: (canonical) => ({ tenant_id: canonical?.tenantId }),
  passkeyRegisterFinish: (canonical) => {
    const body: Record<string, unknown> = { ceremony_id: canonical.ceremonyId, credential: canonical.credential };
    if (canonical.name !== undefined) body.name = canonical.name;
    if (canonical.emailRecoveryCodes !== undefined) body.email_recovery_codes = canonical.emailRecoveryCodes;
    return body;
  },
  mfaRecovery: (canonical) => {
    const body: Record<string, unknown> = { code: canonical.code };
    if (canonical.challengeToken) body.mfa_challenge_token = canonical.challengeToken;
    return body;
  },
};

/** Default gates the reference BFF emits. Partners can extend or override per-realm. */
export const realmidBffGates: GateRule[] = [
  {
    status: 412,
    code: "mfa_required",
    gate: "mfa_required",
    extract: (body) => extractMfa(body),
  },
  {
    status: 412,
    code: "mfa_registration_required",
    gate: "mfa_registration_required",
    extract: (body) => extractMfa(body),
  },
  {
    status: 412,
    code: "session_limit_reached",
    gate: "session_limit_reached",
    extract: (body) => {
      const b = (body ?? {}) as Record<string, unknown>;
      const inner = (b.error ?? b) as Record<string, unknown>;
      return {
        revocationToken: inner.revocation_token,
        sessions: inner.sessions,
      };
    },
  },
];

function extractMfa(body: unknown): Record<string, unknown> {
  const b = (body ?? {}) as Record<string, unknown>;
  const inner = (b.error ?? b) as Record<string, unknown>;
  return {
    challengeToken: inner.mfa_challenge_token,
    tenantId: inner.tenant_id,
    method: inner.method ?? "totp",
    // The sign-in 412 lists every method the caller may use (e.g. ["totp",
    // "passkey"]) so the console can offer the passkey; core reads `methods`.
    // Only an all-string array is relayed, anything else is dropped.
    ...(Array.isArray(inner.methods) && inner.methods.every((m) => typeof m === "string")
      ? { methods: inner.methods as string[] }
      : {}),
    // mfa_registration_required carries the pending-MFA session token
    // (ADR-061): the BFF persisted a session sealing the refresh, and the
    // SPA bears this token on POST /auth/mfa/enroll to self-enroll.
    sessionToken: inner.session_token,
  };
}

/**
 * Endpoints for the reference BFF. `switchTenant` re-pins the session
 * server-side using the user-scoped refresh token (no re-login, no
 * provider id_token needed); the SDK uses the mint path in
 * Realm.switchTenant.
 */
export const realmidBffEndpoints: Partial<Endpoints> = {
  providers: "/identity-providers",
  login: "/login",
  token: "/token",
  switchTenant: "/switch-tenant",
  mfaVerify: "/auth/mfa/verify",
  mfaRecovery: "/api/auth/mfa/recovery",
  logout: "/logout",
  me: "/me",
  // SPEC §16.8: three typed pre-session routes, the rest ride the /api passthrough
  // (the issuer's own paths under /api).
  passkeyLoginOptions: "/auth/passkey/login/options",
  mfaPasskeyOptions: "/auth/mfa/passkey/options",
  mfaEnrollPasskeyOptions: "/auth/mfa/enroll/passkey/options",
  passkeyRegisterOptions: "/api/auth/passkeys/register/begin",
  passkeyRegisterFinish: "/api/auth/passkeys/register/finish",
  passkeyList: "/api/auth/mfa/authenticators",
  passkeyItem: "/api/auth/passkeys",
};

export interface RealmidBffPresetOptions {
  /** Override individual endpoints if your BFF mounts under a different prefix. */
  endpoints?: Partial<Endpoints>;
}

/**
 * Returns a partial RealmConfig you can spread into createRealm. Bundles
 * adapters, gates, endpoints, and the refresh flags the reference BFF needs.
 */
export function realmidBffPreset(opts: RealmidBffPresetOptions = {}): Partial<RealmConfig> {
  return {
    adapters: realmidBffAdapters,
    requestAdapters: realmidBffRequestAdapters,
    gates: realmidBffGates,
    endpoints: { ...realmidBffEndpoints, ...(opts.endpoints ?? {}) },
    refresh: { tokenless: true, sendBearer: true },
    clientTypeQueryParam: "platform",
  };
}
