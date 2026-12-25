/**
 * Tenants management — SPEC §6.1, §6.2, §6.3.
 * Includes nested `invitations` and `users` namespaces.
 */

import type { HttpClient } from "./http.js";
import { unwrapData } from "./envelope.js";
import type { PrincipalKind } from "./roles.js";
import type { PasskeyRevokeResult } from "./passkeys.js";
import { TenantFederationBindingsClient } from "./federation-bindings.js";
import { TenantSignInClient } from "./sign-in-directory.js";
import { paginate, readPage, type Paginated, type PageOpts } from "./pagination.js";

/** Tenant lifecycle status (issuer swagger `Tenant.status`). */
export type TenantStatus = "active" | "suspended" | "deactivated";

/**
 * Read-side tenant config (issuer swagger `TenantConfig`, the shape
 * returned on `Tenant.config`). Narrower than {@link TenantConfigPatch}
 * (the PATCH body), which also accepts `role_overrides` /
 * `default_invitation_role` write-only governance keys.
 */
export interface TenantConfig {
  mfa_policy?: "off" | "opt_in" | "required_for_all";
  signup_mode?: SignupMode;
  [k: string]: unknown;
}

export interface Tenant {
  id: string;
  display_name?: string;
  /** Issuer swagger `Tenant.status` (active|suspended|deactivated). */
  status?: TenantStatus;
  owner_user_id?: string;
  /**
   * Inline owner of this tenant (role=owner). Populated on list responses
   * (`tenants.list`, `GET /platforms/{pid}/tenants`) and on `tenants.get`
   * (one lookup, no fan-out). `null`/absent when no owner is seated yet
   * (e.g. a freshly minted admin tenant before the invite is accepted).
   */
  owner?: User | null;
  config?: TenantConfig;
  created_at?: string;
  updated_at?: string;
  [k: string]: unknown;
}

/**
 * Per-tenant signup policy (SPEC §6.1, ADR-045).
 *
 * - `closed` (default): invitation-only; domain grants are ignored.
 * - `allowlist`: auto-provision users whose verified email domain has an
 *   ACTIVE, proven domain grant for the tenant (ADR-094). A tenant with no
 *   active grant matches nobody — a legal state, since a grant can be
 *   revoked or fail re-verification with no write to the tenant.
 * - `open`: auto-provision every authenticated user. Reserved for the
 *   base admin tenant — partner tenants cannot set this mode.
 */
export type SignupMode = "closed" | "allowlist" | "open";

/**
 * Seats a tenant's owner inline at create (ADR-073 Amendment C.2). At least
 * one of `email`/`phone` is required. There is deliberately no role: the owner
 * gets the dormant `member` role (ADR-076 — ownership is the owner_user_id
 * pointer, not a role name); the owner's real app-role, if any, arrives via
 * the roster import that reuses `user_id`.
 */
export interface TenantOwner {
  /** Optional bring-your-own owner id; absent → minted. */
  user_id?: string;
  email?: string;
  /** E.164 (leading '+'). */
  phone?: string;
  display_name?: string;
  /** With `provider_uid`, writes the owner's exact first-SSO binding. */
  provider?: "google" | "microsoft" | "apple" | "facebook" | "firebase";
  provider_uid?: string;
}

export interface TenantCreate {
  /** Optional caller-supplied tenant UUID (ADR-073 C.1). Absent → server mints
   *  a UUIDv7. Exists in this realm → reconciles idempotently; exists in
   *  another realm → `cross_realm_tenant_id`. */
  id?: string;
  displayName: string;
  signupMode?: SignupMode;
  /** Optional RFC3339 creation timestamp (ADR-073 C.4); absent → server time.
   *  Ignored on reconcile. */
  createdAt?: string;
  /** Seats the org's owner in the same transaction. REQUIRED when creating a
   *  new tenant (server returns `owner_required` otherwise); may be omitted
   *  only on a pure reconcile of an already-owned tenant. */
  owner?: TenantOwner;
  [k: string]: unknown;
}

export interface UpdateUserRoleResult {
  id: string;
  role: string;
  tenant_id: string;
  updated_at: number;
}

