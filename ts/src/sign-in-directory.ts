/**
 * Which company accounts open an organization, per domain (SPEC §18), over `/tenants/{id}/sign-in`.
 * Reached as `realm.tenants.signIn`. Every call acts as a person: use `realm.withUserToken(jwt)`.
 * Answers keep the wire's field names.
 * No released server has these routes yet: a call answers `not_found` until an issuer that has them is released.
 */

import type { LoginResponse } from "./auth.js";
import { RealmError } from "./errors.js";
import type { HttpClient, RequestOptions } from "./http.js";
import { paginate, readPage, type Paginated, type PageOpts } from "./pagination.js";

export interface SignInActor {
  id: string;
  name?: string;
}

/** `company`: any company account (Google or Microsoft). */
export type SignInAccounts = "company" | "google" | "microsoft";

/** Active people, each in exactly one bucket. `-1` means "could not count", never "none". */
export interface SignInMemberCounts {
  ready: number;
  other_account: number;
  not_known: number;
  outside_address: number;
  no_address: number;
  exceptions: number;
}

/** One domain the organization holds, with its choice (SPEC §18.1). */
export interface SignInDomain {
  domain: string;
  /** Proven or approved. */
  checked: boolean;
  /**
   * Absent without a choice: nobody is bound by the domain. Where choices can be made
   * (`available` is not empty) nobody joins by it either; elsewhere joining works as before. A
   * domain that has had a choice stays closed for joining.
   */
  accounts?: SignInAccounts;
  /** For `microsoft` only. */
  directory_id?: string;
  since?: string;
  /** Which choice ended, only for a domain without one. */
  ended?: { at: string; side: "organization" | "platform"; from: SignInAccounts };
  /** The numbers are absent for the platform's side. `-1` means "could not count", never "none". */
  people?: number;
  ready?: number;
  with_password?: number;
  to_clear?: number;
  people_only_here?: number;
}

/** The state of an organization (SPEC §18.1). `members` is absent for the platform's side. */
export interface SignInDomains {
  /** The choices that can be made here; empty: not available yet. */
  available: SignInAccounts[];
  /**
   * Firebase is switched on for people of this organization; sent only as `true`. There
   * `company` cannot tell a company account from a private Google account linked to a Firebase account.
   */
  firebase_sign_in?: boolean;
  domains: SignInDomain[];
  members?: SignInMemberCounts;
  /** Sent only as `false`: the platform took a choice away and the owner got no email. */
  owner_notified?: boolean;
}

/** What a choice would do (SPEC §18.1). `-1` means "could not count", never "none". */
export interface SignInPreview {
  domain: string;
  /** Absent for `none`, as are `ready`, `with_password` and `to_clear`. */
  accounts?: SignInAccounts;
  /** What the server looked up; hand it to `setDomain` as `directoryId`. */
  directory_id?: string;
  people: number;
  ready?: number;
  with_password?: number;
  to_clear?: number;
  /** People without an address in this domain who are ready now and would not be. */
  shut_out_elsewhere: number;
  /**
   * How many can still sign in another way after this choice; absent for `none`. Their names:
   * `membersWithOtherWays` with the same `domain` and `accounts`.
   */
  other_ways?: number;
  /** The caller's session would no longer open the organization. Sent only when true. */
  locks_you_out?: true;
  reason?: "locks_you_out" | "sign_in_again";
}

export interface SignInChoice {
  accounts: SignInAccounts;
  /** For `microsoft`: the ID the preview showed. The server only compares it. */
  directoryId?: string;
}

export interface SignInException {
  user_id: string;
  name?: string;
  added_at?: string;
  added_by?: SignInActor;
  /** What would open the organization for this person today. `null`: could not be read. */
  other_ways: string[] | null;
}

/** A person whose old sign-in may need clearing with `tenants.users.delinkContact`. */
export interface SignInMemberToClear {
  user_id: string;
  name?: string;
  contact_id: string;
  address: string;
  method: string;
  account: "other" | "not_known";
}

export interface SignInMemberOtherWay {
  user_id: string;
  name?: string;
  why: "exception" | "no_choice" | "outside_address" | "no_address";
  /** For `no_choice`. */
  domain?: string;
}

