/**
 * Membership self-service — `realm.me.*` (ADR-092 D5). Settle the
 * single-tenant picker, decline an invitation, leave an org.
 *
 * Every route here is authorized by the END USER, never by the platform
 * credential alone: the subject is whoever the session says it is, so no path
 * parameter names someone else. ONE auth form (R60, the escort form): the realm's
 * platform token is the bearer and the user's *verified* access JWT rides as
 * `X-User-Token` (`userToken`, or `realm.withUserToken(jwt)`). There is no mode
 * that puts a user token in the bearer slot. A BARE user id is NOT an identity,
 * and a call with no actor is refused locally as `ActorRequiredError` (R61).
 */

import type { HttpClient } from "./http.js";
import { unwrapData } from "./envelope.js";
import { sessionIds } from "./auth.js";
import { paginate, readPage, type PageOpts, type Paginated } from "./pagination.js";
import { PasskeysClient } from "./passkeys.js";

/** The end-user credential every `realm.me.*` call needs. */
export interface MeAuth {
  /**
   * The user's verified access JWT, forwarded as `X-User-Token` (R60). Omit it when the realm was
   * derived with `realm.withUserToken(jwt)`; with neither, the call is refused locally as
   * `ActorRequiredError` and nothing is sent (R61).
   */
  userToken?: string;
}

/** Settles the ADR-092 D5 picker. `tenantId` is the membership to KEEP. */
export interface TenantChoiceRequest extends MeAuth {
  tenantId: string;
}

export interface TenantChoiceResult {
  tenantId: string;
  /** Always `"chosen"`. */
  status: string;
  /**
   * How many memberships were given up. They are SUSPENDED, not deleted (a
   * login-time picker should not be the most destructive operation in the
   * product), so an admin can restore one and the user can still `leave()`
   * deliberately.
   */
  released: number;
}

/** Names one of the caller's own memberships by tenant id. */
export interface MembershipRequest extends MeAuth {
  tenantId: string;
}

/** Outcome of `acceptInvitation` (`"accepted"`), `rejectInvitation`
 * (`"rejected"`) or `leave` (`"left"`). */
export interface MembershipResult {
  tenantId: string;
  status: string;
}

interface RawMembershipResult {
  tenant_id?: string;
  status?: string;
  released?: number;
}

/** Input to `me.setPassword` (`PUT /me/password`, ADR-104). */
export interface SetPasswordRequest extends MeAuth {
  /** Required when a password already exists; omit (or leave empty) on a first set. */
  currentPassword?: string;
  newPassword: string;
}

/**
 * Result of `me.setPassword`. `revokedSids` (ADR-104 R-e) are the sessions the
 * issuer ended across the person's whole identity in the realm, never the
 * calling session; the SDK has already written each into the session store.
 */
export interface PasswordSet {
  status: string;
  revokedSids: string[];
}

/**
 * One entry of `me.listContacts` (`GET /me/contacts`). Fields mirror the wire
 * verbatim (snake_case, no mapping): the issuer sends exactly these five.
 */
export interface MyContact {
  /** The id `sendContactProof` / `confirmContactProof` take. */
  id: string;
  kind: "email" | "phone";
  value: string;
  verified: boolean;
  /** The membership the contact belongs to. */
  tenant_id: string;
}

/** Input to `me.sendContactProof` (`POST /me/contacts/{contact_id}/proof`, ADR-116 third amendment). */
export interface SendContactProofRequest extends MeAuth {
  contactId: string;
  /** No fallback between channels. */
  deliveryMode: "sms" | "whatsapp";
}

/** `me.sendContactProof` result: the channel the provider accepted the code on. */
export interface ContactProofSent {
  delivered: string;
}

/** Input to `me.confirmContactProof`. */
export interface ConfirmContactProofRequest extends MeAuth {
  contactId: string;
  code: string;
}

/** The proven contact returned by `me.confirmContactProof`. */
export interface ProvenContact {
  id: string;
  kind: string;
  value: string;
  verified: boolean;
  verifiedAt?: string;
}

export class MeClient {
  /** The caller's own passkey self-service (SPEC §16.3). */
  readonly passkeys: PasskeysClient;

  /** `revoke` writes session ids into the realm's session store (ADR-104 R-e); wired by `createRealm`. */
  constructor(
    private readonly http: HttpClient,
    private readonly revoke?: (sids: string[]) => Promise<void>,
  ) {
    this.passkeys = new PasskeysClient(http);
  }