export interface TenantPatch {
  displayName?: string;
  [k: string]: unknown;
}

/** Optional knobs for {@link TenantsClient.transferOwner} (ADR-076). */
export interface TransferOwnerOptions {
  /** Role the outgoing owner is demoted to (defaults server-side to admin).
   *  Ignored when `leaveEntirely` is true. */
  outgoingOwnerRole?: string;
  /** Remove the outgoing owner from the tenant entirely instead of demoting. */
  leaveEntirely?: boolean;
}

/**
 * Per-tenant (org) config PATCH body (PATCH /tenants/{id}/config).
 * Governance keys an org owner controls over the realm-defined role
 * catalog (roles/signing-keys overhaul):
 *  - `role_overrides`: names of realm roles this org disables for itself
 *    (disable-only; an org cannot re-enable a realm-disabled role).
 *  - `default_invitation_role`: the role new invites default to, chosen
 *    from the roles still active for this org.
 * Also carries the existing per-org `mfa_policy` / `signup_mode` keys.
 * Open index signature: the endpoint allowlists keys server-side.
 */
export interface TenantConfigPatch {
  role_overrides?: string[];
  default_invitation_role?: string;
  mfa_policy?: string;
  signup_mode?: SignupMode;
  [k: string]: unknown;
}

export interface Invitation {
  id: string;
  identifier: string;
  role?: string;
  status?: string;
  expires_at?: number;
  /**
   * No mail was sent: the person gets the role at the first sign-in with a company account of
   * `domain` (SPEC §18.5). `expires_at` is then `0`: no date.
   */
  joins_by_domain?: boolean;
  domain?: string;
  [k: string]: unknown;
}

export interface InvitationCreate {
  identifier: string;
  role?: string;
  [k: string]: unknown;
}

export interface User {
  id: string;
  email?: string;
  phone?: string;
  display_name?: string;
  status?: string;
  mfa_enabled?: boolean;
  role?: string;
  /** How this membership was created (ADR-049 amendment Q4); recorded once at creation. */
  joined_via?: JoinedVia;
  /** The verified domain whose SSO grant provisioned the row; only when `joined_via` is `sso_domain`. */
  joined_via_domain?: string;
  /** `human` or `service`; sent on list items only. Absent from an issuer that predates it. */
  kind?: PrincipalKind;
  /**
   * The issuer's password-action rule for this member, sent on list items only.
   * Absent means "not stated" (a service row, an unreadable state, or an older issuer), never `unverified`.
   */
  verified_email_state?: VerifiedEmailState;
  [k: string]: unknown;
}

/** Whether a link can be sent (`verified`), a temporary password can be set (`unverified`), or neither (`unverified_required`). */
export type VerifiedEmailState = "verified" | "unverified" | "unverified_required";

export type JoinedVia =
  | "invitation" | "sso_domain" | "open_signup" | "import"
  | "admin" | "owner" | "service" | "unknown";

/** Per-id outcome of {@link UsersClient.bulkStatus}. */
export type BulkStatusOutcome =
  | "updated" | "unchanged" | "not_found" | "refused_owner"
  | "refused_platform_bot" | "refused_not_signed_in_yet";

export interface BulkStatusResult {
  results: Array<{ user_id: string; outcome: BulkStatusOutcome }>;
}

/** Options for {@link TenantsClient.detachDomain} and {@link OriginsClient.remove}. */
export interface DetachOptions {
  /** Also end every session of the tenant / realm. Default false: nobody is signed out. */
  signOut?: boolean;
}

export type UserStatus = "active" | "suspended" | "deactivated";

/** Optional filters for {@link UsersClient.list} (SPEC §6.3, S-07). */
export interface UserListOpts {
  /** Exact match: owner|admin|member|viewer. */
  role?: string;
  /** Exact match: active|suspended|invited|deactivated. */
  status?: string;
  /** Case-insensitive substring match on email. */
  q?: string;
  /** Exact match on how the membership was created (sent as `joined_via`). */
  joinedVia?: JoinedVia;
  /** Members whose email ends in `@<domain>` (sent as `email_domain`); says nothing about how they joined. */
  emailDomain?: string;
}

