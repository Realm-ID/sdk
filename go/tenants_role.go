package realmid

import (
	ctxpkg "context"
	"encoding/json"
	"net/url"
)

// UpdateUserRole sets a user's role within a tenant. The role name must
// exist in the realm's role catalog (see RolesClient.Create). Setting
// role=owner is rejected — use TransferOwner for the explicit handover.
// Demoting the last owner returns RealmError(last_owner).
//
// Wraps PATCH /tenants/{id}/users/{uid}/role. Test coverage:
// TestTenants_UpdateUserRole.
func (c *TenantsClient) UpdateUserRole(ctx ctxpkg.Context, tenantID, userID, role string) (*UpdateUserRoleResult, error) {
	return c.UpdateUserRoleWithOptions(ctx, tenantID, userID, role, UpdateUserRoleOptions{})
}

// UpdateUserRoleOptions are the per-call options of UpdateUserRoleWithOptions.
type UpdateUserRoleOptions struct {
	// ConfirmLinks sends `?confirm_links=true`, giving a powerful role to a
	// service account with active workload links (SPEC §17.5). Set it only
	// after a person saw Details["active_links"] on the
	// `409 service_account_has_links`.
	// No released server has workload links yet.
	ConfirmLinks bool
}

// UpdateUserRoleWithOptions is UpdateUserRole with the per-call options.
func (c *TenantsClient) UpdateUserRoleWithOptions(ctx ctxpkg.Context, tenantID, userID, role string, opts UpdateUserRoleOptions) (*UpdateUserRoleResult, error) {
	var query map[string]string
	if opts.ConfirmLinks {
		query = map[string]string{"confirm_links": "true"}
	}
	tok, err := c.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	var out UpdateUserRoleResult
	if err := c.realm.http.do(ctx, requestOptions{
		Method: "PATCH",
		Path:   "/tenants/" + url.PathEscape(tenantID) + "/users/" + url.PathEscape(userID) + "/role",
		Bearer: tok,
		Body:   map[string]string{"role": role},
		Query:  query,
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// UpdateContactInput is the body for Tenants.UpdateUserContact. At
// least one of Email/Phone must be set (SPEC §6.3, v0.11.0).
type UpdateContactInput struct {
	Email string `json:"email,omitempty"`
	Phone string `json:"phone,omitempty"`
	// Reason is OPTIONAL. Set to DelinkReasonNotThisPerson, the edit also
	// disowns the logins bound to the replaced address and revokes the
	// passkeys and sessions they reached (SPEC §16.1). No method is sent.
	Reason DelinkReason `json:"reason,omitempty"`
}

// UpdateContactResult is the answer of Tenants.UpdateUserContact: the updated
// User plus what a reasoned edit revoked. Disowned is EMPTY (never nil) when no
// reason was sent.
type UpdateContactResult struct {
	User            User
	PasskeysRevoked int64
	SessionsRevoked int64
	Disowned        []DisownedLogin
}

// UnmarshalJSON reads the flat wire shape: the User's fields and the effect
// counts sit side by side in one object.
func (r *UpdateContactResult) UnmarshalJSON(b []byte) error {
	var aux struct {
		PasskeysRevoked int64           `json:"passkeys_revoked"`
		SessionsRevoked int64           `json:"sessions_revoked"`
		Disowned        []DisownedLogin `json:"disowned"`
	}
	if err := json.Unmarshal(b, &aux); err != nil {
		return err
	}
	var u User
	if err := json.Unmarshal(b, &u); err != nil {
		return err
	}
	r.User, r.PasskeysRevoked, r.SessionsRevoked, r.Disowned = u, aux.PasskeysRevoked, aux.SessionsRevoked, aux.Disowned
	if r.Disowned == nil {
		r.Disowned = []DisownedLogin{}
	}
	return nil
}

// UpdateUserContact changes a user's email and/or phone. It soft-releases
// the previous contact of that kind and issues a fresh unverified
// user_contacts row; the recycled slot is held for 30 days. A collision
// with another active member's identifier returns
// RealmError(identifier_collision) (409). Returns the updated User with the
// revocation counts and disowned logins (UpdateContactResult).
//
// Wraps PATCH /tenants/{id}/users/{uid}.
func (c *TenantsClient) UpdateUserContact(ctx ctxpkg.Context, tenantID, userID string, body UpdateContactInput) (*UpdateContactResult, error) {
	tok, err := c.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	var u UpdateContactResult
	if err := c.realm.http.do(ctx, requestOptions{
		Method: "PATCH",
		Path:   "/tenants/" + url.PathEscape(tenantID) + "/users/" + url.PathEscape(userID),
		Bearer: tok,
		Body:   body,
	}, &u); err != nil {
		return nil, err
	}
	return &u, nil
}
