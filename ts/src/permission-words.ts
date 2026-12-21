/**
 * SPEC §6.3 "Permission words": the ADR-074 catalog in plain words. PRESENTATION only: it never
 * decides whether a key exists (the served catalog does), and a key it does not know is returned
 * raw and flagged. The copy is a DRAFT for the owner; the drift tests pin structure, not wording.
 */

export interface PermissionGroup {
  /** Stable id, e.g. "people". */
  id: string;
  /** A heading for checklists and the Details view. */
  title: string;
  /** Catalog keys in this group, in table order. */
  keys: readonly string[];
  /** The phrase when the role holds EVERY key of the group. */
  full: string;
  /** The phrase when it holds every READ key and no other; absent for a one-key group. */
  view?: string;
}

export interface PermissionPhrase {
  text: string;
  keys: string[];
  /** True for a key this table has no words for: `text` is the key verbatim. */
  unknown?: true;
}

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  {
    id: "people",
    title: "Members and invitations",
    keys: ["users:read", "users:manage", "invitations:read", "invitations:manage"],
    full: "Manage members and invitations",
    view: "See members and invitations",
  },
  {
    id: "sessions",
    title: "Sessions",
    keys: ["sessions:revoke"],
    full: "Sign members out of their sessions",
  },
  {
    id: "roles",
    title: "Roles",
    keys: ["roles:read"],
    full: "See roles and what they allow",
  },
  {
    id: "organizations",
    title: "Organizations",
    keys: ["tenants:read", "tenants:manage", "tenants:maintain"],
    full: "Create, change and maintain organizations",
    view: "See organizations",
  },
  {
    id: "platform_api_keys",
    title: "The platform's API keys",
    keys: ["platform_api_keys:read", "platform_api_keys:manage"],
    full: "Manage the platform's API keys",
    view: "See the platform's API keys",
  },
  {
    id: "user_api_keys",
    title: "Members' API keys",
    keys: ["user_api_keys:read", "user_api_keys:manage"],
    full: "See and revoke members' API keys",
    view: "See members' API keys",
  },
  {
    id: "service_accounts",
    title: "Bots (service accounts)",
    keys: ["service_accounts:read", "service_accounts:manage"],
    full: "Manage bots (service accounts)",
    view: "See bots (service accounts)",
  },
  {
    id: "sign_in",
    title: "Sign-in providers and apps",
    keys: ["identity_providers:read", "identity_providers:manage", "sources:read", "sources:manage"],
    full: "Manage sign-in providers and apps",
    view: "See sign-in providers and apps",
  },
  {
    id: "domains",
    title: "Domains",
    keys: ["domains:read", "domains:manage"],
    full: "Claim and verify domains",
    view: "See domains",
  },
  {
    id: "integrations",
    title: "Integrations",
    keys: ["integrations:read", "integrations:manage", "org_grants:read", "org_grants:manage"],
    full: "Publish and install integrations",
    view: "See integrations",
  },
  {
    id: "federation",
    title: "Federation bindings",
    keys: ["federation:read", "federation:manage"],
    full: "Manage federation bindings",
    view: "See federation bindings",
  },
  {
    id: "signing_keys",
    title: "Signing keys",
    keys: ["signing_keys:read", "signing_keys:rotate"],
    full: "See and rotate signing keys",
    view: "See signing keys",
  },
  {
    id: "settings",
    title: "Platform settings",
    keys: ["platform:config"],
    full: "Change platform settings",
  },
  {
    id: "audit",
    title: "Audit log",
    keys: ["audit:read"],
    full: "Read the audit log",
  },
  {
    id: "otp",
    title: "One-time passcodes",
    keys: ["otp:read"],
    full: "See one-time passcodes",
  },
];

