package realmid

import (
	ctxpkg "context"
	"errors"
	"net/url"
)

// Avoid an unused-import error if a later cleanup removes the only
// ctxpkg-typed signature; see sdk/CLAUDE.md "Go SDK + GoFr hook quirk".
var _ = ctxpkg.Background

// SignInDirectory is the directory an organization named (SPEC §18).
type SignInDirectory struct {
	ID       string `json:"id"`
	Provider string `json:"provider"`
	// DirectoryID is the value the rule compares: Microsoft's directory ID, or Google's `hd`.
	DirectoryID string `json:"directory_id"`
	Domain      string `json:"domain"`
	AddedAt     string `json:"added_at,omitempty"`
	// AddedBy is nil for the platform's side.
	AddedBy *SignInActor `json:"added_by,omitempty"`
}

// SignInActor names who did something; Name is empty when there is none.
type SignInActor struct {
	ID   string `json:"id"`
	Name string `json:"name,omitempty"`
}

// SignInOwnDirectory is what the caller's own session says about its directory.
type SignInOwnDirectory struct {
	Provider    string `json:"provider,omitempty"`
	DirectoryID string `json:"directory_id,omitempty"`
	Domain      string `json:"domain,omitempty"`
	// CanAdd says whether AddDirectory would be accepted now, before the fresh code.
	CanAdd bool `json:"can_add"`
	// Reason is set only when CanAdd is false. The set of values may grow.
	Reason string `json:"reason,omitempty"`
}

// SignInMemberCounts are the active people, each in exactly one bucket. -1 means "could not
// count", never "none".
type SignInMemberCounts struct {
	Ready          int `json:"ready"`
	OtherAccount   int `json:"other_account"`
	NotKnown       int `json:"not_known"`
	OutsideAddress int `json:"outside_address"`
	NoAddress      int `json:"no_address"`
	Exceptions     int `json:"exceptions"`
}

// SignInDomainCount is one of the organization's domains; PeopleOnlyHere is -1 when unknown.
type SignInDomainCount struct {
	Domain  string `json:"domain"`
	Checked bool   `json:"checked"`
	// Included says whether the domain is covered by the rule; nil while the rule is off.
	Included       *bool `json:"included,omitempty"`
	PeopleOnlyHere int   `json:"people_only_here"`
	// Waiting is what IncludeDomain would do: only while the rule is on, for a domain that is
	// checked and not included.
	Waiting *SignInDomainWaiting `json:"waiting,omitempty"`
}

// SignInDomainWaiting counts the people a domain would bring under the rule. -1 means "could not
// count", never "none".
type SignInDomainWaiting struct {
	People       int `json:"people"`
	Ready        int `json:"ready"`
	WithPassword int `json:"with_password"`
	ToClear      int `json:"to_clear"`
	// LocksYouOut: the caller is one of People and this session would no longer get in.
	LocksYouOut bool `json:"locks_you_out,omitempty"`
}

// SignInRemoval says when the rule was last turned off and from which side
// ("organization" or "platform").
type SignInRemoval struct {
	At   string `json:"at"`
	Side string `json:"side"`
}

// SignInDirectories is the state the three directory routes answer (SPEC §18). Empty Items
// means the rule is off. Yours, Members and Domains are nil for the platform's side.
type SignInDirectories struct {
	Items           []SignInDirectory   `json:"items"`
	Yours           *SignInOwnDirectory `json:"yours,omitempty"`
	AcceptedDomains []string            `json:"accepted_domains"`
	Members         *SignInMemberCounts `json:"members,omitempty"`
	Domains         []SignInDomainCount `json:"domains,omitempty"`
	LastRemoved     *SignInRemoval      `json:"last_removed,omitempty"`
	// OwnerNotified is sent only as false: the platform turned the rule off and the owner
	// got no email.
	OwnerNotified *bool `json:"owner_notified,omitempty"`
}

// SignInDirectoryRequest is the body of AddDirectory, copied from SignInDirectories.Yours.
type SignInDirectoryRequest struct {
	Provider    string `json:"provider"`
	DirectoryID string `json:"directory_id"`
	// IncludeDomains are the further checked domains the page showed. The directory's own domain
	// is always included.
	IncludeDomains []string `json:"include_domains,omitempty"`
}

// SignInException is a member who may always come in another way.
type SignInException struct {
	UserID  string       `json:"user_id"`
	Name    string       `json:"name,omitempty"`
	AddedAt string       `json:"added_at,omitempty"`
	AddedBy *SignInActor `json:"added_by,omitempty"`
	// OtherWays lists what would open the organization for this person today. nil means it
	// could not be read; empty means there is no other way in.
	OtherWays []string `json:"other_ways"`
}

// SignInRemovedException is the answer of RemoveException.
type SignInRemovedException struct {
	Status string `json:"status"`
}

