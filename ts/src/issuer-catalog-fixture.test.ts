/**
 * The pinned snapshot of the issuer's ADR-074 catalog, shared by `roles-drift.test.ts` and
 * `permission-words.test.ts` (one fixture, not two copies). Not a test file: the runner globs
 * `*.test.ts` but this declares no test. Regenerate from the issuer, never hand-edit.
 */

export interface CatalogEntry {
  key: string;
  resource: string;
  action: string;
}

/** `realmrole.Catalog`, as of issuer @ 2026-10-28 (issuer working tree, R10). 32 entries (ADR-074). */
export const ISSUER_CATALOG: CatalogEntry[] = [
  { key: "users:read", resource: "users", action: "read" },
  { key: "users:manage", resource: "users", action: "manage" },
  { key: "invitations:read", resource: "invitations", action: "read" },
  { key: "invitations:manage", resource: "invitations", action: "manage" },
  { key: "roles:read", resource: "roles", action: "read" },
  { key: "tenants:read", resource: "tenants", action: "read" },
  { key: "tenants:manage", resource: "tenants", action: "manage" },
  { key: "tenants:maintain", resource: "tenants", action: "maintain" },
  { key: "service_accounts:read", resource: "service_accounts", action: "read" },
  { key: "service_accounts:manage", resource: "service_accounts", action: "manage" },
  { key: "platform_api_keys:read", resource: "platform_api_keys", action: "read" },
  { key: "platform_api_keys:manage", resource: "platform_api_keys", action: "manage" },
  { key: "identity_providers:read", resource: "identity_providers", action: "read" },
  { key: "identity_providers:manage", resource: "identity_providers", action: "manage" },
  { key: "sources:read", resource: "sources", action: "read" },
  { key: "sources:manage", resource: "sources", action: "manage" },
  { key: "federation:read", resource: "federation", action: "read" },
  { key: "federation:manage", resource: "federation", action: "manage" },
  { key: "signing_keys:read", resource: "signing_keys", action: "read" },
  { key: "signing_keys:rotate", resource: "signing_keys", action: "rotate" },
  { key: "domains:read", resource: "domains", action: "read" },
  { key: "domains:manage", resource: "domains", action: "manage" },
  { key: "sessions:revoke", resource: "sessions", action: "revoke" },
  { key: "audit:read", resource: "audit", action: "read" },
  { key: "platform:config", resource: "platform", action: "config" },
  { key: "otp:read", resource: "otp", action: "read" },
  { key: "integrations:read", resource: "integrations", action: "read" },
  { key: "integrations:manage", resource: "integrations", action: "manage" },
  { key: "org_grants:read", resource: "org_grants", action: "read" },
  { key: "org_grants:manage", resource: "org_grants", action: "manage" },
  { key: "user_api_keys:read", resource: "user_api_keys", action: "read" },
  { key: "user_api_keys:manage", resource: "user_api_keys", action: "manage" },
];