/** A person a choice would shut out elsewhere (`SignInPreview.shut_out_elsewhere`). */
export interface SignInMemberShutOut {
  user_id: string;
  name?: string;
  address: string;
}

export interface SignInMemberStanding {
  user_id: string;
  name?: string;
  standing: "exceptions" | "no_address" | "outside_address" | "ready" | "other_account" | "not_known";
  /** True for an own person without an exception. */
  covered: boolean;
}

/** `cleared`, or `nothing_to_clear` with no `providers`. */
export interface SignInOwnerLinkCleared {
  status: "cleared" | "nothing_to_clear";
  providers?: ("microsoft" | "google")[];
  /** Sent only as `false`: the owner got no email. */
  owner_notified?: boolean;
}

/**
 * Narrows a list of names to one domain. `accounts`, always together with `domain`, asks for the list
 * after that choice for the domain, before it is made.
 */
export type SignInMembersOpts = PageOpts & { domain?: string; accounts?: SignInAccounts };

/** A person of a domain without a fitting account. */
export interface SignInMemberNotReady {
  user_id: string;
  name?: string;
  /** One at this domain. */
  address: string;
  with_password: boolean;
  /** Sent only when true: this person goes on getting in. */
  exception?: true;
}

/**
 * Which company accounts open an organization, per domain (SPEC §18). No released server has these
 * routes yet.
 *
 * `setDomain` (except `company` for a domain without a choice), `removeChoice`, adding and removing
 * an exception, and clearing the owner's link need a signed-in person and a fresh second factor: the
 * first call answers `412 mfa_required` (`mfaChallenge()`); verify, take the new token and send the
 * same request again. The SDK does not run that loop.
 */
export class TenantSignInClient {
  constructor(private readonly http: HttpClient) {}

  private path(tenantId: string, rest: string): string {
    return `/tenants/${encodeURIComponent(tenantId)}/sign-in/${rest}`;
  }

  private domainPath(tenantId: string, domain: string): string {
    return this.path(tenantId, `domains/${encodeURIComponent(domain)}`);
  }

  /** One object: bare JSON, never under `{"data": …}`. */
  private one<T>(opts: RequestOptions): Promise<T> {
    return this.http.request<T>(opts);
  }