/** Optional filters for {@link InvitationsClient.list} (SPEC §6.2, S-07). */
export interface InvitationListOpts {
  /** Exact match: pending|accepted|revoked|expired. */
  status?: string;
}

export class InvitationsClient {
  constructor(private readonly http: HttpClient) {}

  /**
   * List invitations in a tenant (SPEC §6.2). `opts.status` filters by
   * invitation status (pending|accepted|revoked|expired) server-side.
   */
  list(tenantId: string, opts?: InvitationListOpts & PageOpts): Paginated<Invitation> {
    return paginate<Invitation>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path: `/tenants/${encodeURIComponent(tenantId)}/invitations`,
        query: { status: opts?.status, cursor: po.cursor, limit: po.limit ?? opts?.limit },
      });
      return readPage<Invitation>(raw);
    });
  }

  async create(tenantId: string, body: InvitationCreate): Promise<Invitation> {
    return this.http.request<Invitation>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/invitations`,
      body,
    });
  }

  async delete(tenantId: string, invitationId: string): Promise<void> {
    await this.http.request({
      method: "DELETE",
      path: `/tenants/${encodeURIComponent(tenantId)}/invitations/${encodeURIComponent(invitationId)}`,
    });
  }

  /**
   * Re-send an outstanding invitation — `POST /tenants/{id}/invitations/{inviteId}/resend`
   * (ADR-117 D6). Same gate as `delete` (`invitations:manage`, or having created
   * it). Bumps the expiry and mails again; on a password-sign-in platform the
   * mail carries a FRESH sign-up link and the earlier link is dead. Errors:
   * `not_pending` (409), `no_email_to_resend` (409, unregistered: arrives as
   * `details.server_code`), 404 `invite_not_found`.
   */
  async resend(tenantId: string, invitationId: string): Promise<Invitation> {
    return this.http.request<Invitation>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/invitations/${encodeURIComponent(invitationId)}/resend`,
    });
  }
}

/** One row for UsersClient.importUsers (ADR-073 Release B). >=1 of email/phone. */
export interface ImportUserRow {
  /** Optional UUID. Becomes users.id (bring-your-own); reconciles if it exists
   *  in THIS tenant, rejects the file if it exists in another. Absent → minted. */
  user_id?: string;
  email?: string;
  /** E.164 (leading '+'). */
  phone?: string;
  role: string;
  display_name?: string;
  /** With provider_uid, writes an exact first-SSO binding. */
  provider?: "google" | "microsoft" | "apple" | "facebook" | "firebase";
  provider_uid?: string;
  /** Optional RFC3339 "member since" timestamp (ADR-073 C.4); absent →
   *  import-time. Rejected with `invalid_created_at` if malformed. */
  created_at?: string;
}

export interface ImportUserRowResult {
  line: number;
  /** Bring-your-own or minted-and-returned users.id. */
  user_id?: string;
  identifier?: string;
  status: "created" | "updated" | "failed" | "ok";
  error?: string;
  error_hint?: string;
}

export interface ImportUsersResult {
  /** false → validation rejected the file; nothing was written. */
  committed: boolean;
  imported: number;
  updated: number;
  failed: number;
  rows: ImportUserRowResult[];
}

/**
 * Result of `tenants.users.sendPasswordReset` (SPEC §6.3). `to` is MASKED by the
 * issuer (first character + domain); show it as-is and never try to unmask it.
 */
export interface PasswordResetSent {
  status: string;
  to: string;
  expires_at: string;
}

/** Body of `tenants.users.setCredentials`. An empty field is not sent; at least one is required. */
export interface SetCredentialsRequest {
  username?: string;
  password?: string;
}

export class UsersClient {
  constructor(private readonly http: HttpClient) {}

