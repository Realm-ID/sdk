import type { AuditEvent, User } from "@realm-id/sdk/internal";
import type { PhoneOtpConfig, EmailOtpConfig } from "@realm-id/sdk";

/**
 * Shared wire types for the admin SDK. Shapes mirror `ui/web/src/api.ts`
 * and the BFF's response envelopes — see `api/README.md` (formerly `bff-api/`) for the
 * canonical contract.
 */

export type SignupMode = "closed" | "allowlist" | "open";

export interface UserSummary {
  id: string;
  email?: string;
  phone?: string;
  display_name: string;
  role: string;
  status: string;
}

export interface TenantSummary {
  id: string;
  realm_id: string;
  display_name: string;
  custom_domain?: string;
  status: string;
  config: { mfa_policy?: string; signup_mode?: SignupMode };
  owner?: UserSummary | null;
  /**
   * Per-org dashboard columns (issuer v0.52.0), folded onto
   * `GET /platforms/{pid}/tenants` from ONE realm-scoped aggregate.
   *
   * Both are OPTIONAL ON THE WIRE ON PURPOSE: the issuer computes them
   * best-effort and omits them if the aggregate query fails, so `undefined`
   * means "not computed" and is distinct from a real `0` / "never active".
   * Render a `—`, not a zero, when absent.
   */
  users_count?: number;
  /** Unix seconds of the org's most recent activity; absent = never / not computed. */
  last_activity_at?: number;
}

export interface InvitationSummary {
  id: string;
  identifier: string;
  role: string;
  status: string;
  expires_at: number;
}

export interface DomainClaimResponse {
  domain: string;
  dns_record_name: string;
  dns_record_value: string;
  status: string;
}

/** A pending domain claim as listed by GET /domains/pending — the claim
 *  response shape plus when it was created and when the token expires. */
export interface PendingDomain extends DomainClaimResponse {
  created_at: number;
  expires_at: number;
}

/**
 * A realm SPA origin as listed by GET /platforms/{id}/origins (ADR-049).
 * Rows map a bare host to the realm; a `verification_id` links the
 * `domain_verifications` row that proved control (shared from a verified
 * parent apex under the trusted-by-parent shortcut, ADR-049 §3).
 */
export interface Origin {
  id: string;
  domain: string;
  entity_type: string;
  entity_id: string;
  verification_id?: string;
  created_at: number;
}

/**
 * Result of binding a verified domain as a realm origin
 * (POST /platforms/{id}/origins). `trusted_by_parent` + `parent_domain`
 * are set when the origin inherited a verified parent apex's DV row
 * instead of needing its own claim/verify (ADR-049 §3).
 */
export interface OriginBindResult {
  id: string;
  domain: string;
  entity_type: string;
  entity_id: string;
  verification_id: string;
  trusted_by_parent?: boolean;
  parent_domain?: string;
}

export interface PlatformCreatedResponse {
  platform_id: string;
  admin_tenant_id: string;
  domain: string;
}

export interface Platform {
  id: string;
  domain: string;
  admin_tenant_id: string;
  display_name: string;
  /**
   * ADR-075 platform-level MFA tri-state ("disabled"/"enabled"/"enforced").
   * Surfaced on GET /platforms/mine so the Settings MFA tab can prime the
   * control (the config PATCH has no GET counterpart). Omitted = "disabled".
   */
  mfa_policy?: "disabled" | "enabled" | "enforced";
}

export interface CreateApiKeyResponse {
  id: string;
  value: string;
  scope: string;
  label?: string;
}

// ---- API keys (issuer `/platforms/{id}/api-keys`, SPEC §6.5) ----

/** Body for `apiKeys.create`. `scope` is the key's bound role. */
export interface ApiKeyCreateInput {
  scope: string;
  label?: string;
  /**
   * Requested lifetime (ADR-085 §3). Omitting this AND `non_expiring`
   * applies the issuer's built-in 90-day default. Floor is 300s; below
   * it the create is rejected rather than clamped.
   */
  ttl_seconds?: number;
  /**
   * Request a permanent key. A realm holds at most one non-expiring key
   * and at most 2 active platform keys (ADR-085 §2), so create can fail
   * with `non_expiring_not_allowed` (400) or `too_many_api_keys` (409).
   */
  non_expiring?: boolean;
}