  /**
   * Sets or changes the signed-in member's own password — `PUT /me/password`
   * (ADR-104 R7e). Both lanes apply, as on every `realm.me` call.
   *
   * A success ends every OTHER session of the person in the realm and keeps the
   * caller's; the response's `revoked_sids` are written into the session store
   * before this resolves, so a local verify refuses those tokens (a store write
   * error is logged, never thrown, as in `logout`). Errors arrive typed by the
   * SDK's usual mapping: `current_password_required`, `password_too_short` /
   * `password_too_long` (via `details.server_code`), `invalid_credentials`
   * (wrong current password) and `verified_email_required` (409). The SDK does
   * not pre-validate lengths. Both passwords are secrets and are never logged.
   */
  async setPassword(req: SetPasswordRequest): Promise<PasswordSet> {
    const raw = await this.http.request<unknown>({
      method: "PUT",
      path: "/me/password",
      body: {
        new_password: req.newPassword,
        ...(req.currentPassword ? { current_password: req.currentPassword } : {}),
      },
      ...this.authOf(req),
    });
    const d = unwrapData<{ status?: unknown; revoked_sids?: unknown }>(raw) ?? {};
    const revokedSids = sessionIds(d.revoked_sids);
    await this.revoke?.(revokedSids);
    return { status: typeof d.status === "string" ? d.status : "", revokedSids };
  }

