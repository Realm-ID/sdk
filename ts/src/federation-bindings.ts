/**
 * Workload-identity federation trust bindings (ADR-057). CRUD over
 * `/platforms/{id}/federation-bindings`. A workload OIDC assertion is accepted
 * as a bootstrap credential for this platform iff its `iss` matches `issuer`,
 * its `aud` matches `audience`, and every `match_claims` entry equals the
 * corresponding assertion claim.
 */

import type { HttpClient } from "./http.js";
import { paginate, readPage, type Paginated, type PageOpts } from "./pagination.js";

export type FederationTargetKind = "platform" | "platform_mgmt" | "service_account";

/** What a binding yields, as the wire row carries it (SPEC §17.1). No released server has workload links yet. */
export interface FederationBindingTarget {
  kind: FederationTargetKind;
  /** `service_account` only: the organization the account belongs to. */
  tenant_id?: string;
  /** `service_account` only: the service account. */
  user_id?: string;
}

/** The write shape of {@link FederationBindingTarget}, camelCase like `matchClaims`. */
export interface FederationBindingTargetInput {
  kind: FederationTargetKind;
  tenantId?: string;
  userId?: string;
}

export interface FederationBinding {
  id: string;
  platform_id: string;
  realm_id: string;
  issuer: string;
  audience: string;
  match_claims: Record<string, string>;
  mapped_role?: string;
  scope?: string[];
  target?: FederationBindingTarget;
  status: string;
  /** Unix seconds; absent until first successful exchange. */
  last_used_at?: number;
  created_at?: number;
  [k: string]: unknown;
}

/**
 * Create payload. `issuer` must be an RI-known provider (v1: GCP
 * `accounts.google.com` or GitHub `token.actions.githubusercontent.com`);
 * `matchClaims` must constrain at least the provider's mandatory claim.
 * `audience` is forced to the global RI constant server-side.
 */
export interface FederationBindingCreate {
  issuer: string;
  matchClaims: Record<string, string>;
  /** Role stamped on the minted platform session (defaults to platform_api). */
  mappedRole?: string;
  scope?: string[];
  /**
   * Absent means `platform` (or `platform_mgmt` for `mappedRole: "platform_mgmt_api"`). A
   * `service_account` target is an organization's own link: call it as that organization's person
   * (`realm.withUserToken`), with their fresh authenticator code. The issuer checks the shape.
   */
  target?: FederationBindingTargetInput;
}

export interface FederationBindingRevokeResult {
  status: string;
  id: string;
}

export class FederationBindingsClient {
  constructor(private readonly http: HttpClient, private readonly realmId: string) {}

  private base(): string {
    return `/platforms/${encodeURIComponent(this.realmId)}/federation-bindings`;
  }

  list(opts?: PageOpts): Paginated<FederationBinding> {
    return paginate<FederationBinding>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path: this.base(),
        query: { cursor: po.cursor, limit: po.limit ?? opts?.limit },
      });
      return readPage<FederationBinding>(raw);
    });
  }

  async create(body: FederationBindingCreate): Promise<FederationBinding> {
    return this.http.request<FederationBinding>({
      method: "POST",
      path: this.base(),
      body: {
        issuer: body.issuer,
        match_claims: body.matchClaims,
        mapped_role: body.mappedRole,
        scope: body.scope,
        target: body.target && {
          kind: body.target.kind,
          tenant_id: body.target.tenantId,
          user_id: body.target.userId,
        },
      },
    });
  }

  /** Revoke (soft-delete) a binding by id. A second call on a removed id 404s. */
  async revoke(bindingId: string): Promise<FederationBindingRevokeResult> {
    return this.http.request<FederationBindingRevokeResult>({
      method: "DELETE",
      path: `${this.base()}/${encodeURIComponent(bindingId)}`,
    });
  }
}

/**
 * An organization's own links (SPEC §17.2), reached as `realm.tenants.federationBindings`. Both
 * calls act as a person: use `realm.withUserToken(jwt)`, or the issuer answers
 * `403 actor_required`. A link is created with
 * `realm.federationBindings.create`; there is no create here.
 * No released server has workload links yet.
 */
export class TenantFederationBindingsClient {
  constructor(private readonly http: HttpClient) {}

  private base(tenantId: string): string {
    return `/tenants/${encodeURIComponent(tenantId)}/federation-bindings`;
  }

  /** Oldest first, active and revoked links. The answer has no `total`. */
  list(tenantId: string, opts?: PageOpts): Paginated<FederationBinding> {
    return paginate<FederationBinding>(async (po) => {
      const raw = await this.http.request<unknown>({
        method: "GET",
        path: this.base(tenantId),
        query: { cursor: po.cursor, limit: po.limit ?? opts?.limit },
      });
      return readPage<FederationBinding>(raw);
    });
  }

  /**
   * The first call answers `412 mfa_required`; verify the code for this exact request
   * (`mfaChallenge()`), then repeat the call. The SDK does not run that loop.
   */
  async revoke(tenantId: string, bindingId: string): Promise<FederationBindingRevokeResult> {
    return this.http.request<FederationBindingRevokeResult>({
      method: "DELETE",
      path: `${this.base(tenantId)}/${encodeURIComponent(bindingId)}`,
    });
  }
}