/**
 * Response from `apiKeys.create`. Carries the one-time `value` (raw
 * secret) — shown only on creation, never returned by `list`.
 */
export interface ApiKeyCreated {
  id: string;
  /** Scheduled cutoff, or `null` for a non-expiring key (ADR-085 §3). */
  expires_at?: number | null;
  value: string;
  scope: string;
  label?: string;
}

/**
 * A row from `apiKeys.list`. Mirrors the issuer's `APIKeyListItem`
 * exactly. The bound role surfaces as `role` (not the `scope` it was
 * created with). Timestamps are unix seconds; `last_used_at` /
 * `revoked_at` / `expires_at` are nullable.
 */
export interface ApiKeyListItem {
  id: string;
  prefix: string;
  /**
   * The label supplied at create. Present since issuer v0.61.0 —
   * previously the list omitted it, which is the gap ADR-085 §7 names:
   * the plaintext is never echoed and `prefix` is derived from the
   * stored hash, so an `rk_live_…` found in a log or a deployment
   * config cannot be traced to its row by value. The label is the only
   * handle, so render it. Empty string when none was supplied.
   */
  label: string;
  role: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
  /**
   * Scheduled cutoff, or `null` for a non-expiring key (ADR-085 §3).
   * Null is a VALUE, not an absence — an admin UI must be able to show
   * "never expires" as distinct from "unknown".
   */
  expires_at: number | null;
}

/**
 * The SPEC §7 envelope for `/platforms/{id}/api-keys`.
 *
 * `has_more` is the truncation signal and is NOT derivable from `items` — a
 * page that fills exactly to the limit may or may not be the last. It is
 * optional here only because the field is newer than the envelope; `readPage`
 * derives it from `next_cursor` when a server omits it.
 */
export interface ApiKeyListPage {
  items: ApiKeyListItem[];
  next_cursor?: string | null;
  has_more?: boolean;
  total?: number;
}

/**
 * A live session row.
 *
 * OWNED BY `@realm-id/web` as `RevocableSession` — the pre-session
 * revocation-token list and this authenticated list return the same rows, and
 * two declarations of one wire shape is the drift this package is removing.
 * Re-exported under the historical name so existing imports keep working.
 */
export type { RevocableSession as ActiveSession } from "@realm-id/web";

/**
 * Result of a member-scoped or realm-wide session revocation
 * (`SessionsClient.revokeUser` / `revokeRealmSessions`, ADR-080) — how many
 * sessions the revocation touched.
 */
export interface SessionRevokeResult {
  status: string;
  revoked: number;
}

/**
 * Response from `AdminUsersClient.delinkContact` (ADR-080 Part 2): the contact
 * whose provider binding was severed and how many active
 * `contact_verifications` rows were revoked. Defined locally (not pulled from
 * the bundled `@realm-id/sdk`) so the shape is correct regardless of the
 * vendored SDK's build state.
 */
export interface DelinkContactResult {
  status: string;
  contact_id: string;
  revoked_bindings: number;
  /** SPEC §16.1: the reason the caller sent, echoed. */
  reason: string;
  /** Passkeys removed with the disowned login (0 when none). */
  passkeysRevoked: number;
  /** Sessions ended with them (0 when none). */
  sessionsRevoked: number;
  /** The provider login this delink disowned; `null` when it was a no-op. */
  disowned: DisownedLogin | null;
}

/** A provider login disowned by a delink or a reasoned address edit (SPEC §16.1). */
export interface DisownedLogin {
  method: string;
  providerUid: string;
}

/** The only `reason` the issuer accepts today (SPEC §16.1). */
export type DelinkReason = "not_this_person";

/** REQUIRED body of `delinkContact`; no defaults, and `method` is not checked against the bindings. */
export interface DelinkContactInput {
  reason: DelinkReason;
  method: string;
}

/**
 * Result of `AdminUsersClient.updateContact` (SPEC §16.1, owner ruling 2026-11-30, BREAKING: it
 * used to return the bare `User`). `disowned` is an ARRAY, `[]` (never null) when no reason was sent.
 */
export interface UpdateContactResult {
  user: User;
  passkeysRevoked: number;
  sessionsRevoked: number;
  disowned: DisownedLogin[];
}

/** Result of `tenants.users.revokePasskeys` (SPEC §16.10). */
export interface PasskeyRevokeResult {
  revoked: number;
  sessionsRevoked: number;
}