  /**
   * Emails the member a single-use, 30-minute password-reset link (ADR-111, SPEC
   * §6.3) — `POST /tenants/{t}/users/{u}/password-reset`, no body. No field names
   * the address: the issuer picks the member's first active verified email. It
   * changes no credential and revokes no session. Needs `users:manage` in the
   * tenant. Errors: `no_verified_email` (409), `reset_throttled` (429),
   * `user_not_found` (404); `unknown_method` and `bad_request` arrive per SPEC §6.3.
   */
  async sendPasswordReset(tenantId: string, userId: string): Promise<PasswordResetSent> {
    const raw = await this.http.request<unknown>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/password-reset`,
    });
    const d = unwrapData<Partial<PasswordResetSent>>(raw) ?? {};
    return { status: d.status ?? "", to: d.to ?? "", expires_at: d.expires_at ?? "" };
  }

  /**
   * Sets a member's username and/or hands over a TEMPORARY password (ADR-111, SPEC
   * §6.3) — `PUT /tenants/{t}/users/{u}/credentials`. A password set here is
   * stored must-change: the holder replaces it at first sign-in
   * (`passwordLogin({ newPassword })`). Needs `users:manage`.
   *
   * `reset_link_required` (409): the member has a verified email, so nothing was
   * written, the username included. Call `sendPasswordReset` instead; a caller
   * that wants the username anyway re-sends it alone. `verified_email_required`
   * (409): the realm's `password_policy.require_verified_email` is on and the
   * member has no verified email. The SDK does not pre-check the member's
   * contacts: the issuer decides at write time.
   */
  async setCredentials(tenantId: string, userId: string, req: SetCredentialsRequest): Promise<void> {
    await this.http.request<unknown>({
      method: "PUT",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/credentials`,
      body: {
        ...(req.username ? { username: req.username } : {}),
        ...(req.password ? { password: req.password } : {}),
      },
    });
  }

  /**
   * List users in a tenant (SPEC §6.3). `opts` may carry `role`/`status`/`q`
   * filters (server-side exact match on role/status, case-insensitive email
   * substring for `q`) alongside pagination.
   */
  list(tenantId: string, opts?: UserListOpts & PageOpts): Paginated<User> {
    return paginate<User>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path: `/tenants/${encodeURIComponent(tenantId)}/users`,
        query: {
          role: opts?.role,
          status: opts?.status,
          q: opts?.q,
          joined_via: opts?.joinedVia,
          email_domain: opts?.emailDomain,
          cursor: po.cursor,
          limit: po.limit ?? opts?.limit,
        },
      });
      return readPage<User>(raw);
    });
  }

  async get(tenantId: string, userId: string): Promise<User> {
    return this.http.request<User>({
      method: "GET",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}`,
    });
  }

  async updateStatus(tenantId: string, userId: string, status: UserStatus): Promise<User> {
    return this.http.request<User>({
      method: "PATCH",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/status`,
      body: { status },
    });
  }

  /**
   * Suspend or deactivate up to 500 members in one call:
   * `POST /tenants/{id}/users/bulk-status`. Each id gets its own outcome in `results`;
   * one refused id does not fail the call (the tenant owner is `refused_owner`,
   * the realm's own service account `refused_platform_bot`, a role that waits for the first
   * sign-in `refused_not_signed_in_yet`).
   * No session is ended. Gate: `users:manage`.
   */
  async bulkStatus(tenantId: string, userIds: string[], status: "suspended" | "deactivated"): Promise<BulkStatusResult> {
    return this.http.request<BulkStatusResult>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/bulk-status`,
      body: { user_ids: userIds, status },
    });
  }

  /**
   * `PATCH /tenants/{t}/users/{u}` — change a member's email/phone. `reason` is OPTIONAL
   * ("not_this_person" disowns the previous holder; SPEC §16.1). The answer is FLAT (User fields
   * beside `passkeys_revoked`, `sessions_revoked`, `disowned`); `user` is built from it, and
   * `disowned` is `[]` (never null) when no reason was sent.
   */
  async updateContact(tenantId: string, userId: string, body: { email?: string; phone?: string; reason?: string }): Promise<UpdateContactResult> {
    const raw = await this.http.request<Record<string, unknown>>({
      method: "PATCH",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}`,
      body,
    });
    const { passkeys_revoked, sessions_revoked, disowned, ...user } = raw ?? {};
    return {
      user: user as unknown as User,
      passkeysRevoked: typeof passkeys_revoked === "number" ? passkeys_revoked : 0,
      sessionsRevoked: typeof sessions_revoked === "number" ? sessions_revoked : 0,
      disowned: Array.isArray(disowned) ? disowned.map(decodeDisowned) : [],
    };
  }

  /**
   * Start MFA enrollment — `POST /tenants/{t}/users/{uid}/mfa/enroll`. `userId` must be
   * the CALLER's own id: from the issuer release after v0.134.1 the route is self-only
   * and answers 403 `forbidden` for any other user (the response carries that user's
   * TOTP secret and recovery codes). Use `auth.selfEnrollMfa` for the first-login /
   * switch-tenant flow; to clear another user's factor an admin uses `resetMfa`.
   */
  async enrollMfa(tenantId: string, userId: string): Promise<{ secret?: string; otpauth_uri?: string; [k: string]: unknown }> {
    return this.http.request({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/mfa/enroll`,
    });
  }

  /**
   * Confirm the enrollment started by `enrollMfa`. `userId` must be the caller's own id
   * (403 `forbidden` otherwise, from the issuer release after v0.134.1).
   */
  async confirmMfa(tenantId: string, userId: string, code: string): Promise<{ status: string; [k: string]: unknown }> {
    return this.http.request({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/mfa/confirm`,
      body: { code },
    });
  }

  async resetMfa(tenantId: string, userId: string): Promise<void> {
    await this.http.request({
      method: "DELETE",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/mfa`,
    });
  }

  /**
   * Bulk-import pre-provisioned ACTIVE users into a tenant (ADR-073 Release B).
   * Two-phase, whole-file-atomic: when `committed` is false NOTHING was written
   * and each failing row carries `error`+`error_hint`. A row may bring its own
   * `user_id` (becomes `users.id`); rows without one get a minted id returned.
   * Always resolves HTTP 200 — inspect `committed`, not the status code.
   */
  async importUsers(tenantId: string, rows: ImportUserRow[]): Promise<ImportUsersResult> {
    return this.http.request<ImportUsersResult>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/import`,
      body: { users: rows },
    });
  }

  /**
   * Delink a contact's provider binding (ADR-080 Part 2; SPEC §16.1). Revokes every active
   * contact_verifications row bound to the contact, leaving the user_contacts row ACTIVE but
   * unmapped. `reason` and `method` are REQUIRED, no defaults; the SDK does not check `method`
   * against the contact's bindings (the issuer answers `delink_method_not_linkable`).
   * Owner/admin only (users:manage). The answer is BARE JSON; `disowned` is null on the no-op.
   */
  async delinkContact(tenantId: string, userId: string, contactId: string, opts: { reason: string; method: string }): Promise<DelinkContactResult> {
    const raw = await this.http.request<Record<string, unknown>>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/contacts/${encodeURIComponent(contactId)}/delink`,
      body: { reason: opts.reason, method: opts.method },
    });
    const d = raw.disowned;
    return {
      status: raw.status as string,
      contact_id: raw.contact_id as string,
      revoked_bindings: raw.revoked_bindings as number,
      reason: raw.reason as string,
      passkeysRevoked: typeof raw.passkeys_revoked === "number" ? raw.passkeys_revoked : 0,
      sessionsRevoked: typeof raw.sessions_revoked === "number" ? raw.sessions_revoked : 0,
      disowned: d && typeof d === "object" ? decodeDisowned(d) : null,
    };
  }

  /**
   * Hand an account back (ADR-080 Part 3). Reactivate the OLD account (userId,
   * currently deactivated) and move the mistakenly-created NEW account's
   * (fromUserId) current email identity onto it, then disable the new account.
   * The user's next verified login rebinds the same provider UID to the old
   * account. Owner/admin only (users:manage).
   */
  async handBack(tenantId: string, userId: string, fromUserId: string): Promise<HandBackResult> {
    return this.http.request<HandBackResult>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/hand-back`,
      body: { from_user_id: fromUserId },
    });
  }

  /**
   * SPEC §16.3 (ADR-126 D10) — delete every passkey ANCHORED AT the member's row in this org and end the
   * sessions signed in with them: `POST /tenants/{t}/users/{u}/passkeys/revoke`, `users:manage` in the
   * tenant. No fresh-MFA gate. Org-local, never realm-wide. The answer is BARE JSON.
   */
  async revokePasskeys(tenantId: string, userId: string): Promise<PasskeyRevokeResult> {
    const raw = await this.http.request<{ revoked?: number; sessions_revoked?: number }>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/passkeys/revoke`,
      body: {},
    });
    return { revoked: raw.revoked ?? 0, sessionsRevoked: raw.sessions_revoked ?? 0 };
  }
}

export interface DriftReview {
  id: string;
  contact_id: string;
  user_id: string;
  asserted_value: string;
  asserted_method: string;
  asserted_provider_uid: string;
  seen_count: number;
  first_seen_at: number;
  last_seen_at: number;
  status: string;
  [k: string]: unknown;
}

export interface DriftAcceptResult {
  id: string;
  status: string;
  accepted_value: string;
  new_contact_id: string;
}

export interface DriftRejectResult {
  id: string;
  status: string;
  /** "soft" (default: dismiss the change, keep the account + binding, notify)
   *  or "hard" (park the account by severing its provider binding). */
  mode: string;
  /** Populated only on a hard reject: the account was parked. */
  parked?: boolean;
  /** Populated only on a hard reject: how many provider bindings were revoked. */
  revoked_bindings?: number;
  /** Hard reject only (SPEC §16.1): passkeys deleted. */
  passkeysRevoked?: number;
  /** Hard reject only: sessions ended. */
  sessionsRevoked?: number;
}

/** A provider identity disowned by a `reason` (SPEC §16.1). */
export interface DisownedBinding {
  method: string;
  providerUid: string;
}

function decodeDisowned(x: unknown): DisownedBinding {
  const o = (x ?? {}) as { method?: string; provider_uid?: string };
  return { method: o.method ?? "", providerUid: o.provider_uid ?? "" };
}

export interface DelinkContactResult {
  status: string;
  contact_id: string;
  revoked_bindings: number;
  reason: string;
  passkeysRevoked: number;
  sessionsRevoked: number;
  /** null on the issuer's no-op (nothing was bound under that method). */
  disowned: DisownedBinding | null;
}

export interface UpdateContactResult {
  user: User;
  passkeysRevoked: number;
  sessionsRevoked: number;
  /** One entry per disowned identity; `[]` (never null) when no reason was sent. */
  disowned: DisownedBinding[];
}

export interface HandBackResult {
  status: string;
  user_id: string;
  email: string;
}

export class DriftReviewsClient {
  constructor(private readonly http: HttpClient) {}

  list(tenantId: string, opts?: { userId?: string } & PageOpts): Paginated<DriftReview> {
    return paginate<DriftReview>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path: `/tenants/${encodeURIComponent(tenantId)}/contact-drift-reviews`,
        query: { user_id: opts?.userId, cursor: po.cursor, limit: po.limit ?? opts?.limit },
      });
      return readPage<DriftReview>(raw);
    });
  }

  async accept(tenantId: string, reviewId: string): Promise<DriftAcceptResult> {
    return this.http.request<DriftAcceptResult>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/contact-drift-reviews/${encodeURIComponent(reviewId)}/accept`,
    });
  }

  /**
   * SOFT reject (ADR-080 Part 3, default): dismiss the asserted identity
   * change, keep the account and its original provider binding intact, and
   * notify the original-email owner. Non-destructive. Use `rejectHard` for the
   * "this looks like a takeover" escalation that parks the account.
   */
  async reject(tenantId: string, reviewId: string): Promise<DriftRejectResult> {
    return this.http.request<DriftRejectResult>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/contact-drift-reviews/${encodeURIComponent(reviewId)}/reject`,
    });
  }

  /**
   * HARD reject (ADR-080 Part 3): park the account by severing its provider
   * binding, leaving it unmapped (NOT silently re-invited). Recovery is the
   * explicit hand-back flow (`users.handBack`). A deliberate, audited action.
   */
  async rejectHard(tenantId: string, reviewId: string): Promise<DriftRejectResult> {
    const raw = await this.http.request<DriftRejectResult & { passkeys_revoked?: number; sessions_revoked?: number }>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/contact-drift-reviews/${encodeURIComponent(reviewId)}/reject`,
      body: { hard: true },
    });
    return { ...raw, passkeysRevoked: raw.passkeys_revoked ?? 0, sessionsRevoked: raw.sessions_revoked ?? 0 };
  }
}