export const PERMISSION_WORDS: Readonly<Record<string, { group: string; sentence: string }>> = {
  "users:read": { group: "people", sentence: "See members" },
  "users:manage": { group: "people", sentence: "Change members' roles, status and contacts" },
  "invitations:read": { group: "people", sentence: "See invitations" },
  "invitations:manage": { group: "people", sentence: "Send and revoke invitations" },
  "sessions:revoke": { group: "sessions", sentence: "Sign members out of their sessions" },
  "roles:read": { group: "roles", sentence: "See roles and what they allow" },
  "tenants:read": { group: "organizations", sentence: "See organizations" },
  "tenants:manage": { group: "organizations", sentence: "Create and change organizations" },
  "tenants:maintain": { group: "organizations", sentence: "Maintain organizations (held by the owner only)" },
  "platform_api_keys:read": { group: "platform_api_keys", sentence: "See the platform's API keys" },
  "platform_api_keys:manage": { group: "platform_api_keys", sentence: "Create and revoke the platform's API keys" },
  "user_api_keys:read": { group: "user_api_keys", sentence: "See members' API keys" },
  "user_api_keys:manage": { group: "user_api_keys", sentence: "Revoke members' API keys" },
  "service_accounts:read": { group: "service_accounts", sentence: "See bots (service accounts)" },
  "service_accounts:manage": { group: "service_accounts", sentence: "Create, change and remove bots (service accounts)" },
  "identity_providers:read": { group: "sign_in", sentence: "See sign-in providers" },
  "identity_providers:manage": { group: "sign_in", sentence: "Set up sign-in providers" },
  "sources:read": { group: "sign_in", sentence: "See apps and sources" },
  "sources:manage": { group: "sign_in", sentence: "Register and change apps and sources" },
  "domains:read": { group: "domains", sentence: "See domains" },
  "domains:manage": { group: "domains", sentence: "Claim, verify and remove domains" },
  "integrations:read": { group: "integrations", sentence: "See the integrations this platform publishes" },
  "integrations:manage": { group: "integrations", sentence: "Publish and change integrations" },
  "org_grants:read": { group: "integrations", sentence: "See which integrations can reach an organization" },
  "org_grants:manage": { group: "integrations", sentence: "Install and remove integrations in an organization" },
  "federation:read": { group: "federation", sentence: "See federation bindings" },
  "federation:manage": { group: "federation", sentence: "Manage federation bindings" },
  "signing_keys:read": { group: "signing_keys", sentence: "See signing keys" },
  "signing_keys:rotate": { group: "signing_keys", sentence: "Rotate signing keys" },
  "platform:config": { group: "settings", sentence: "Change platform settings" },
  "audit:read": { group: "audit", sentence: "Read the audit log" },
  "otp:read": { group: "otp", sentence: "See one-time passcodes" },
};

const GROUP_OF = new Map<string, PermissionGroup>();
for (const g of PERMISSION_GROUPS) for (const k of g.keys) GROUP_OF.set(k, g);

/** The sentence for one key, or the key itself when it has none. */
export function permissionSentence(key: string): string {
  return Object.prototype.hasOwnProperty.call(PERMISSION_WORDS, key) ? PERMISSION_WORDS[key]!.sentence : key;
}

/**
 * Words a permission list (SPEC §6.3). Keys are used exactly as given; a duplicate counts once.
 * Per group, in PERMISSION_GROUPS order: every key held gives `full`; every READ key and nothing
 * else gives `view`; otherwise one sentence per held key. Unknown keys follow, raw, in input
 * order. Nothing is dropped: the union of the phrases' keys is the de-duplicated input.
 */
export function describePermissions(keys: readonly string[]): PermissionPhrase[] {
  const held = new Set(keys);
  const out: PermissionPhrase[] = [];
  for (const g of PERMISSION_GROUPS) {
    const mine = g.keys.filter((k) => held.has(k));
    if (mine.length === 0) continue;
    if (mine.length === g.keys.length) {
      out.push({ text: g.full, keys: mine });
      continue;
    }
    const reads = g.keys.filter((k) => k.endsWith(":read"));
    if (g.view !== undefined && mine.length === reads.length && mine.every((k) => k.endsWith(":read"))) {
      out.push({ text: g.view, keys: mine });
      continue;
    }
    for (const k of mine) out.push({ text: PERMISSION_WORDS[k]!.sentence, keys: [k] });
  }
  for (const k of held) {
    if (!GROUP_OF.has(k)) out.push({ text: k, keys: [k], unknown: true });
  }
  return out;
}