/**
 * Response from `AdminUsersClient.handBack` (ADR-080 Part 3): the reactivated
 * account and the email identity moved onto it.
 */
export interface HandBackResult {
  status: string;
  user_id: string;
  email: string;
}

/**
 * Response from a drift-review reject (`AdminDriftReviewsClient.reject` /
 * `rejectHard`, ADR-080 Part 3). `mode` is `"soft"` (dismiss the asserted
 * change, keep the account + binding, notify) or `"hard"` (park the account by
 * severing its provider binding). `parked`/`revoked_bindings` are populated
 * only on a hard reject. Supersedes the pre-ADR-080 `{new_user_id,
 * original_value}` shape.
 */
export interface DriftRejectResult {
  id: string;
  status: string;
  mode: "soft" | "hard";
  parked?: boolean;
  revoked_bindings?: number;
  /** ADR-126 J: passkeys removed by a hard reject (0 on a soft one). */
  passkeysRevoked: number;
  /** ADR-126 J: sessions ended by it. */
  sessionsRevoked: number;
}

/**
 * One enrolled MFA factor from `MfaClient.listAuthenticators` (ADR-080).
 * Today only TOTP is supported. `created_at`/`confirmed_at` are unix seconds
 * (`confirmed_at` is 0 until confirmed).
 */
export interface Authenticator {
  type: string;
  /** TOTP entries only; a passkey entry has NO `confirmed` flag (SPEC §16.11). */
  confirmed?: boolean;
  /** Unix seconds, TOTP and passkey alike. */
  created_at: number;
  confirmed_at?: number;
  // Passkey entries (`type: "passkey"`, swagger `Passkey`, SPEC §16.11).
  id?: string;
  name?: string;
  aaguid?: string | null;
  authenticator_name?: string;
  /** Unix seconds; ABSENT when never used. */
  last_used_at?: number;
  backup_eligible?: boolean;
  backup_state?: boolean;
  transports?: string[];
  state?: "active" | "orphaned";
  rp_id?: string;
  /** Whether this passkey can sign its person in on its own right now; display only. */
  sign_in?: boolean;
}

/**
 * Response from `MfaClient.listAuthenticators`: the caller's enrolled
 * authenticator(s) plus how many backup/recovery codes remain unconsumed.
 */
export interface AuthenticatorList {
  authenticators: Authenticator[];
  backup_codes_remaining: number;
}

/**
 * Response from `MfaClient.regenerateRecoveryCodes`: the fresh one-time
 * recovery codes, shown once. The previous set is invalidated.
 */
export interface RecoveryCodes {
  status: string;
  recovery_codes: string[];
}

export interface PlatformNote {
  id: string;
  platform_id: string;
  author_user_id: string;
  body: string;
  created_at: number;
}

export interface RotateSigningKeyResponse {
  kid: string;
  retired_kids: string[];
}

export interface SuspendPlatformResponse {
  id: string;
  status: string;
  suspended_at?: number;
  reason?: string;
}

// ---- BFF aggregates ----

export interface BffSectionError {
  code: string;
  message: string;
  status: number;
}

export interface BffSection<T> {
  data?: T;
  error?: BffSectionError;
}

/**
 * Fleet rollup — `GET /admin/stats`, base-realm staff only (ADR-067: a
 * platform owner 403s here). Reached either directly (`admin.admin.stats()`)
 * or as the `stats` section of the BFF's `/home` aggregate, which is why it is
 * re-exported here rather than redeclared: this file used to carry a loose
 * `{[k: string]: unknown}` stand-in, and two structurally-different
 * `AdminStats` types then collided at any call site that mixed the two.
 * The single definition, with the v0.52.0 fleet fields and the
 * gauge-vs-flow semantics of `sessions_active` / `sessions_24h`, lives in
 * `@realm-id/sdk`.
 */
export type { AdminStats } from "@realm-id/sdk";
import type { AdminStats } from "@realm-id/sdk";

/**
 * MFA coverage as its raw parts so a UI can render "8 of 40" rather than a
 * bare rounded percentage.
 *
 * `percent` is `null` when `eligible_users === 0` — there is no coverage of
 * an empty population, and rendering 0% would read as "nobody has MFA".
 * Treat null as "—", never as zero.
 */