  /**
   * Lists the caller's own ACTIVE contacts — `GET /me/contacts`. Every `id` is one
   * the proof routes accept; a released contact is not listed. Returns the PAGER:
   * `for await` walks every page (following `next_cursor`), `.page({cursor, limit})`
   * gives exactly one. Refused with 403 `permission_cap_exceeded` for anything but a
   * signed-in person (an API-key session, a bare platform bearer).
   */
  listContacts(auth: MeAuth, opts?: PageOpts): Paginated<MyContact> {
    return paginate<MyContact>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path: "/me/contacts",
        query: { cursor: po.cursor, limit: po.limit ?? opts?.limit },
        ...this.authOf(auth),
      });
      return readPage<MyContact>(raw);
    });
  }

  /**
   * Sends a code to one of the caller's OWN phones to prove it —
   * `POST /me/contacts/{contactId}/proof` (R7). The send is inline, so the `200`
   * proves the provider accepted it. Only the holder may prove: an admin acting
   * for the person gets `contact_not_found`. Errors: `contact_not_found`,
   * `contact_already_verified` (nothing sent), `phone_otp_rate_limited`
   * (see `retryAfterSeconds`), `delivery_unavailable` (503, via
   * `details.server_code`), 403 `permission_cap_exceeded` (not a signed-in person).
   */
  async sendContactProof(req: SendContactProofRequest): Promise<ContactProofSent> {
    const raw = await this.http.request<unknown>({
      method: "POST",
      path: `/me/contacts/${encodeURIComponent(req.contactId)}/proof`,
      body: { delivery_mode: req.deliveryMode },
      ...this.authOf(req),
    });
    const d = unwrapData<{ delivered?: unknown }>(raw) ?? {};
    return { delivered: typeof d.delivered === "string" ? d.delivered : "" };
  }

  /**
   * Redeems the code — `POST /me/contacts/{contactId}/proof/confirm`. Sets
   * `verified_at`; a pending `supersedes` swap settles. Errors: `invalid_otp`
   * (401, incl. a code minted for another contact), `otp_expired` (410),
   * `otp_locked` (429), `contact_not_found`, `contact_changed` (409: released or
   * replaced after the send; the code is spent).
   */
  async confirmContactProof(req: ConfirmContactProofRequest): Promise<ProvenContact> {
    const raw = await this.http.request<unknown>({
      method: "POST",
      path: `/me/contacts/${encodeURIComponent(req.contactId)}/proof/confirm`,
      body: { code: req.code },
      ...this.authOf(req),
    });
    const d = unwrapData<{ id?: unknown; kind?: unknown; value?: unknown; verified?: unknown; verified_at?: unknown }>(raw) ?? {};
    return {
      id: typeof d.id === "string" ? d.id : req.contactId,
      kind: typeof d.kind === "string" ? d.kind : "",
      value: typeof d.value === "string" ? d.value : "",
      verified: d.verified === true,
      ...(typeof d.verified_at === "string" ? { verifiedAt: d.verified_at } : {}),
    };
  }

  /** The actor of a call (R60): the per-call `userToken`, else the realm's `withUserToken`; neither is refused locally (R61). */
  private authOf(a: MeAuth): { requireActor: true; headers?: Record<string, string> } {
    if (a.userToken) return { requireActor: true, headers: { "X-User-Token": a.userToken } };
    return { requireActor: true };
  }

  /**
   * Answers the picker raised by `LoginResponse.tenantChoiceRequired` —
   * `POST /me/tenant-choice`. Keeps `tenantId`, gives up the caller's other
   * memberships in that realm.
   *
   * An OWNED organization cannot be given up: `tenants.owner_user_id` is NOT
   * NULL, so releasing the owner's membership would strand it. The server
   * refuses with `owner_cannot_be_revoked` (409) BEFORE mutating anything, so
   * a rejected choice never leaves the caller half-reconciled; ownership must
   * be transferred (ADR-076) first. `single_tenant_not_required` (409) means
   * the realm does not require single-tenant membership — nothing to settle.
   */
  async chooseTenant(req: TenantChoiceRequest): Promise<TenantChoiceResult> {
    const raw = await this.http.request<RawMembershipResult>({
      method: "POST",
      path: "/me/tenant-choice",
      body: { tenant_id: req.tenantId },
      ...this.authOf(req),
    });
    return {
      tenantId: raw?.tenant_id ?? req.tenantId,
      status: raw?.status ?? "",
      released: raw?.released ?? 0,
    };
  }

  /**
   * Accepts a PENDING invitation — `POST /me/invitations/{tenantId}/accept`.
   *
   * The mirror of `rejectInvitation`, and the reason both exist: a realm on
   * `invitation_acceptance: "explicit"` (ADR-095 D2) no longer activates an
   * invitation implicitly at login, so a decline path with no matching accept
   * path would leave an invitee able to say no and unable to say yes.
   *
   * On a realm using the default `"auto"` mode this still works — it settles a
   * row the invitee's next sign-in would have settled anyway. Only an offer can
   * be accepted: an already-active membership answers `not_invited` (409), and
   * an invitation already answered, revoked or expired answers `not_pending`.
   */
  async acceptInvitation(req: MembershipRequest): Promise<MembershipResult> {
    return this.membershipOp(req, `/me/invitations/${encodeURIComponent(req.tenantId)}/accept`);
  }

  /**
   * Declines a PENDING invitation — `POST /me/invitations/{tenantId}/reject`.
   *
   * Only an offer can be declined: an active member wanting out uses `leave()`
   * instead, and the server keeps the two apart with `not_invited` /
   * `not_pending` (409). The outcome is recorded rather than deleted, and the
   * live-invite unique index is partial, so the tenant MAY invite the same
   * person again later. A 404 deliberately does not distinguish "no such
   * tenant" from "not yours" — that difference would be an existence oracle
   * for tenant ids. `invitations_unavailable` (501) means the issuer runs
   * without an invitation-lifecycle store.
   */
  async rejectInvitation(req: MembershipRequest): Promise<MembershipResult> {
    return this.membershipOp(req, `/me/invitations/${encodeURIComponent(req.tenantId)}/reject`);
  }

  /**
   * Ends the caller's own membership of a tenant —
   * `POST /me/memberships/{tenantId}/leave`. This is the recovery path out of
   * a picker-induced suspension, which is why it is authorized by the caller's
   * realm session rather than a session in the tenant being left: requiring
   * the latter would demand the very access this recovers from.
   *
   * Sessions for that membership are revoked, so leaving is not cosmetic for a
   * token TTL. The tenant's OWNER is refused with `owner_cannot_leave` (409 —
   * transfer ownership first, ADR-076); an already-ended membership answers
   * `already_left` (409).
   */
  async leave(req: MembershipRequest): Promise<MembershipResult> {
    return this.membershipOp(req, `/me/memberships/${encodeURIComponent(req.tenantId)}/leave`);
  }

  /** The two no-body `{tenant_id, status}` routes. */
  private async membershipOp(req: MembershipRequest, path: string): Promise<MembershipResult> {
    const raw = await this.http.request<RawMembershipResult>({
      method: "POST",
      path,
      ...this.authOf(req),
    });
    return { tenantId: raw?.tenant_id ?? req.tenantId, status: raw?.status ?? "" };
  }
}