// SignInMemberToClear is an own person whose old link of the named provider may need clearing
// with Tenants.Users.DelinkContact. Account is "other" or "not_known".
type SignInMemberToClear struct {
	UserID    string `json:"user_id"`
	Name      string `json:"name,omitempty"`
	ContactID string `json:"contact_id"`
	Address   string `json:"address"`
	Method    string `json:"method"`
	Account   string `json:"account"`
}

// SignInMemberOtherWay is a person who can sign in another way. Why is "outside_address",
// "not_included", "unchecked_domain" (Domain is set for these two), "no_address" or "exception".
type SignInMemberOtherWay struct {
	UserID string `json:"user_id"`
	Name   string `json:"name,omitempty"`
	Why    string `json:"why"`
	Domain string `json:"domain,omitempty"`
}

// SignInMemberStanding is where one person stands. Standing is one of the six bucket names of
// SignInMemberCounts; Covered is true for an own person without an exception.
type SignInMemberStanding struct {
	UserID   string `json:"user_id"`
	Name     string `json:"name,omitempty"`
	Standing string `json:"standing"`
	Covered  bool   `json:"covered"`
}

// SignInOwnerLinkCleared is the answer of ClearOwnerLink. Status is "cleared" or
// "nothing_to_clear"; Provider is set only when cleared.
type SignInOwnerLinkCleared struct {
	Status   string `json:"status"`
	Provider string `json:"provider,omitempty"`
	// OwnerNotified is sent only as false: the owner got no email.
	OwnerNotified *bool `json:"owner_notified,omitempty"`
}

// TenantSignInClient is realm.Tenants.SignIn: which directory opens an organization (SPEC §18).
// No server has these routes yet: a call answers not_found until an issuer that has them is released.
// Every call acts as a person: put the token on ctx with WithUserToken.
//
// AddDirectory, IncludeDomain, RemoveDirectory, AddException, RemoveException and ClearOwnerLink
// need a signed-in person and a fresh second factor: the first call answers `412 mfa_required` (see RealmError.MFAChallenge);
// verify, take the new token and send the same request again.
type TenantSignInClient struct {
	realm *Realm
}

func signInPath(tenantID, rest string) string {
	return "/tenants/" + url.PathEscape(tenantID) + "/sign-in/" + rest
}

// one sends a call whose answer is one object. It is bare JSON, never under {"data": ...}.
func (c *TenantSignInClient) one(ctx ctxpkg.Context, method, path string, body, out any) error {
	tok, err := c.realm.platformToken.get(ctx)
	if err != nil {
		return err
	}
	return c.realm.http.do(ctx, requestOptions{Method: method, Path: path, Bearer: tok, Body: body}, out)
}

func (c *TenantSignInClient) state(ctx ctxpkg.Context, method, path string, body any) (*SignInDirectories, error) {
	var out SignInDirectories
	if err := c.one(ctx, method, path, body, &out); err != nil {
		return nil, err
	}
	// A state without items is a broken answer, never "the rule is off".
	if out.Items == nil {
		return nil, &RealmError{Code: ErrCodeServerError, Message: "sign-in directory answer without items"}
	}
	return &out, nil
}

// Directories reads the organization's state.
func (c *TenantSignInClient) Directories(ctx ctxpkg.Context, tenantID string) (*SignInDirectories, error) {
	return c.state(ctx, "GET", signInPath(tenantID, "directories"), nil)
}

// AddDirectory turns the rule on with the directory of the caller's own session.
func (c *TenantSignInClient) AddDirectory(ctx ctxpkg.Context, tenantID string, req SignInDirectoryRequest) (*SignInDirectories, error) {
	return c.state(ctx, "POST", signInPath(tenantID, "directories"), req)
}

// IncludeDomain brings one checked domain under the rule that is on (SPEC §18). directoryID is
// SignInDirectory.ID. `409 domain_not_includable` carries `domain` and `reason` in
// RealmError.Details.
func (c *TenantSignInClient) IncludeDomain(ctx ctxpkg.Context, tenantID, directoryID, domain string) (*SignInDirectories, error) {
	return c.state(ctx, "POST", signInPath(tenantID, "directories/"+url.PathEscape(directoryID)+"/domains"), map[string]string{"domain": domain})
}

// RemoveDirectory turns the rule off. directoryID is SignInDirectory.ID.
func (c *TenantSignInClient) RemoveDirectory(ctx ctxpkg.Context, tenantID, directoryID string) (*SignInDirectories, error) {
	return c.state(ctx, "DELETE", signInPath(tenantID, "directories/"+url.PathEscape(directoryID)), nil)
}