export interface MfaCoverage {
  covered_users: number;
  eligible_users: number;
  /** 0–100, one decimal place. Null when eligible_users === 0. */
  percent: number | null;
}

/**
 * Platform KPI rollup — `GET /platforms/{pid}/stats` (issuer v0.52.0),
 * gated on the ADR-074 `users:read` permission. Server-cached for 30s, so
 * a dashboard reload or a second tab is free but a just-enrolled user shows
 * up within half a minute.
 *
 * `sessions_24h` carries the same flow semantics as {@link AdminStats}.
 */
export interface PlatformStats {
  platform_id: string;
  /** Unix seconds the snapshot was computed (may be up to 30s stale). */
  generated_at: number;
  orgs_count: number;
  users_count: number;
  sessions_24h: number;
  mfa_coverage: MfaCoverage;
}

/** ADR-054 scheduled refresh-token expiry, as carried by the realm config. */
export interface RefreshAbsoluteExpiry {
  /** "rolling" (the default) or a scheduled-cutoff mode. */
  mode: string;
  /** "HH:MM" local wall-clock cutoff; empty when mode is rolling. */
  daily_cutoff_local: string;
  /** IANA zone the cutoff is evaluated in; empty when mode is rolling. */
  timezone: string;
  applies_to_service: boolean;
}

/**
 * Realm-level configuration — the mutable allowlist, shared by
 * `PATCH /platforms/{id}/config` (as a partial) and its read counterpart
 * `GET /platforms/{id}/config` (issuer v0.52.0).
 *
 * The key set is server-owned and drift-tested against the issuer's
 * `RealmConfigPatch`; `signup_mode` is deliberately ABSENT (it is per-org
 * tenant config, and PATCHing it here 400s on the allowlist).
 */
export interface RealmConfigPatch {
  // Sessions
  concurrent_session_limit?: number;
  session_eviction_policy?: "reject";
  access_ttl_seconds?: number;
  refresh_ttl_seconds?: number;
  challenge_ttl_seconds?: number;
  /**
   * ADR-070 idle timeout. 0 = disabled (default); when enabled the issuer
   * bounds it to [300, refresh_ttl_seconds] and 400s `invalid_config_value`.
   */
  idle_ttl_seconds?: number;
  max_user_session_lifetime_seconds?: number;
  refresh_absolute_expiry?: RefreshAbsoluteExpiry;
  // MFA
  mfa_session_ttl_seconds?: number;
  /** ADR-075 realm-wide floor; "enabled" is a UI hint with no server effect. */
  mfa_policy?: "disabled" | "enabled" | "enforced";
  otp_mfa_enabled?: boolean;
  /** ADR-078: an eligible provider MFA proof satisfies the GENERIC requirement. */
  accept_provider_mfa?: boolean;
  /** ADR-078 freshness window; 0 = the whole session (default). */
  provider_mfa_ttl_seconds?: number;
  // Login
  otp_login_enabled?: boolean;
  /**
   * ADR-123: sign-in by a code sent by EMAIL, independent of `otp_login_enabled`. Default false.
   * Only the realm OWNER may turn it ON (`403 forbidden` for anyone else, staff included); the
   * owner, a `platform:config` holder or staff may turn it OFF. Turning it on needs the
   * acknowledgement option on `updateConfig` (`400 acknowledgement_required` without it) and
   * `email` in `contacts.unique_kinds` (`409 email_otp_requires_identifying_email`).
   */
  email_otp_login_enabled?: boolean;
  /**
   * A-M11 / ADR-104: gates `grant_type=password` for this realm. Default
   * **false** — a realm opts IN, and prod held zero `user_credentials` rows
   * when the knob was introduced (checked, not assumed).
   *
   * Per-realm rather than per-app on purpose (ADR-108): a mechanism is
   * configurable per-app only if the issuer can bind the app from a signal the
   * client cannot forge, and no password login carries any app identifier. It
   * will never appear in a source's `allowed_methods`.
   */
  password_login_enabled?: boolean;
  otp_length?: number;
  otp_ttl_seconds?: number;
  require_bff_login?: boolean;
  origin_enforcement?: string;
  // Tokens & SDK
  platform_token_ttl_seconds?: number;
  access_token_custom_claim_keys?: string[];
  service_refresh_rotates?: boolean;
  platform_refresh_rotates?: boolean;
  service_refresh_ttl_seconds?: number;
  service_refresh_ttl_max_seconds?: number;
  // Roster
  default_invitation_role?: string;
  // Signing keys
  signing_key_rotation_mode?: "auto" | "manual";
  signing_key_rotation_interval?: "1w" | "1mo" | "1y";
  /**
   * ADR-115: how many phone codes (SMS and WhatsApp together) one number may be
   * sent per window. A PATCH merges, so either field may be sent alone. Default
   * 5 per 900s; RealmID's ceiling is 20 per 3600s.
   */
  phone_otp?: Partial<PhoneOtpConfig>;
  /**
   * ADR-123 D6: limits for emailed sign-in codes, separate from `phone_otp`. A PATCH merges, so
   * either field may be sent alone. Ceiling 20 per 3600s.
   */
  email_otp?: Partial<EmailOtpConfig>;
  /**
   * ADR-117 D1: which contact kinds identify a person in this realm. `unique_kinds` is a nullable
   * list on write: `null` (or absent) resets to the default `["email","phone"]`, `[]` means no
   * identifying kind. Narrowing it can answer `409 unique_kind_lockout` (retry with
   * `updateConfig(…, { confirmLockout: true })`) or `503 unique_kind_lockout_check_failed`.
   */
  contacts?: { unique_kinds?: UniqueContactKind[] | null };
  /**
   * ADR-126 / SPEC §16.10: passkey settings. A partial object patches only the keys it names.
   * Changing a set `rp_id` answers `409 passkey_rp_id_orphans`; re-send with
   * `updateConfig(…, { confirmOrphans: N })`.
   */
  passkeys?: PasskeysConfig;
}

