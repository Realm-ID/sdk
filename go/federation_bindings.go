package realmid

import (
	ctxpkg "context"
	"net/url"
)

// Avoid an unused-import error if a later cleanup removes the only
// ctxpkg-typed signature; see sdk/CLAUDE.md "Go SDK + GoFr hook quirk".
var _ = ctxpkg.Background

// FederationBindingTarget says what a link signs in as (SPEC §17.1). TenantID
// and UserID are for `service_account` only; the issuer checks the shape
// (`400 invalid_target`), the SDK does not.
// No released server has workload links yet.
type FederationBindingTarget struct {
	Kind     string `json:"kind"`
	TenantID string `json:"tenant_id,omitempty"`
	UserID   string `json:"user_id,omitempty"`
}

// The FederationBindingTarget.Kind values.
const (
	FederationTargetPlatform       = "platform"
	FederationTargetPlatformMgmt   = "platform_mgmt"
	FederationTargetServiceAccount = "service_account"
)

// TenantFederationBindingsClient is realm.Tenants.FederationBindings: one
// organization's own links (SPEC §17.2). Both calls need a person: put the
// token on ctx with WithUserToken, or the answer is `403 actor_required`.
// No released server has workload links yet.
type TenantFederationBindingsClient struct {
	realm *Realm
}

// List paginates one organization's links, oldest first.
func (c *TenantFederationBindingsClient) List(ctx ctxpkg.Context, tenantID string) *Paginated[FederationBinding] {
	path := "/tenants/" + url.PathEscape(tenantID) + "/federation-bindings"
	return newPaginated(func(ctx ctxpkg.Context, opts PageOpts) (*Page[FederationBinding], error) {
		return fetchPage[FederationBinding](ctx, c.realm, path, opts)
	})
}

// Revoke revokes one of the organization's links. It needs the person's fresh
// code for this exact request: the first call answers `412 mfa_required` (see
// RealmError.MFAChallenge); verify, take the new token and repeat the call.
func (c *TenantFederationBindingsClient) Revoke(ctx ctxpkg.Context, tenantID, bindingID string) (*FederationBindingRevokeResult, error) {
	tok, err := c.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	var out FederationBindingRevokeResult
	if err := c.realm.http.do(ctx, requestOptions{
		Method: "DELETE",
		Path:   "/tenants/" + url.PathEscape(tenantID) + "/federation-bindings/" + url.PathEscape(bindingID),
		Bearer: tok,
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// FederationBinding is a workload-identity-federation trust binding
// (ADR-057). A workload OIDC assertion is accepted as a bootstrap
// credential for this platform iff its `iss` matches Issuer, its `aud`
// matches Audience, and every MatchClaims entry equals the corresponding
// assertion claim. LastUsedAt/CreatedAt are unix seconds.
type FederationBinding struct {
	ID          string                   `json:"id"`
	PlatformID  string                   `json:"platform_id"`
	RealmID     string                   `json:"realm_id"`
	Issuer      string                   `json:"issuer"`
	Audience    string                   `json:"audience"`
	MatchClaims map[string]string        `json:"match_claims"`
	MappedRole  string                   `json:"mapped_role,omitempty"`
	Scope       []string                 `json:"scope,omitempty"`
	Status      string                   `json:"status"`
	Target      *FederationBindingTarget `json:"target,omitempty"`
	LastUsedAt  int64                    `json:"last_used_at,omitempty"`
	CreatedAt   int64                    `json:"created_at,omitempty"`
}

// FederationBindingCreate is the create payload (ADR-057). Issuer must be an
// RI-known provider (v1: GCP accounts.google.com or GitHub
// token.actions.githubusercontent.com); MatchClaims must constrain at least
// the provider's mandatory claim. Audience is forced to the global RI
// constant server-side and cannot be set here.
type FederationBindingCreate struct {
	Issuer      string            `json:"issuer"`
	MatchClaims map[string]string `json:"match_claims"`
	// MappedRole is the role stamped on the minted platform session
	// (defaults to platform_api server-side).
	MappedRole string   `json:"mapped_role,omitempty"`
	Scope      []string `json:"scope,omitempty"`
	// Target says what the link signs in as. Nil sends no `target`: the issuer
	// then reads `platform`, or `platform_mgmt` for MappedRole
	// `platform_mgmt_api`. MappedRole is ignored for a service account.
	Target *FederationBindingTarget `json:"target,omitempty"`
}

// FederationBindingRevokeResult is the response from Revoke.
type FederationBindingRevokeResult struct {
	Status string `json:"status"`
	ID     string `json:"id"`
}

// FederationBindingsClient is realm.FederationBindings — the platform's
// workload-identity federation trust bindings (ADR-057).
type FederationBindingsClient struct {
	realm *Realm
}

// List paginates the platform's federation bindings.
func (c *FederationBindingsClient) List(ctx ctxpkg.Context) *Paginated[FederationBinding] {
	path := "/platforms/" + url.PathEscape(c.realm.realmID) + "/federation-bindings"
	return newPaginated(func(ctx ctxpkg.Context, opts PageOpts) (*Page[FederationBinding], error) {
		return fetchPage[FederationBinding](ctx, c.realm, path, opts)
	})
}

// Create registers a federation binding. 409 binding_exists if an active
// binding already has the same (issuer, match_claims) tuple.
func (c *FederationBindingsClient) Create(ctx ctxpkg.Context, body FederationBindingCreate) (*FederationBinding, error) {
	tok, err := c.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	var out FederationBinding
	if err := c.realm.http.do(ctx, requestOptions{
		Method: "POST",
		Path:   "/platforms/" + url.PathEscape(c.realm.realmID) + "/federation-bindings",
		Bearer: tok,
		Body:   body,
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// Revoke soft-deletes (revokes) a binding by id: it is marked status=revoked
// and immediately stops authenticating workloads, but the row is retained for
// audit. A second call on an already-removed id returns 404.
func (c *FederationBindingsClient) Revoke(ctx ctxpkg.Context, bindingID string) (*FederationBindingRevokeResult, error) {
	tok, err := c.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	var out FederationBindingRevokeResult
	if err := c.realm.http.do(ctx, requestOptions{
		Method: "DELETE",
		Path:   "/platforms/" + url.PathEscape(c.realm.realmID) + "/federation-bindings/" + url.PathEscape(bindingID),
		Bearer: tok,
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}
