/**
 * What `<WhoCanOpen/>` calls (SPEC §18.1 and §18.2), written as the shapes it needs, so that this package
 * takes no dependency on the admin SDK. `admin.tenants.signIn` of `@realm-id/web-admin` satisfies
 * {@link WhoCanOpenClient}; `admin.tenants.users` satisfies {@link WhoCanOpenUsers}.
 */

export type WhoCanOpenAccounts = "company" | "google" | "microsoft";

export interface WhoCanOpenDomain {
  domain: string;
  checked: boolean;
  accounts?: WhoCanOpenAccounts;
  directory_id?: string;
  since?: string;
  ended?: { at: string; side: "organization" | "platform"; from: WhoCanOpenAccounts };
  people?: number;
  ready?: number;
  with_password?: number;
  to_clear?: number;
  people_only_here?: number;
}

export interface WhoCanOpenState {
  available: WhoCanOpenAccounts[];
  domains: WhoCanOpenDomain[];
  members?: {
    ready: number;
    other_account: number;
    not_known: number;
    outside_address: number;
    no_address: number;
    exceptions: number;
  };
  owner_notified?: boolean;
  /** Firebase is switched on for people of this organization; sent only as `true`. */
  firebase_sign_in?: boolean;
}

export interface WhoCanOpenPreview {
  domain: string;
  accounts?: WhoCanOpenAccounts;
  directory_id?: string;
  people: number;
  ready?: number;
  with_password?: number;
  to_clear?: number;
  shut_out_elsewhere: number;
  /** How many can still sign in another way after this choice; absent for `none`. */
  other_ways?: number;
  locks_you_out?: true;
  reason?: "locks_you_out" | "sign_in_again";
}

export interface WhoCanOpenException {
  user_id: string;
  name?: string;
  other_ways: string[] | null;
}

export interface WhoCanOpenToClear {
  user_id: string;
  name?: string;
  contact_id: string;
  address: string;
  method: string;
  account: "other" | "not_known";
}

export interface WhoCanOpenOtherWay {
  user_id: string;
  name?: string;
  why: "exception" | "no_choice" | "outside_address" | "no_address";
  domain?: string;
}

export interface WhoCanOpenNotReady {
  user_id: string;
  name?: string;
  address: string;
  with_password: boolean;
  exception?: true;
}

export interface WhoCanOpenShutOut {
  user_id: string;
  name?: string;
  address: string;
}

export interface WhoCanOpenClient {
  domains(tenantId: string): Promise<WhoCanOpenState>;
  preview(tenantId: string, domain: string, accounts: WhoCanOpenAccounts | "none"): Promise<WhoCanOpenPreview>;
  setDomain(tenantId: string, domain: string, choice: { accounts: WhoCanOpenAccounts; directoryId?: string }): Promise<WhoCanOpenState>;
  removeChoice(tenantId: string, domain: string): Promise<WhoCanOpenState>;
  exceptions(tenantId: string): AsyncIterable<WhoCanOpenException>;
  addException(tenantId: string, userId: string): Promise<unknown>;
  removeException(tenantId: string, userId: string): Promise<unknown>;
  membersToClear(tenantId: string, opts?: { domain?: string; accounts?: WhoCanOpenAccounts }): AsyncIterable<WhoCanOpenToClear>;
  membersWithOtherWays(tenantId: string, opts?: { domain?: string; accounts?: WhoCanOpenAccounts }): AsyncIterable<WhoCanOpenOtherWay>;
  membersNotReady(tenantId: string, domain: string, opts?: { accounts?: WhoCanOpenAccounts }): AsyncIterable<WhoCanOpenNotReady>;
  membersShutOut(tenantId: string, domain: string, accounts: WhoCanOpenAccounts | "none"): AsyncIterable<WhoCanOpenShutOut>;
  clearOwnerLink(tenantId: string): Promise<{ status: "cleared" | "nothing_to_clear"; owner_notified?: boolean }>;
}

/** Clearing one member's old provider link. */
export interface WhoCanOpenUsers {
  delinkContact(tenantId: string, userId: string, contactId: string, opts: { reason: string; method: string }): Promise<unknown>;
}