/** swagger `PasskeysConfig`. `enabled` null or absent = ON. */
export interface PasskeysConfig {
  enabled?: boolean | null;
  /** Chosen only from `passkeyRpCandidates`; "" empties it (an RP ID change). */
  rp_id?: string;
  attestation?: "none" | "required";
  /** Applies only when `attestation` is `"required"`; stored but ignored under `none`. */
  aaguid_allow_list?: string[];
}

/** `source` of a passkey RP-ID candidate. */
export type PasskeyRpSource = "domain_mapping" | "hosted_subdomain" | "hosted_apex";

export interface PasskeyRpCandidate {
  rp_id: string;
  source: PasskeyRpSource;
}

export interface PasskeyAuthenticatorModels {
  listVersion: string;
  models: { aaguid: string; name: string }[];
}

export interface RelatedOrigin {
  origin: string;
  status: "pending" | "served" | "not_served";
  checked_at?: string;
  failure?: string;
}

/** The related-origins answers (read, PUT, check). `well_known_json` is absent/null while no RP ID is set. */
export interface RelatedOriginsResponse {
  origins: RelatedOrigin[];
  well_known_json?: { origins: string[] } | null;
}

/** A contact kind that can identify a person in a realm (ADR-117). */
export type UniqueContactKind = "email" | "phone";

/**
 * The read projection of {@link RealmConfigPatch}. Unlike the patch, EVERY
 * key is always present — the zero value (`0`, `""`, `false`, `[]`) means
 * "unset / server default", not a configured zero. A UI priming its controls
 * should treat zero as empty rather than as an explicit choice.
 */
export type RealmConfigView = Omit<
  Required<RealmConfigPatch>,
  | "phone_otp"
  | "email_otp"
  | "contacts"
  | "passkeys"
  | "mfa_policy"
  | "session_eviction_policy"
  | "signing_key_rotation_mode"
  | "signing_key_rotation_interval"
> & {
  // Widened to plain strings on the READ side: the unset zero value is `""`,
  // which is not a member of the patch-side union. Narrow at the call site.
  mfa_policy: string;
  session_eviction_policy: string;
  signing_key_rotation_mode: string;
  signing_key_rotation_interval: string;
  /** Absent from an issuer older than spec 0.60.0, hence optional (unlike the other keys). */
  phone_otp?: PhoneOtpConfig;
  /** ADR-123: absent from an issuer older than the release that adds emailed codes, hence optional. */
  email_otp?: EmailOtpConfig;
  /** ADR-117: always present on read (the RESOLVED list); optional here for an older issuer. */
  contacts?: { unique_kinds: UniqueContactKind[] };
  /** Absent from an older issuer. Read side only; the patch has no such field. */
  user_api_keys?: UserApiKeysConfigView;
  /** Absent from an issuer older than the passkeys release. */
  passkeys?: PasskeysConfig;
};

