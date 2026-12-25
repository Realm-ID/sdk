package realmid

import (
	ctxpkg "context"
	"encoding/json"
	"errors"
	"net/url"
)

// Avoid an unused-import error if a later cleanup removes the only
// ctxpkg-typed signature; see sdk/CLAUDE.md "Go SDK + GoFr hook quirk".
var _ = ctxpkg.Background

// SignInActor names who did something; Name is empty when there is none.
type SignInActor struct {
	ID   string `json:"id"`
	Name string `json:"name,omitempty"`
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

// UnmarshalJSON keeps a count that did not come at -1: unknown, never "none".
func (m *SignInMemberCounts) UnmarshalJSON(b []byte) error {
	type plain SignInMemberCounts
	out := plain{Ready: -1, OtherAccount: -1, NotKnown: -1, OutsideAddress: -1, NoAddress: -1, Exceptions: -1}
	if err := json.Unmarshal(b, &out); err != nil {
		return err
	}
	*m = SignInMemberCounts(out)
	return nil
}

// SignInDomain is one domain the organization holds, with its choice (SPEC §18.1).
type SignInDomain struct {
	Domain string `json:"domain"`
	// Checked: proven or approved.
	Checked bool `json:"checked"`
	// Accounts is "company", "google" or "microsoft"; empty without a choice, when nobody is bound
	// by the domain. Where choices can be made (Available is not empty) nobody joins by it either;
	// elsewhere joining works as before. A domain that has had a choice stays closed for joining.
	Accounts string `json:"accounts,omitempty"`
	// DirectoryID is set only for "microsoft".
	DirectoryID string `json:"directory_id,omitempty"`
	Since       string `json:"since,omitempty"`
	// Ended says which choice ended, only for a domain without one.
	Ended *SignInEnded `json:"ended,omitempty"`
	// The five numbers are nil for the platform's side. -1 means "could not count", never "none".
	People         *int `json:"people,omitempty"`
	Ready          *int `json:"ready,omitempty"`
	WithPassword   *int `json:"with_password,omitempty"`
	ToClear        *int `json:"to_clear,omitempty"`
	PeopleOnlyHere *int `json:"people_only_here,omitempty"`
}

// SignInEnded says when a choice ended, from which side ("organization" or "platform") and which
// choice it was.
type SignInEnded struct {
	At   string `json:"at"`
	Side string `json:"side"`
	From string `json:"from"`
}

// SignInDomains is the state of an organization (SPEC §18.1). Members is nil for the platform's
// side.
type SignInDomains struct {
	// Available are the choices that can be made here; empty means not available yet.
	Available []string `json:"available"`
	// FirebaseSignIn: Firebase is switched on for people of this organization. There "company"
	// cannot tell a company account from a private Google account linked to a Firebase account.
	FirebaseSignIn bool                `json:"firebase_sign_in,omitempty"`
	Domains        []SignInDomain      `json:"domains"`
	Members        *SignInMemberCounts `json:"members,omitempty"`
	// OwnerNotified is sent only as false: the platform took a choice away and the owner got no
	// email.
	OwnerNotified *bool `json:"owner_notified,omitempty"`
}

// SignInPreview is what a choice would do (SPEC §18.1). -1 means "could not count", never "none".
// Accounts, Ready, WithPassword and ToClear are absent for "none".
type SignInPreview struct {
	Domain   string `json:"domain"`
	Accounts string `json:"accounts,omitempty"`
	// DirectoryID is what the server looked up; hand it to SetDomain.
	DirectoryID  string `json:"directory_id,omitempty"`
	People       int    `json:"people"`
	Ready        *int   `json:"ready,omitempty"`
	WithPassword *int   `json:"with_password,omitempty"`
	ToClear      *int   `json:"to_clear,omitempty"`
	// ShutOutElsewhere counts people without an address in this domain who are ready now and
	// would not be.
	ShutOutElsewhere int `json:"shut_out_elsewhere"`
	// LocksYouOut: the caller's session would no longer open the organization; Reason is then
	// "locks_you_out" or "sign_in_again".
	LocksYouOut bool   `json:"locks_you_out,omitempty"`
	Reason      string `json:"reason,omitempty"`
	// OtherWays counts the people who can still sign in another way after this choice. -1 means
	// "could not count"; nil for "none".
	OtherWays *int `json:"other_ways,omitempty"`
}

// UnmarshalJSON keeps People and ShutOutElsewhere at -1 when they did not come.
func (p *SignInPreview) UnmarshalJSON(b []byte) error {
	type plain SignInPreview
	out := plain{People: -1, ShutOutElsewhere: -1}
	if err := json.Unmarshal(b, &out); err != nil {
		return err
	}
	*p = SignInPreview(out)
	return nil
}

// SignInChoice is the body of SetDomain.
type SignInChoice struct {
	// Accounts is "company", "google" or "microsoft".
	Accounts string `json:"accounts"`
	// DirectoryID, for "microsoft", is the ID the preview showed. The server only compares it.
	DirectoryID string `json:"directory_id,omitempty"`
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

// SignInMemberToClear is a person whose old link may need clearing with
// Tenants.Users.DelinkContact. Account is "other" or "not_known".
type SignInMemberToClear struct {
	UserID    string `json:"user_id"`
	Name      string `json:"name,omitempty"`
	ContactID string `json:"contact_id"`
	Address   string `json:"address"`
	Method    string `json:"method"`
	Account   string `json:"account"`
}

// SignInMemberOtherWay is a person who can sign in another way. Why is "exception", "no_choice"
// (Domain is set), "outside_address" or "no_address".
type SignInMemberOtherWay struct {
	UserID string `json:"user_id"`
	Name   string `json:"name,omitempty"`
	Why    string `json:"why"`
	Domain string `json:"domain,omitempty"`
}

// SignInMemberShutOut is a person a choice would shut out elsewhere (SignInPreview.ShutOutElsewhere).
type SignInMemberShutOut struct {
	UserID  string `json:"user_id"`
	Name    string `json:"name,omitempty"`
	Address string `json:"address"`
}

// SignInMemberNotReady is a person of a domain without a fitting account. Address is one at that
// domain; Exception means the person goes on getting in.
type SignInMemberNotReady struct {
	UserID       string `json:"user_id"`
	Name         string `json:"name,omitempty"`
	Address      string `json:"address"`
	WithPassword bool   `json:"with_password"`
	Exception    bool   `json:"exception,omitempty"`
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
// "nothing_to_clear"; Providers is set only when cleared.
type SignInOwnerLinkCleared struct {
	Status    string   `json:"status"`
	Providers []string `json:"providers,omitempty"`
	// OwnerNotified is sent only as false: the owner got no email.
	OwnerNotified *bool `json:"owner_notified,omitempty"`
}

// TenantSignInClient is realm.Tenants.SignIn: which company accounts open an organization, per
// domain (SPEC §18). No released server has these routes yet: a call answers not_found.
// Every call acts as a person: put the token on ctx with WithUserToken.
//
// SetDomain (except "company" for a domain without a choice), RemoveChoice, AddException,
// RemoveException and ClearOwnerLink need a signed-in person and a fresh second factor: the first
// call answers `412 mfa_required` (see RealmError.MFAChallenge); verify, take the new token and
// send the same request again.
type TenantSignInClient struct {
	realm *Realm
}

func signInPath(tenantID, rest string) string {
	return "/tenants/" + url.PathEscape(tenantID) + "/sign-in/" + rest
}

func signInDomainPath(tenantID, domain string) string {
	return signInPath(tenantID, "domains/"+url.PathEscape(domain))
}

// one sends a call whose answer is one object. It is bare JSON, never under {"data": ...}.
func (c *TenantSignInClient) one(ctx ctxpkg.Context, method, path string, body, out any) error {
	tok, err := c.realm.platformToken.get(ctx)
	if err != nil {
		return err
	}
	return c.realm.http.do(ctx, requestOptions{Method: method, Path: path, Bearer: tok, Body: body}, out)
}

func (c *TenantSignInClient) state(ctx ctxpkg.Context, method, path string, body any) (*SignInDomains, error) {
	var out SignInDomains
	if err := c.one(ctx, method, path, body, &out); err != nil {
		return nil, err
	}
	// An answer without its lists is broken, never "nothing is chosen".
	if out.Available == nil || out.Domains == nil {
		return nil, &RealmError{Code: ErrCodeServerError, Message: "sign-in domains answer without its lists"}
	}
	return &out, nil
}

// Domains reads the organization's domains, their choices and the numbers.
func (c *TenantSignInClient) Domains(ctx ctxpkg.Context, tenantID string) (*SignInDomains, error) {
	return c.state(ctx, "GET", signInPath(tenantID, "domains"), nil)
}

// Preview says what a choice would do, before the yes. accounts is "company", "google",
// "microsoft" or "none" (the choice taken away, or the domain removed). Nothing is written.
func (c *TenantSignInClient) Preview(ctx ctxpkg.Context, tenantID, domain, accounts string) (*SignInPreview, error) {
	var out SignInPreview
	path := signInDomainPath(tenantID, domain) + "/preview?accounts=" + url.QueryEscape(accounts)
	if err := c.one(ctx, "GET", path, nil, &out); err != nil {
		return nil, err
	}
	if out.Domain == "" {
		return nil, &RealmError{Code: ErrCodeServerError, Message: "sign-in preview answer without a domain"}
	}
	return &out, nil
}

// SetDomain makes or changes the choice of a domain.
func (c *TenantSignInClient) SetDomain(ctx ctxpkg.Context, tenantID, domain string, choice SignInChoice) (*SignInDomains, error) {
	return c.state(ctx, "PUT", signInDomainPath(tenantID, domain), choice)
}

// RemoveChoice takes the choice of a domain away. The domain itself stays.
func (c *TenantSignInClient) RemoveChoice(ctx ctxpkg.Context, tenantID, domain string) (*SignInDomains, error) {
	return c.state(ctx, "DELETE", signInDomainPath(tenantID, domain), nil)
}

// ClearOwnerLink is the platform's way back for an owner whose directory itself is new (SPEC
// §18.2): it clears the owner's old link after the platform took the choice away. It names nobody.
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

// MembersToClear paginates the people whose old sign-in may need clearing; domain "" means all.
// accounts, when given, asks for the list after a choice for domain that is not made yet.
func (c *TenantSignInClient) MembersToClear(ctx ctxpkg.Context, tenantID, domain string, accounts ...string) *Paginated[SignInMemberToClear] {
	return signInPager[SignInMemberToClear](c.realm, signInMembersPath(tenantID, "to_clear", domain, accounts...))
}

// MembersWithOtherWays paginates the people who can sign in another way; domain "" means all.
// With accounts, everybody who still can after that choice for domain (SignInPreview.OtherWays).
func (c *TenantSignInClient) MembersWithOtherWays(ctx ctxpkg.Context, tenantID, domain string, accounts ...string) *Paginated[SignInMemberOtherWay] {
	return signInPager[SignInMemberOtherWay](c.realm, signInMembersPath(tenantID, "other_ways", domain, accounts...))
}

// MembersNotReady paginates the people of domain without a fitting account: those behind "people"
// minus "ready". domain is required; accounts, when given, is the choice that is not made yet.
func (c *TenantSignInClient) MembersNotReady(ctx ctxpkg.Context, tenantID, domain string, accounts ...string) *Paginated[SignInMemberNotReady] {
	return signInPager[SignInMemberNotReady](c.realm, signInMembersPath(tenantID, "not_ready", domain, accounts...))
}

// MembersShutOut paginates the people behind SignInPreview.ShutOutElsewhere: domain and accounts
// are those of the preview.
func (c *TenantSignInClient) MembersShutOut(ctx ctxpkg.Context, tenantID, domain, accounts string) *Paginated[SignInMemberShutOut] {
	return signInPager[SignInMemberShutOut](c.realm, signInMembersPath(tenantID, "shut_out", domain, accounts))
}

func signInMembersPath(tenantID, show, domain string, accounts ...string) string {
	path := signInPath(tenantID, "directory-members?show="+show)
	if domain != "" {
		path += "&domain=" + url.QueryEscape(domain)
	}
	if len(accounts) > 0 && accounts[0] != "" {
		path += "&accounts=" + url.QueryEscape(accounts[0])
	}
	return path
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

// TenantDirectory names the company accounts a marked organization accepts. Provider is "google"
// or "microsoft", and empty for any company account of Domain.
type TenantDirectory struct {
	Provider string `json:"provider,omitempty"`
	Domain   string `json:"domain"`
}

// NotOpenedTenant is an organization a sign-in did not open (SPEC §18.4). Code is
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

// ErrDirectorySignInRequired is the sentinel for `403 directory_sign_in_required` (SPEC §18.3).
// The session is not ended: take the organization off it and offer the others.
var ErrDirectorySignInRequired = errors.New("realmid: this organization accepts only company accounts for this address")

// DirectorySignInRefusal is the fields of `directory_sign_in_required`. Provider is empty when a
// Google or a Microsoft company account of Domain will both do.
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