export interface ContactVerification {
  id: string;
  contact_id: string;
  user_id: string;
  method: string;
  provider_uid: string;
  state: string;
  created_at: number;
  expires_at?: number;
  /** Kind of the contact slot being taken up again. */
  contact_kind?: "email" | "phone" | "username";
  /** The contact's value, masked (`j***@example.com`). */
  contact_value_masked?: string;
  /** Display name of the account the slot belongs to; absent when it has none. */
  user_display_name?: string;
  /** The account's email, masked; absent when it has none. */
  user_email_masked?: string;
  /** What the identity provider asserted at the held sign-in. Every field is optional and masked. */
  asserted_identity?: AssertedIdentity;
  [k: string]: unknown;
}

/** The identity provider's assertion on a held sign-in (`ContactVerification.asserted_identity`). */
export interface AssertedIdentity {
  email_masked?: string;
  phone_masked?: string;
  display_name?: string;
}

export interface ContactVerificationResult {
  id: string;
  state: string;
}

export class ContactVerificationsClient {
  constructor(private readonly http: HttpClient) {}

  list(tenantId: string, opts?: { state?: string } & PageOpts): Paginated<ContactVerification> {
    return paginate<ContactVerification>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path: `/tenants/${encodeURIComponent(tenantId)}/contact-verifications`,
        query: { state: opts?.state, cursor: po.cursor, limit: po.limit ?? opts?.limit },
      });
      return readPage<ContactVerification>(raw);
    });
  }

  async approve(tenantId: string, verificationId: string): Promise<ContactVerificationResult> {
    return this.http.request<ContactVerificationResult>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/contact-verifications/${encodeURIComponent(verificationId)}/approve`,
    });
  }

  async reject(tenantId: string, verificationId: string): Promise<ContactVerificationResult> {
    return this.http.request<ContactVerificationResult>({
      method: "POST",
      path: `/tenants/${encodeURIComponent(tenantId)}/contact-verifications/${encodeURIComponent(verificationId)}/reject`,
    });
  }
}

export class TenantsClient {
  readonly invitations: InvitationsClient;
  readonly users: UsersClient;
  readonly driftReviews: DriftReviewsClient;
  readonly contactVerifications: ContactVerificationsClient;
  /** The organization's own workload links (SPEC §17.2). No released server has workload links yet. */
  readonly federationBindings: TenantFederationBindingsClient;
  /** Which directory opens an organization (SPEC §18). */
  readonly signIn: TenantSignInClient;

  constructor(private readonly http: HttpClient, private readonly realmId: string) {
    this.invitations = new InvitationsClient(http);
    this.users = new UsersClient(http);
    this.driftReviews = new DriftReviewsClient(http);
    this.contactVerifications = new ContactVerificationsClient(http);
    this.federationBindings = new TenantFederationBindingsClient(http);
    this.signIn = new TenantSignInClient(http);
  }

  list(opts?: PageOpts): Paginated<Tenant> {
    return paginate<Tenant>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path: "/tenants",
        query: { cursor: po.cursor, limit: po.limit ?? opts?.limit },
      });
      return readPage<Tenant>(raw);
    });
  }

  async get(id: string): Promise<Tenant> {
    return this.http.request<Tenant>({
      method: "GET",
      path: `/tenants/${encodeURIComponent(id)}`,
    });
  }

  async create(body: TenantCreate): Promise<Tenant> {
    // SPEC §6.1: realm is implicit (the API key's realm). Routes to
    // POST /platforms/{realmId}/tenants — the platform-token caller is
    // accepted via the service-JWT branch of requireTenantMaintenance.
    return this.http.request<Tenant>({
      method: "POST",
      path: `/platforms/${encodeURIComponent(this.realmId)}/tenants`,
      body: {
        id: body.id,
        display_name: body.displayName,
        signup_mode: body.signupMode,
        created_at: body.createdAt,
        owner: body.owner,
        ...rest(body, ["id", "displayName", "signupMode", "createdAt", "owner"]),
      },
    });
  }

  /**
   * Detach a tenant custom domain: `DELETE /platforms/{pid}/tenants/{tid}/domains/{domain}`.
   * Signs nobody out unless `opts.signOut` is set (ADR-049 amendment 2026-10-16);
   * `signOut: true` also ends every session of the tenant (lost or compromised
   * address). `?sign_out=true` is sent only when set.
   */
  async detachDomain(platformId: string, tenantId: string, domain: string, opts?: DetachOptions): Promise<void> {
    await this.http.request({
      method: "DELETE",
      path: `/platforms/${encodeURIComponent(platformId)}/tenants/${encodeURIComponent(tenantId)}/domains/${encodeURIComponent(domain)}`,
      ...(opts?.signOut === true ? { query: { sign_out: "true" } } : {}),
    });
  }

  async update(id: string, patch: TenantPatch): Promise<Tenant> {
    return this.http.request<Tenant>({
      method: "PATCH",
      path: `/tenants/${encodeURIComponent(id)}`,
      body: {
        display_name: patch.displayName,
        ...rest(patch, ["displayName"]),
      },
    });
  }

  async updateConfig(id: string, patch: TenantConfigPatch): Promise<Tenant> {
    return this.http.request<Tenant>({
      method: "PATCH",
      path: `/tenants/${encodeURIComponent(id)}/config`,
      body: patch,
    });
  }

  async delete(id: string): Promise<void> {
    await this.http.request({
      method: "DELETE",
      path: `/tenants/${encodeURIComponent(id)}`,
    });
  }

  /**
   * Reassign tenant ownership to `newOwnerUserId` — the ADR-076 direct
   * owner-pointer op (PUT /tenants/{id}/owner). The recipient must be an
   * active member of the tenant. `opts` is optional: omit for a plain
   * hand-over (outgoing owner demoted to the server default), or set
   * `outgoingOwnerRole` / `leaveEntirely` to control the outgoing owner's fate.
   */
  async transferOwner(id: string, newOwnerUserId: string, opts?: TransferOwnerOptions): Promise<Tenant> {
    const body: Record<string, unknown> = { owner_user_id: newOwnerUserId };
    if (opts?.outgoingOwnerRole !== undefined) body.outgoing_owner_role = opts.outgoingOwnerRole;
    if (opts?.leaveEntirely !== undefined) body.leave_entirely = opts.leaveEntirely;
    return this.http.request<Tenant>({
      method: "PUT",
      path: `/tenants/${encodeURIComponent(id)}/owner`,
      body,
    });
  }

  /**
   * Set a user's role within a tenant. Role name must exist in the
   * realm's role catalog (see RolesClient.create). Setting role=owner
   * is rejected — use transferOwner for the explicit handover.
   * Demoting the last owner returns RealmError(last_owner).
   *
   * Giving a service account with active workload links a role that confers authority answers
   * `409 service_account_has_links` with the number in `details.active_links`, and writes nothing.
   * Show the number to a person, then repeat with `confirmLinks: true` (SPEC §17.5). The SDK never
   * confirms by itself.
   *
   * Wraps PATCH /tenants/{id}/users/{uid}/role.
   * No released server has workload links yet.
   */
  async updateUserRole(
    tenantId: string,
    userId: string,
    role: string,
    opts?: { confirmLinks?: boolean },
  ): Promise<UpdateUserRoleResult> {
    return this.http.request<UpdateUserRoleResult>({
      method: "PATCH",
      path: `/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(userId)}/role`,
      query: { confirm_links: opts?.confirmLinks ? "true" : undefined },
      body: { role },
    });
  }
}

function rest<T extends Record<string, unknown>>(obj: T, omit: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!omit.includes(k) && v !== undefined) out[k] = v;
  }
  return out;
}
