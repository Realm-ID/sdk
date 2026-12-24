/**
 * Which directory opens an organization (SPEC §18), over `/tenants/{id}/sign-in`.
 * Reached as `realm.tenants.signIn`. Every call acts as a person: use `realm.withUserToken(jwt)`.
 * Answers keep the wire's field names.
 * No server has these routes yet: a call answers `not_found` until an issuer that has them is released.
 */

import type { LoginResponse } from "./auth.js";
import { RealmError } from "./errors.js";
import type { HttpClient, RequestOptions } from "./http.js";
import { paginate, readPage, type Paginated, type PageOpts } from "./pagination.js";

export interface SignInActor {
  id: string;
  name?: string;
}

export interface SignInDirectory {
  id: string;
  provider: "microsoft" | "google";
  /** The value the rule compares: Microsoft's directory ID, or Google's `hd`. */
  directory_id: string;
  domain: string;
  added_at?: string;
  /** Absent for the platform's side. */
  added_by?: SignInActor;
}

export interface SignInOwnDirectory {
  provider?: string;
  directory_id?: string;
  domain?: string;
  /** Whether `addDirectory` would be accepted now, before the fresh code. */
  can_add: boolean;
  /** Only when `can_add` is false. The set of values may grow. */
  reason?: string;
}

/** Active people, each in exactly one bucket. `-1` means "could not count", never "none". */
export interface SignInMemberCounts {
  ready: number;
  other_account: number;
  not_known: number;
  outside_address: number;
  no_address: number;
  exceptions: number;
}

export interface SignInDomainCount {
  domain: string;
  checked: boolean;
  /** Whether the rule covers the domain. Absent while the rule is off. */
  included?: boolean;
  /** `-1` when unknown. */
  people_only_here: number;
  /** What `includeDomain` would do: only while the rule is on, for a checked domain not included. */
  waiting?: SignInDomainWaiting;
}

/** The people a domain would bring under the rule. `-1` means "could not count", never "none". */
export interface SignInDomainWaiting {
  people: number;
  ready: number;
  with_password: number;
  to_clear: number;
  /** The caller is one of `people` and this session would no longer get in. Sent only when true. */
  locks_you_out?: true;
}

/** The state the three directory routes answer (SPEC §18). Empty `items` means the rule is off. */
export interface SignInDirectories {
  items: SignInDirectory[];
  /** Absent for the platform's side, as are `members` and `domains`. */
  yours?: SignInOwnDirectory;
  accepted_domains: string[];
  members?: SignInMemberCounts;
  domains?: SignInDomainCount[];
  last_removed?: { at: string; side: "organization" | "platform" };
  /** Sent only as `false`: the platform turned the rule off and the owner got no email. */
  owner_notified?: boolean;
}

export interface SignInDirectoryRequest {
  provider: "microsoft" | "google";
  directoryId: string;
  /** The further checked domains the page showed. The directory's own domain is always included. */
  includeDomains?: string[];
}

export interface SignInException {
  user_id: string;
  name?: string;
  added_at?: string;
  added_by?: SignInActor;
  /** What would open the organization for this person today. `null`: could not be read. */
  other_ways: string[] | null;
}

/** An own person whose old sign-in may need clearing with `tenants.users.delinkContact`. */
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
  why: "outside_address" | "not_included" | "unchecked_domain" | "no_address" | "exception";
  /** For `not_included` and `unchecked_domain` only. */
  domain?: string;
}

export interface SignInMemberStanding {
  user_id: string;
  name?: string;
  standing: "exceptions" | "no_address" | "outside_address" | "ready" | "other_account" | "not_known";
  /** True for an own person without an exception. */
  covered: boolean;
}

/** `cleared`, or `nothing_to_clear` with no `provider`. */
export interface SignInOwnerLinkCleared {
  status: "cleared" | "nothing_to_clear";
  provider?: "microsoft" | "google";
  /** Sent only as `false`: the owner got no email. */
  owner_notified?: boolean;
}