/** The realm's user-API-key policy as read (issuer `user_api_key_config.go`). */
export interface UserApiKeysConfigView {
  enabled: boolean;
  max_active: number;
  max_ttl_seconds: number;
  default_ttl_seconds: number;
  allow_non_expiring: boolean;
  allow_uncapped: boolean;
  max_permission_strings: number;
  max_permission_string_len: number;
  require_mfa_at_mint: boolean | null;
  org_admin_visible: boolean | null;
}

export type SplitCustodyState = "normal" | "overlap_pending" | "overlap" | "split" | "downgrade_pending";

/** GET /platforms/{id}/signing-keys/split body (raw, no `data` envelope). */
export interface SplitSigningStatus {
  /** Unknown values pass through; the console treats them as an error. */
  state: SplitCustodyState | (string & {});
  kid?: string;
  public_key?: Record<string, unknown>;
  overlap_until: string | null;
  last_handshake: string | null;
}

/** Response envelope of GET/PATCH `/platforms/{id}/config`. */
export interface RealmConfigResponse {
  id: string;
  config: RealmConfigView;
  /**
   * ADR-117: per contact kind, how many values are proven on more than one membership. Counts
   * only, read-only and DERIVED (PATCHing it answers `400 unknown_config_key`). Absent = the
   * issuer omitted it; never zero-filled.
   */
  unique_kinds_report?: Record<string, { values_on_multiple_memberships?: number }>;
}

export interface AdminPlatformsResponse {
  items: Platform[];
  next_cursor?: string | null;
  total?: number;
}

/**
 * The BFF's audit-event section — the SAME rows `admin.admin.listEvents`
 * returns, so it carries the SAME type.
 *
 * This file used to declare its own `AuditEvent` as `{ [k: string]: unknown }`,
 * a placeholder that ALSO collided with the typed `AuditEvent` this package
 * re-exports from `@realm-id/sdk` on the very next lines of `index.ts`. A
 * consumer importing `AuditEvent` got one of the two and could not tell which,
 * and the fan-out section was opaque either way — which is precisely why the
 * RealmID console had an `as unknown as AuditEvent[]` double cast on it.
 * One name, one type, and it is the SDK's.
 */
export interface AdminEventsResponse {
  items: AuditEvent[];
  next_cursor?: string | null;
}

export interface HomeResponse {
  mode: "ops" | "customer";
  stats?: BffSection<AdminStats>;
  platforms: BffSection<AdminPlatformsResponse>;
  events?: BffSection<AdminEventsResponse>;
}

export interface TenantFullResponse {
  tenant: BffSection<TenantSummary>;
  events: BffSection<AdminEventsResponse>;
}

// ---- /me + identity providers ----