// ClearOwnerLink is the platform's way back for an owner whose directory itself is new (SPEC §18): it clears the owner's old link after the platform turned the rule off. It names nobody.
// The organization's side gets `403 forbidden`; `409 owner_link_not_clearable` carries a `reason`
// in RealmError.Details.
func (c *TenantSignInClient) ClearOwnerLink(ctx ctxpkg.Context, tenantID string) (*SignInOwnerLinkCleared, error) {
	var out SignInOwnerLinkCleared
	if err := c.one(ctx, "POST", signInPath(tenantID, "owner-link/clear"), nil, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// Exceptions paginates the members who may always come in another way.
func (c *TenantSignInClient) Exceptions(ctx ctxpkg.Context, tenantID string) *Paginated[SignInException] {
	return signInPager[SignInException](c.realm, signInPath(tenantID, "exceptions"))
}

// AddException names a member who may always come in another way.
func (c *TenantSignInClient) AddException(ctx ctxpkg.Context, tenantID, userID string) (*SignInException, error) {
	var out SignInException
	if err := c.one(ctx, "POST", signInPath(tenantID, "exceptions"), map[string]string{"user_id": userID}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// RemoveException takes an exception away.
func (c *TenantSignInClient) RemoveException(ctx ctxpkg.Context, tenantID, userID string) (*SignInRemovedException, error) {
	var out SignInRemovedException
	if err := c.one(ctx, "DELETE", signInPath(tenantID, "exceptions/"+url.PathEscape(userID)), nil, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// MembersToClear paginates own people whose old sign-in may need clearing.
func (c *TenantSignInClient) MembersToClear(ctx ctxpkg.Context, tenantID string) *Paginated[SignInMemberToClear] {
	return signInPager[SignInMemberToClear](c.realm, signInPath(tenantID, "directory-members?show=to_clear"))
}

// MembersWithOtherWays paginates the people who can sign in another way.
func (c *TenantSignInClient) MembersWithOtherWays(ctx ctxpkg.Context, tenantID string) *Paginated[SignInMemberOtherWay] {
	return signInPager[SignInMemberOtherWay](c.realm, signInPath(tenantID, "directory-members?show=other_ways"))
}

// Member says where one person stands; nil, nil when the answer holds no item.
func (c *TenantSignInClient) Member(ctx ctxpkg.Context, tenantID, userID string) (*SignInMemberStanding, error) {
	path := signInPath(tenantID, "directory-members?user_id="+url.QueryEscape(userID))
	page, err := fetchPage[SignInMemberStanding](ctx, c.realm, path, PageOpts{})
	if err != nil || len(page.Items) == 0 {
		return nil, err
	}
	return &page.Items[0], nil
}

func signInPager[T any](r *Realm, path string) *Paginated[T] {
	return newPaginated(func(ctx ctxpkg.Context, opts PageOpts) (*Page[T], error) {
		return fetchPage[T](ctx, r, path, opts)
	})
}

// TenantDirectory names the directory a marked organization accepts. Domain is Google's `hd`,
// or for Microsoft the domain the directory was named with.
type TenantDirectory struct {
	Provider string `json:"provider"`
	Domain   string `json:"domain"`
}

// NotOpenedTenant is an organization a sign-in did not open (SPEC §18.3). Code is
// "directory_sign_in_required" or "contact_admin_required"; the latter carries no Provider or
// Domain.
type NotOpenedTenant struct {
	TenantID    string `json:"tenant_id"`
	DisplayName string `json:"display_name,omitempty"`
	Code        string `json:"code"`
	Provider    string `json:"provider,omitempty"`
	Domain      string `json:"domain,omitempty"`
}

// notOpenedResponseField hands not_opened on to the browser; nothing when nothing was refused.
func notOpenedResponseField(resp map[string]any, s *Session) {
	if s != nil && len(s.NotOpened) > 0 {
		resp["not_opened"] = s.NotOpened
	}
}

// ErrDirectorySignInRequired is the sentinel for `403 directory_sign_in_required` (SPEC §18.2).
// The session is not ended: take the organization off it and offer the others.
var ErrDirectorySignInRequired = errors.New("realmid: this organization accepts only accounts of its own directory")

// DirectorySignInRefusal is the three fields of `directory_sign_in_required`.
type DirectorySignInRefusal struct {
	TenantID string
	Provider string
	Domain   string
}

// AsDirectorySignInRequired reads the refusal's fields from err, if it is one.
func AsDirectorySignInRequired(err error) (DirectorySignInRefusal, bool) {
	var re *RealmError
	if !errors.As(err, &re) || re.Code != ErrCodeDirectorySignInRequired {
		return DirectorySignInRefusal{}, false
	}
	str := func(k string) string { v, _ := re.Details[k].(string); return v }
	return DirectorySignInRefusal{TenantID: str("tenant_id"), Provider: str("provider"), Domain: str("domain")}, true
}