/**
 * No server has these routes yet (SPEC §18).
 *
 * Adding and removing a directory or an exception, including a domain, and clearing the owner's link, needs a signed-in person and a fresh second
 * factor: the first call answers `412 mfa_required` (`mfaChallenge()`); verify, take the new token
 * and send the same request again. The SDK does not run that loop.
 */
export class TenantSignInClient {
  constructor(private readonly http: HttpClient) {}

  private path(tenantId: string, rest: string): string {
    return `/tenants/${encodeURIComponent(tenantId)}/sign-in/${rest}`;
  }

  /** One object: bare JSON, never under `{"data": …}`. */
  private one<T>(opts: RequestOptions): Promise<T> {
    return this.http.request<T>(opts);
  }

  private pager<T>(path: string, query: Record<string, string>, opts?: PageOpts): Paginated<T> {
    return paginate<T>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path,
        query: { ...query, cursor: po.cursor, limit: po.limit ?? opts?.limit },
      });
      return readPage<T>(raw);
    });
  }

  /** A state without `items` is a broken answer, never "the rule is off". */
  private async state(opts: RequestOptions): Promise<SignInDirectories> {
    const out = await this.one<SignInDirectories>(opts);
    if (!Array.isArray(out?.items)) {
      throw new RealmError({ code: "server_error", message: "sign-in directory answer without items" });
    }
    return out;
  }

  directories(tenantId: string): Promise<SignInDirectories> {
    return this.state({ method: "GET", path: this.path(tenantId, "directories") });
  }

  /** Turns the rule on with the directory of the caller's own session. */
  addDirectory(tenantId: string, req: SignInDirectoryRequest): Promise<SignInDirectories> {
    return this.state({
      method: "POST",
      path: this.path(tenantId, "directories"),
      body: {
        provider: req.provider,
        directory_id: req.directoryId,
        ...(req.includeDomains?.length ? { include_domains: req.includeDomains } : {}),
      },
    });
  }

  /**
   * Brings one checked domain under the rule that is on (SPEC §18). `409 domain_not_includable`
   * carries `details.domain` and `details.reason`.
   */
  includeDomain(tenantId: string, directoryId: string, domain: string): Promise<SignInDirectories> {
    return this.state({
      method: "POST",
      path: this.path(tenantId, `directories/${encodeURIComponent(directoryId)}/domains`),
      body: { domain },
    });
  }

  /** Turns the rule off. `directoryId` is the item's `id`. */
  removeDirectory(tenantId: string, directoryId: string): Promise<SignInDirectories> {
    return this.state({ method: "DELETE", path: this.path(tenantId, `directories/${encodeURIComponent(directoryId)}`) });
  }

  /**
   * The platform's way back for an owner whose directory itself is new (SPEC §18): clears the
   * owner's old link after the platform turned the rule off. It names nobody. `409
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

  membersToClear(tenantId: string, opts?: PageOpts): Paginated<SignInMemberToClear> {
    return this.pager(this.path(tenantId, "directory-members"), { show: "to_clear" }, opts);
  }

  membersWithOtherWays(tenantId: string, opts?: PageOpts): Paginated<SignInMemberOtherWay> {
    return this.pager(this.path(tenantId, "directory-members"), { show: "other_ways" }, opts);
  }

  /** Where one person stands; `undefined` when the answer holds no item. */
  async member(tenantId: string, userId: string): Promise<SignInMemberStanding | undefined> {
    const page = await this.pager<SignInMemberStanding>(this.path(tenantId, "directory-members"), { user_id: userId }).page();
    return page.items[0];
  }
}

/** The directory a marked organization accepts. */
export interface TenantDirectory {
  provider: string;
  domain: string;
}

/** An organization a sign-in did not open (SPEC §18.3). */
export interface NotOpenedTenant {
  tenantId: string;
  displayName?: string;
  /** `directory_sign_in_required` or `contact_admin_required`; the latter has no provider or domain. */
  code: string;
  provider?: string;
  domain?: string;
}

/**
 * `403 directory_sign_in_required` (SPEC §18.2). The session is not ended: take the organization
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
  get provider(): string { return this.str("provider"); }
  get domain(): string { return this.str("domain"); }
}