  private pager<T>(path: string, query: Record<string, string | undefined>, opts?: PageOpts): Paginated<T> {
    return paginate<T>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path,
        query: { ...query, cursor: po.cursor, limit: po.limit ?? opts?.limit },
      });
      return readPage<T>(raw);
    });
  }

  /** An answer without its lists is broken, never "nothing is chosen". */
  private async state(opts: RequestOptions): Promise<SignInDomains> {
    const out = await this.one<SignInDomains>(opts);
    if (!Array.isArray(out?.available) || !Array.isArray(out.domains)) {
      throw new RealmError({ code: "server_error", message: "sign-in domains answer without its lists" });
    }
    return out;
  }

  /** The organization's domains, their choices and the numbers. */
  domains(tenantId: string): Promise<SignInDomains> {
    return this.state({ method: "GET", path: this.path(tenantId, "domains") });
  }

  /** What a choice would do, before the yes; `none`: the choice taken away, or the domain removed. */
  async preview(tenantId: string, domain: string, accounts: SignInAccounts | "none"): Promise<SignInPreview> {
    const out = await this.one<SignInPreview>({
      method: "GET",
      path: `${this.domainPath(tenantId, domain)}/preview`,
      query: { accounts },
    });
    if (!out?.domain) {
      throw new RealmError({ code: "server_error", message: "sign-in preview answer without a domain" });
    }
    return out;
  }

  /** Makes or changes the choice of a domain. */
  setDomain(tenantId: string, domain: string, choice: SignInChoice): Promise<SignInDomains> {
    return this.state({
      method: "PUT",
      path: this.domainPath(tenantId, domain),
      body: { accounts: choice.accounts, ...(choice.directoryId ? { directory_id: choice.directoryId } : {}) },
    });
  }

  /** Takes the choice of a domain away. The domain itself stays. */
  removeChoice(tenantId: string, domain: string): Promise<SignInDomains> {
    return this.state({ method: "DELETE", path: this.domainPath(tenantId, domain) });
  }

  /**
   * The platform's way back for an owner whose directory itself is new (SPEC §18.2): clears the
   * owner's old link after the platform took the choice away. It names nobody. `409
   * owner_link_not_clearable` carries `details.reason`.
   */
  clearOwnerLink(tenantId: string): Promise<SignInOwnerLinkCleared> {
    return this.one({ method: "POST", path: this.path(tenantId, "owner-link/clear") });
  }

  exceptions(tenantId: string, opts?: PageOpts): Paginated<SignInException> {
    return this.pager(this.path(tenantId, "exceptions"), {}, opts);
  }

  addException(tenantId: string, userId: string): Promise<SignInException> {
    return this.one({ method: "POST", path: this.path(tenantId, "exceptions"), body: { user_id: userId } });
  }

  removeException(tenantId: string, userId: string): Promise<{ status: string }> {
    return this.one({ method: "DELETE", path: this.path(tenantId, `exceptions/${encodeURIComponent(userId)}`) });
  }

  membersToClear(tenantId: string, opts?: SignInMembersOpts): Paginated<SignInMemberToClear> {
    const query = { show: "to_clear", domain: opts?.domain, accounts: opts?.accounts };
    return this.pager(this.path(tenantId, "directory-members"), query, opts);
  }

  /** The people behind `people` minus `ready` of `domain`, as it is or after `opts.accounts`. */
  membersNotReady(
    tenantId: string,
    domain: string,
    opts?: PageOpts & { accounts?: SignInAccounts },
  ): Paginated<SignInMemberNotReady> {
    const query = { show: "not_ready", domain, accounts: opts?.accounts };
    return this.pager(this.path(tenantId, "directory-members"), query, opts);
  }

  membersWithOtherWays(tenantId: string, opts?: SignInMembersOpts): Paginated<SignInMemberOtherWay> {
    const query = { show: "other_ways", domain: opts?.domain, accounts: opts?.accounts };
    return this.pager(this.path(tenantId, "directory-members"), query, opts);
  }

  /** The people behind `SignInPreview.shut_out_elsewhere`: `domain` and `accounts` are the preview's. */
  membersShutOut(
    tenantId: string,
    domain: string,
    accounts: SignInAccounts | "none",
    opts?: PageOpts,
  ): Paginated<SignInMemberShutOut> {
    return this.pager(this.path(tenantId, "directory-members"), { show: "shut_out", domain, accounts }, opts);
  }

  /** Where one person stands; `undefined` when the answer holds no item. */
  async member(tenantId: string, userId: string): Promise<SignInMemberStanding | undefined> {
    const page = await this.pager<SignInMemberStanding>(this.path(tenantId, "directory-members"), { user_id: userId }).page();
    return page.items[0];
  }
}

/** The company accounts a marked organization accepts. `provider` is absent for any company account. */
export interface TenantDirectory {
  provider?: string;
  domain: string;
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
 * `403 directory_sign_in_required` (SPEC §18.3). The session is not ended: take the organization
 * off it and offer the others.
 */
export class DirectorySignInRequiredError extends RealmError {
  /**
   * Set when a sign-in itself threw this (the person's only, or the pinned, organization): the
   * session the issuer created. Another organization of it can still be opened.
   */
  get session(): LoginResponse | undefined { return this.#session; }
  set session(s: LoginResponse | undefined) { this.#session = s; }
  /** Private: it holds live tokens, so no log or serialisation of the error may reach it. */
  #session?: LoginResponse;
  constructor(o: { message: string; httpStatus?: number; details?: Record<string, unknown>; retryAfterSeconds?: number }) {
    super({ code: "directory_sign_in_required", ...o });
    this.name = "DirectorySignInRequiredError";
  }
  private str(key: string): string {
    const v = this.details?.[key];
    return typeof v === "string" ? v : "";
  }
  get tenantId(): string { return this.str("tenant_id"); }
  /** `undefined`: a Google or a Microsoft company account of `domain` will both do. */
  get provider(): string | undefined { return this.str("provider") || undefined; }
  get domain(): string { return this.str("domain"); }
}