export interface MeMembership {
  tenant_id: string;
  platform_id: string;
  display_name: string;
  role: string;
  /** SPEC §18.4: this session cannot open the org, which accepts only the company accounts `directory` names. */
  directory_sign_in_required?: true;
  /** `provider` is absent for any company account of `domain`. */
  directory?: { provider?: string; domain: string };
  /**
   * True for the base realm's admin tenant — the RealmID ops workspace, not a
   * user-facing platform. Set by the BFF (the issuer's /me is realm-agnostic);
   * absent/false for every membership on a partner-realm session. Admin UIs use
   * it to drop "RealmID" from the platform switcher and gate an ops/platform
   * view toggle. Optional for back-compat with pre-is_base BFFs.
   */
  is_base?: boolean;
  /**
   * The caller's ADR-076 owner-ness of this membership's tenant, resolved by
   * the issuer from the `tenants.owner_user_id` pointer.
   *
   * **Gate owner-only UI on this, never on `role === "owner"`.** ADR-076 retired
   * that marker and demoted the rows to `admin`, so no user carries it any more
   * and a role-string check hides owner affordances from every actual owner.
   * Optional for back-compat with pre-is_owner BFFs — treat absent as "unknown",
   * which for a gate means fall through to your other checks rather than
   * assuming false.
   */
  is_owner?: boolean;
  /**
   * Whether this tenant is the admin tenant of the realm that governs it — i.e.
   * whether the realm-surface gates are reachable from it AT ALL (ADR-090).
   *
   * `permissions` alone over-reports without this. The realm-scoped gate
   * additionally requires the caller to sit in the realm's admin tenant, so a
   * role may perfectly well grant `federation:manage` on an ORG membership where
   * it can never be exercised. Pair the two for realm-surface affordances
   * (federation, sources, domains, identity providers, platform config):
   * `m.is_admin_tenant && m.permissions?.includes(...)`.
   */
  is_admin_tenant?: boolean;
  /**
   * The caller's FULLY RESOLVED effective permissions for this membership
   * (ADR-090), re-resolved by the issuer on every request.
   *
   * **Gate affordances on this, never on `role === "admin"`.** A role's NAME
   * confers nothing: since issuer v0.54.0 the `admin`/`viewer` starter roles are
   * opt-in, so a fresh realm has no `admin` row at all and every delegated user
   * carries a custom name — while a partner is free to create a role literally
   * named `admin` holding zero permissions.
   *
   * There is no implicit-all marker to expand: an owner arrives with the whole
   * catalog already listed, and the array is already intersected with the
   * token's `permissions_cap` (ADR-084). Just test membership — deriving
   * authority from `is_owner` here would over-grant for a capped principal.
   *
   * For any membership OTHER than the session's current tenant this is
   * prospective — "what you would hold after switching here" — because a session
   * acts only in the tenant it is pinned to.
   *
   * Optional for back-compat with pre-ADR-090 BFFs. Absent means "unknown", NOT
   * "none": treat it as a reason to fall through to your other checks rather
   * than to hide every control.
   */
  permissions?: string[];
  /**
   * ADR-093 D6 — this membership was found by CORRELATION (a verified email)
   * but has never been CLAIMED: the row carries no approved provider tuple, so
   * switching into it is refused with `not_a_member`.
   *
   * It is a real invitation or bulk import whose holder has not signed in yet.
   * **Render it as pending, not as a workspace to enter.** Hiding it would be
   * worse than the bug it fixes — an invitation invisible to its recipient —
   * which is why the issuer marks rather than filters.
   *
   * Absent means false: an issuer or BFF too old to send it has no unclaimed
   * memberships to report, so the safe reading is "not pending".
   */
  pending_first_signin?: boolean;
  /**
   * ADR-095 D5 — an invitation to this tenant is OUTSTANDING: `users.status`
   * is `invited`, which is the exact precondition
   * `POST /me/invitations/{tid}/accept` and `/reject` both enforce.
   *
   * **Gate Accept and Decline on this, never on `pending_first_signin`.** The
   * two are ORTHOGONAL and both are true on a pending invitation, which is
   * what makes the wrong one look right in testing:
   *
   * - `invitation_pending` — there is an OFFER awaiting an answer.
   * - `pending_first_signin` — nobody has SIGNED IN yet (no approved provider
   *   tuple). A bulk-imported member is active and unclaimed with nothing to
   *   answer, so it carries this flag and not the one above.
   *
   * Accepting writes no provider tuple — only a login does — so a settled
   * invitation KEEPS `pending_first_signin` until the next sign-in. Keying the
   * controls on it therefore keeps offering Accept and Decline on a row that
   * has already been answered, and the issuer refuses both with
   * `not_invited` / `not_pending`. This is the defect issuer `v0.83.0` fixed;
   * the flag exists so consumers cannot re-derive it.
   *
   * Absent means false: an issuer or BFF too old to send it has no invitation
   * consent flow at all, so nothing is awaiting an answer.
   */
  invitation_pending?: boolean;
  /**
   * The realm this membership's TENANT LIVES IN (`tenants.realm_id`), stated by
   * the issuer since spec `0.34.0`.
   *
   * **Not a synonym for `platform_id`.** On an ordinary org the two coincide,
   * but on an ADMIN tenant `platform_id` is the realm that tenant ADMINISTERS
   * while the tenant itself lives in the base realm (ADR-015). Reading one as
   * the other is how a BFF once flagged every base-realm sub-tenant as the
   * RealmID ops workspace.
   *
   * **What it is for.** A client holding a platform bearer can only act on a
   * tenant in the realm that bearer was issued in — ADR-097 §E refuses a
   * user-API-key mint across realms. Compare this against your own realm id;
   * do NOT infer it from `is_admin_tenant`, which proves base-realm hosting
   * but whose converse is false (a base-realm SUB-tenant is neither an admin
   * tenant nor a partner org, and that inference hid a working control from
   * its members).
   *
   * Optional here for one concrete reason, not for tidiness: this shape
   * arrives through a BFF that decodes and re-encodes `/me`, so a BFF that has
   * not declared the field DROPS it even when the issuer sent it. Absent means
   * "unknown" — fall through to your other checks; it never means "no realm".
   */
  realm_id?: string;
}

