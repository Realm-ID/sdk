/**
 * Rich `/me` profile + admin-flavored `/identity-providers` lookup.
 * Distinct from `realm.providers()` in `@realm-id/web`, which returns
 * the slimmer login-page shape.
 */

import type { HttpLike } from "./transport.js";
import type { ProfileResponse, PublicIdentityProviderResponse } from "./types.js";
import { paginate, readPage, type PageOpts, type Paginated } from "@realm-id/sdk";

/** One entry of `me.listContacts` (`GET /me/contacts`); wire names verbatim. */
export interface MyContact {
  /** The id `sendContactProof` / `confirmContactProof` take. */
  id: string;
  kind: "email" | "phone";
  value: string;
  verified: boolean;
  /** The membership the contact belongs to. */
  tenant_id: string;
}

/** `me.sendContactProof` result: the channel the provider accepted the code on. */
export interface ContactProofSent {
  delivered: string;
}

/** The proven contact returned by `me.confirmContactProof`. */
export interface ProvenContact {
  id: string;
  kind: string;
  value: string;
  verified: boolean;
  verifiedAt?: string;
}

/** One hit of `me.search` (SPEC §7.5); wire names verbatim. */
export interface MeSearchItem {
  kind: "platform" | "organization";
  id: string;
  display_name: string;
  /** Platforms only. */
  slug?: string;
  /** Organizations only. */
  tenant_code?: string;
  platform_id?: string;
  platform_display_name?: string;
  /** Organizations only: how the caller reaches it. */
  via?: "platform" | "membership";
}

/** `GET /me/search` answer: items in the issuer's order, not paginated. */
export interface MeSearchResponse {
  items: MeSearchItem[];
}

export class MeClient {
  /**
   * Cmd K search for any signed-in person — `GET /me/search` (SPEC §7.5). `q` goes as given (the
   * issuer trims it) and `opts.limit` only when set; the SDK sends no default and does not
   * re-sort: the items come back verbatim, in the issuer's order.
   */
  async search(q: string, opts?: { limit?: number }): Promise<MeSearchResponse> {
    const query: Record<string, string | number | undefined> = { q };
    if (opts?.limit !== undefined) query["limit"] = opts.limit;
    return this.http.request<MeSearchResponse>({ method: "GET", path: "/me/search", query });
  }

  /**
   * List the caller's own ACTIVE contacts — `GET /me/contacts`. Every `id` is one the proof
   * routes accept; a released contact is not listed. Returns the PAGER: `for await` walks every
   * page, `.page({cursor, limit})` gives one. 403 `permission_cap_exceeded` unless the caller is
   * a signed-in person.
   */
  listContacts(opts?: PageOpts): Paginated<MyContact> {
    return paginate<MyContact>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path: "/me/contacts",
        query: { cursor: po.cursor, limit: po.limit ?? opts?.limit },
      });
      return readPage<MyContact>(raw);
    });
  }

  /**
   * Send a code to one of the caller's OWN phones — `POST /me/contacts/{contactId}/proof`.
   * The send is inline, so the `200 {delivered}` proves the provider accepted it. Errors:
   * `contact_not_found`, `contact_already_verified`, `phone_otp_rate_limited`,
   * `delivery_unavailable` (503, `details.server_code`).
   */
  async sendContactProof(req: { contactId: string; deliveryMode: "sms" | "whatsapp" }): Promise<ContactProofSent> {
    const d = await this.http.request<{ delivered?: unknown }>({
      method: "POST",
      path: `/me/contacts/${encodeURIComponent(req.contactId)}/proof`,
      body: { delivery_mode: req.deliveryMode },
    });
    return { delivered: typeof d?.delivered === "string" ? d.delivered : "" };
  }

  /**
   * Redeem the code — `POST /me/contacts/{contactId}/proof/confirm`. Errors: `invalid_otp`,
   * `otp_expired`, `otp_locked`, `contact_not_found`, `contact_changed` (409; the code is spent).
   */
  async confirmContactProof(req: { contactId: string; code: string }): Promise<ProvenContact> {
    const d = await this.http.request<{
      id?: unknown; kind?: unknown; value?: unknown; verified?: unknown; verified_at?: unknown;
    }>({
      method: "POST",
      path: `/me/contacts/${encodeURIComponent(req.contactId)}/proof/confirm`,
      body: { code: req.code },
    });
    return {
      id: typeof d?.id === "string" ? d.id : req.contactId,
      kind: typeof d?.kind === "string" ? d.kind : "",
      value: typeof d?.value === "string" ? d.value : "",
      verified: d?.verified === true,
      ...(typeof d?.verified_at === "string" ? { verifiedAt: d.verified_at } : {}),
    };
  }

  constructor(private readonly http: HttpLike) {}

  async profile(): Promise<ProfileResponse> {
    return this.http.request<ProfileResponse>({
      method: "GET",
      path: "/me",
    });
  }

  async identityProviders(opts: { platform?: string } = {}): Promise<PublicIdentityProviderResponse> {
    return this.http.request<PublicIdentityProviderResponse>({
      method: "GET",
      path: "/identity-providers",
      query: { platform: opts.platform ?? "web" },
    });
  }
}