export interface ProfileResponse {
  user_id: string;
  name: string;
  email: string;
  is_realm_staff: boolean;
  owned_platforms_count: number;
  memberships: MeMembership[];
  /**
   * The realm the BFF's OWN platform bearer comes from — injected by the BFF,
   * not by the issuer, which cannot know it.
   *
   * The second operand of ADR-097 §E's question: "can the bearer this app holds
   * act on that tenant?", whose first operand is the per-membership
   * {@link MeMembership.realm_id}. COMPARE the two. Do not infer either from
   * `is_admin_tenant` (that proves base-realm hosting and its converse is
   * false) or from `is_base` (which answers a different question and has
   * already shipped one wrong-persona render).
   *
   * Optional because a BFF too old to send it exists: ABSENT means UNKNOWN,
   * never "a different realm" — fall back to the conservative check.
   */
  bearer_realm_id?: string;
}

export interface PublicIdentityProvider {
  type: string;
  client_id?: string;
  nickname?: string;
}

export interface PublicIdentityProviderResponse {
  tenant_id?: string | null;
  providers: PublicIdentityProvider[];
}

// ---- admin identity-provider CRUD (issuer `/identity-providers`, ADR-046) ----
//
// Distinct from the public lookup above: these carry the full admin row
// (ids, scope, enabled flag, origins) and are owner/realm-admin gated.
// No `client_secret` exists anywhere — RealmID stores only the public
// OAuth `client_id` by design.

export type IdpScope = "realm" | "tenant";
export type IdpClientType = "web" | "ios" | "android" | "desktop" | "other";

export interface AdminIdentityProvider {
  id: string;
  /** "realm" → platform-wide; "tenant" → a per-tenant override. */
  entity_type: IdpScope;
  /** The realm id (when realm-scoped) or tenant id (when tenant-scoped). */
  entity_id: string;
  /** Provider key. Only "google" verifies logins today (ADR-046). */
  provider: string;
  client_type: IdpClientType;
  client_id: string;
  /**
   * The `sources.id` this registration is bound to (ADR-072 § Amendment).
   * Empty/absent = legacy/unrestricted. App-first registration sets it so the
   * row's `client_id` is attributed to a specific app.
   */
  app_id?: string;
  allowed_origins: string[];
  comments: string;
  /** Provider-specific PUBLIC config (firebase web config); empty otherwise. */
  config?: Record<string, string>;
  enabled: boolean;
  created_at: number;
  updated_at: number;
}

export interface IdpCreateInput {
  /** Owning realm/platform id. Required by the issuer on every create. */
  platform_id: string;
  /** Present → tenant-scoped override; omit → realm-scoped (platform-wide). */
  tenant_id?: string;
  provider: string;
  client_type: IdpClientType;
  client_id: string;
  /**
   * Bind this registration to a human app (`sources.id`) so its `client_id` is
   * attributed to that app (ADR-072 § Amendment / app-first registration).
   * The issuer validates the source is a human app on the same platform.
   */
  app_id?: string;
  /** Required for `web` client_type; rejected for non-web. */
  allowed_origins?: string[];
  comments?: string;
  /** Provider-specific PUBLIC config — for firebase: apiKey/authDomain/appId. */
  config?: Record<string, string>;
}

/** Sparse update — only these fields are patchable on the issuer. */
export interface IdpPatchInput {
  enabled?: boolean;
  client_id?: string;
  /** Re-bind (or, with "", clear) this row's app binding (ADR-072 § Amendment). */
  app_id?: string;
  allowed_origins?: string[];
  comments?: string;
  config?: Record<string, string>;
}

export interface IdpListPage {
  items: AdminIdentityProvider[];
}
