package realmid

import (
	ctxpkg "context"
	"encoding/json"
	"errors"
	"fmt"
	"iter"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// AuthClient implements realm.Auth.* per SPEC §4.
type AuthClient struct {
	realm *Realm
}

// LoginMethod is the upstream identity provider for a login call.
// "firebase", "google", and "microsoft" have working issuer-side verifiers.
type LoginMethod string

const (
	LoginFirebase  LoginMethod = "firebase"
	LoginGoogle    LoginMethod = "google"
	LoginMicrosoft LoginMethod = "microsoft"
	// LoginPasskey is a WebAuthn sign-in (SPEC §16.3): Login with this method IS PasskeyLogin and takes
	// CeremonyID + Credential instead of ProviderToken.
	LoginPasskey LoginMethod = "passkey"
)

// Canonical /auth/login grant_type values (ADR-051). The SDK sends these
// on the wire instead of the deprecated `method` field (Sunset 2026-08-01).
const (
	grantProviderToken = "provider_token"
	// grantOTP is the OTP login grant. ADR-071 §4 renamed the wire value
	// "otp_internal" → "otp" (direct cutover — the issuer no longer accepts the
	// old name). Safe because otp_login_enabled is default-off, so no live
	// consumer was on the old grant.
	grantOTP = "otp"
	// grantPassword is the ADR-104 native username/password grant. Reserved on
	// the wire since ADR-051 and refused with 400 unknown_method until ADR-104
	// supplied the verifier.
	grantPassword = "password"
	// grantPasskey is the ADR-126 WebAuthn sign-in grant (SPEC §16.2).
	grantPasskey = "passkey"
)

// otpMethodMFA is the /auth/mfa/verify method arm for an OTP second factor —
// renamed "otp_internal" → "otp" in the ADR-071 §4 cutover.
const otpMethodMFA = "otp"

// OTP delivery modes.
//
// The withholding rule is what distinguishes them: `view_bff` returns the
// plaintext to the CALLER, while `email` and `sms` have RealmID deliver it to
// the SUBJECT and the caller receives nothing.
//
// ⚠️ For `purpose=login` that rule decides WHO MAY BE AUTHENTICATED (ADR-103
// D3/D4), not merely how the code travels:
//
//	view_bff  the PARTNER reads it  -> kind=service subjects ONLY, owner-gated
//	sms       the SUBJECT reads it  -> ANY kind
//	email     refused — a login code mailed to an address turns mailbox access
//	          into account access with no second factor
//
// There is NO FALLBACK between the RI-delivered modes: asking for `sms` and
// silently receiving mail would substitute the channel the subject controls,
// which is the whole property. A subject with no address of the requested kind
// is a 400 and the issue FAILS.
const (
	// DeliveryModeViewBFF returns the plaintext to the authorized caller
	// (ADR-071 §4). The default, and what an omitted delivery_mode has always
	// meant.
	DeliveryModeViewBFF = "view_bff"
	// DeliveryModeEmail has RealmID email the code to the subject
	// (ADR-095 D7). Refused for purpose=login.
	DeliveryModeEmail = "email"
	// DeliveryModeSMS has RealmID text the code to the subject's phone
	// (ADR-103). Allowed for purpose=login, for a principal of ANY kind.
	DeliveryModeSMS = "sms"
	// DeliveryModeWhatsApp has RealmID send the code to the subject's phone on
	// WhatsApp, through the realm's own Meta account (ADR-115). Allowed for
	// purpose=login, for a principal of ANY kind; never falls back to SMS.
	DeliveryModeWhatsApp = "whatsapp"
)

// LoginRequest carries the inputs to realm.Auth.Login. Custom claims
// are NOT accepted on login (SPEC §4.1) — refresh-token identity only.
type LoginRequest struct {
	Method        LoginMethod
	ProviderToken string
	// CeremonyID and Credential are the passkey sign-in inputs (Method == LoginPasskey, SPEC §16.3);
	// Credential is the browser's AuthenticationResponseJSON, passed through byte for byte.
	CeremonyID string
	Credential json.RawMessage
	Origin     string // optional override of the SDK-derived Origin header
	// DeviceName, when set, is sent as the X-Device-Name header and recorded
	// on the created session as a human-readable device label (e.g. a CLI
	// hostname), surfaced in Sessions.List so a user can tell sessions apart
	// for revocation (ADR-062). Optional; the issuer caps/sanitizes it.
	DeviceName string

	// TenantID disambiguates when the user is a member of multiple
	// tenants in the realm. When empty and the user has >1 tenants, the
	// auth server returns the tenant list (no tokens) so the caller can
	// re-POST with the chosen tenant_id.
	TenantID string

	// RolePermissions is the permission list the holder's ROLE confers, in YOUR
	// vocabulary, used to narrow a user-API-key token's permissions_cap claim to
	// this org (ADR-100 D16/D5).
	//
	// Supply it from your own role→permission map. RealmID stores no partner
	// catalog and will not resolve it for you (D17): a scope string is opaque
	// here.
	//
	// OPTIONAL, and omitting it can only widen TOWARD the stored cap, never past
	// it. The claim minted is stored_cap ∩ RolePermissions; omit the field and
	// the stored cap travels unnarrowed, which is exactly the pre-ADR-100
	// behaviour. A wrong or hostile list therefore cannot widen a key —
	// A ∩ B ⊆ A for every B — which is what makes a caller-asserted value
	// acceptable at all. It is audited as ASSERTED and unverified, the same
	// convention SourceOrgID uses.
	//
	// Ignored for a token that is not key-derived, and ignored for an UNCAPPED
	// key, whose claim stays ABSENT whatever you send (D7).
	//
	// An empty INTERSECTION is 403, not an empty claim (D8), and the narrowing
	// is per-org — so a multi-org key can mint in one org and be refused in
	// another. The error names the org.
	RolePermissions []string
}

// TenantRef is the abbreviated tenant info embedded in Session.Tenants.
//
// The wire shape uses `tenant_id` (api/internal/authsvc.TenantMembership);
// `id` is accepted as a fallback for older / mocked issuers in tests.
type TenantRef struct {
	ID          string `json:"tenant_id"`
	IDLegacy    string `json:"id,omitempty"`
	Role        string `json:"role"`
	DisplayName string `json:"display_name,omitempty"`
	// MFARequired reports whether this membership demands an MFA step
	// before a usable access token is minted. The issuer sets it per
	// tenant on the login tenant list (authsvc.TenantMembership); a BFF
	// uses it to tell an unminted-because-MFA login apart from an
	// unminted-because-multi-tenant one.
	MFARequired bool `json:"mfa_required,omitempty"`
	// PasskeySecondFactorOnly: this org is domain-SSO, so a passkey is only a second factor here
	// (SPEC §16.12). The issuer decides; the SDK never computes it. Absent = false.
	PasskeySecondFactorOnly bool `json:"passkey_second_factor_only,omitempty"`
	// DirectorySignInRequired: this session cannot open the org, which accepts only the company
	// accounts Directory names (SPEC §18.4). Absent = not refused for this reason.
	DirectorySignInRequired bool             `json:"directory_sign_in_required,omitempty"`
	Directory               *TenantDirectory `json:"directory,omitempty"`
}

// UserSummary is the verified-user payload returned from Login / MFAVerify.
type UserSummary struct {
	ID          string `json:"id"`
	Email       string `json:"email,omitempty"`
	DisplayName string `json:"display_name,omitempty"`
}

// Session is the result of a successful Login or MFA verify.
//
// Login currently returns flat top-level `tenant_id` + `role` (the user's
// pinned tenant after the login resolved); these surface here so
// callers don't have to parse Tenants[]. `User` is populated from the
// access JWT's claims (sub/email) when the wire response omits it.
type Session struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int    `json:"expires_in"`
	// RefreshExp is the absolute wall-clock expiry (unix seconds) of the
	// returned refresh token — the instant past which it can no longer be
	// rotated, taking the min of the rolling TTL, the ADR-054 scheduled
	// cutoff, and the ADR-058 absolute session cap (SPEC §4.1). It is 0 when
	// the issuer does not surface it (pre-refresh_exp issuers); callers that
	// size a session from it must fall back to their own ceiling on 0.
	RefreshExp int64 `json:"refresh_exp,omitempty"`
	// IdleTTL is the sliding-window idle-timeout duration (seconds) for the
	// session (ADR-070). Each authenticated use slides the window forward by
	// IdleTTL; the session dies if idle past it. 0 (absent / omitempty) means
	// no idle timeout — callers must treat 0 as "disabled", not "expire now".
	IdleTTL   int64  `json:"idle_ttl,omitempty"`
	ExpiresAt string `json:"expires_at,omitempty"`
	TenantID  string `json:"tenant_id,omitempty"`
	Role      string `json:"role,omitempty"`
	// InitiatedByUserID is the owner/admin who minted the login OTP that
	// produced this service-account session (ADR-071 §8 attribution). Empty for
	// human/provider logins and M2M sessions. Surfaced from the issuer's
	// `initiated_by_user_id` session provenance; omitempty so a human session
	// keeps it off the wire.
	InitiatedByUserID string `json:"initiated_by_user_id,omitempty"`
	// ReenrollRequired is true on a recovery-code redeem (SPEC §4.3a): the code
	// is consumed and the old authenticator cleared, so the user must re-enroll.
	ReenrollRequired bool `json:"reenroll_required,omitempty"`
	// RecoveryCodes are shown ONCE, present only when a passkey enrolment through MFAVerify became the
	// person's first second factor (SPEC §16.2, F4).
	RecoveryCodes []string `json:"recovery_codes,omitempty"`
	// RecoveryCodesEmailed is set only when EmailRecoveryCodes was requested AND codes were issued;
	// a non-nil false means "not sent".
	RecoveryCodesEmailed *bool `json:"recovery_codes_emailed,omitempty"`
	// PasskeyReenrolSuggested is the issuer's re-enrol signal (SPEC §16.13): an orphaned passkey and no
	// active one. Absent = false.
	PasskeyReenrolSuggested bool        `json:"passkey_reenrol_suggested,omitempty"`
	User                    UserSummary `json:"user"`
	Tenants                 []TenantRef `json:"tenants"`
	// NotOpened lists organizations this sign-in was refused by (SPEC §18.4).
	NotOpened []NotOpenedTenant `json:"not_opened,omitempty"`
	// TenantChoiceRequired (ADR-092 D5, the picker) reports that the caller
	// holds more than one ACTIVE membership in a realm that requires
	// single-tenant membership and must give the extras up. The REQUIREMENT
	// itself is a different decision — ADR-092 D4, the realm config knob
	// `single_tenant_membership`, default false — and both are cited here
	// because a reader who follows D5 alone looking for the knob will not
	// find it there. The login SUCCEEDED — an access
	// token is minted and the refresh token is issued as usual — so this is a
	// reconciliation prompt, not an auth failure: refusing the login would
	// strand exactly the users the drain exists to resolve. Settle it with
	// Realm.Me.ChooseTenant. Absent (false) on every realm that has the knob
	// off, which is every realm until a partner turns it on.
	TenantChoiceRequired bool `json:"tenant_choice_required,omitempty"`
	// TenantChoices are the memberships the picker may choose between.
	TenantChoices []TenantChoice `json:"tenant_choices,omitempty"`
	// RevokedSIDs (ADR-104 R-e) lists the sessions the issuer ended as a side
	// effect of this call; set only by PasswordLogin with NewPassword (change at
	// sign-in ends the holder's whole identity in the realm). The SDK has
	// ALREADY written each into the SessionStore before returning, so a partner
	// needs no action; it is exposed for audit. Empty when none ended or the
	// issuer predates the field.
	RevokedSIDs []string `json:"-"`
}

// TenantChoice is one option in the ADR-092 D5 single-tenant picker.
type TenantChoice struct {
	TenantID    string `json:"tenant_id"`
	DisplayName string `json:"display_name"`
	// IsOwner marks a membership that CANNOT be given up: releasing it would
	// leave the tenant ownerless and `tenants.owner_user_id` is NOT NULL. The
	// client should not offer it — the server refuses it regardless — and the
	// way out is an ADR-076 ownership transfer first.
	IsOwner bool `json:"is_owner"`
}

// NeedsTenantChoice reports whether the issuer returned a tenant
// picker instead of a session: more than one membership and no access
// token minted. Callers (typically a BFF) surface the choice to the
// end user and re-POST /auth/login with `tenant_id` set.
func (s *Session) NeedsTenantChoice() bool {
	if s == nil {
		return false
	}
	return s.AccessToken == "" && len(s.Tenants) > 1
}

// SelectTenant resolves the final (tenant_id, role) pair the BFF
// should persist for a session, given an optional caller-preferred
// tenant. Preference order: preferred > Session.TenantID >
// Session.Tenants[0].ID. The role is looked up from Session.Tenants
// when the resolved tenant has an entry there; otherwise
// Session.Role is returned as-is.
func (s *Session) SelectTenant(preferred string) (tenantID, role string) {
	if s == nil {
		return preferred, ""
	}
	tenantID = preferred
	if tenantID == "" {
		tenantID = s.TenantID
	}
	if tenantID == "" && len(s.Tenants) > 0 {
		tenantID = s.Tenants[0].ID
	}
	role = s.Role
	for _, t := range s.Tenants {
		if t.ID == tenantID {
			role = t.Role
			break
		}
	}
	return tenantID, role
}

// TokenRequest is realm.Auth.Token's input — refresh + tenant_id +
// optional access-token customClaims (SPEC §4.2).
type TokenRequest struct {
	RefreshToken string
	TenantID     string
	CustomClaims map[string]any

	// Scope is ADR-097 GRANTED AUTHORITY: the partner's OWN scope strings,
	// minted into the token's `scope` claim and read back by ScopesFrom /
	// ScopeAllows / ScopePolicy.
	//
	// This is the operand the enforcement layer in scope.go evaluates. Supply
	// it from YOUR role->scope map: RealmID stores no partner catalog (ADR-097
	// D17) and a scope string is opaque here — shape is validated, meaning
	// never is.
	//
	// A LIST, not the wire's space-delimited string, on purpose. The SDK joins
	// with " " and refuses an entry that could not survive it, because a space
	// inside one entry is not a parse error on the wire — it SPLITS one scope
	// into two and mints authority you did not ask for. An unsendable entry is
	// ErrInvalidScope, raised before the request leaves.
	//
	// Accepted on /auth/token ONLY, never on /auth/login: the ADR-041 escort
	// runs on this route for every refresh class, so a confidential backend is
	// structurally always in the path and a user cannot self-assert a scope.
	//
	// OPTIONAL. Empty and absent are the same request — unlike RolePermissions,
	// an empty scope carries no instruction. The issuer bounds the list against
	// the realm's user_api_keys.max_permission_strings /
	// max_permission_string_len (400 too_many_scopes / scope_too_long) and
	// refuses it outright on a service-class refresh (400 scope_not_supported).
	//
	// Where the token is ALSO user-API-key-derived, the minted claim is the
	// intersection with permissions_cap; see RolePermissions for that narrowing.
	Scope []string

	// RolePermissions is the permission list the holder's ROLE confers, in YOUR
	// vocabulary, used to narrow a user-API-key token's permissions_cap claim to
	// this org — on REFRESH as well as login (ADR-100 D16/D18).
	//
	// Supply it on EVERY mint. A user-API-key session IS refreshable, so a
	// refresh that omits the list comes back WIDER than the token it replaces,
	// silently. Supply it from your own role→permission map. RealmID stores no partner
	// catalog and will not resolve it for you (D17): a scope string is opaque
	// here.
	//
	// OPTIONAL, and omitting it can only widen TOWARD the stored cap, never past
	// it. The claim minted is stored_cap ∩ RolePermissions; omit the field and
	// the stored cap travels unnarrowed, which is exactly the pre-ADR-100
	// behaviour. A wrong or hostile list therefore cannot widen a key —
	// A ∩ B ⊆ A for every B — which is what makes a caller-asserted value
	// acceptable at all. It is audited as ASSERTED and unverified, the same
	// convention SourceOrgID uses.
	//
	// Ignored for a token that is not key-derived, and ignored for an UNCAPPED
	// key, whose claim stays ABSENT whatever you send (D7).
	//
	// An empty INTERSECTION is 403, not an empty claim (D8).
	//
	// ⚠️ ADR-105 changed that refusal's shape. The narrowing used to be per-org,
	// so the same key could mint in one org and be refused in another and the
	// error named which. A key now has exactly ONE org, so the refusal is
	// unconditional and the error carries no tenant id — there is no "try
	// another org" recovery to point at.
	RolePermissions []string

	// ProductRoles is the PARTNER's own role name(s) for this principal
	// (ADR-102) — carried onto the access token and read by no RealmID gate.
	//
	// Normally you do NOT set this by hand: configure Config.ProductRoles and
	// Login/CompleteLogin populate it on every mint. The field is here because
	// the mint accepts it.
	//
	// ⚠️ `Scope` carries authority; this carries a NAME. Do not branch
	// authorization on it, and do not confuse it with the `role` claim, which is
	// RealmID's OWN vocabulary and a trusted authorization lookup key on the
	// direct-bearer lane.
	//
	// A LIST on the wire too, unlike Scope: partner role names are not
	// constrained to the RFC 6749 §3.3 charset and a legitimate "Regional
	// Manager" must survive. Bounded by CONSTANTS, not realm config — at most 16
	// entries of at most 64 bytes, each non-empty, valid UTF-8 and free of
	// control characters (400 too_many_product_roles / product_role_too_long /
	// invalid_product_role).
	//
	// Empty and absent are the same request: an empty list mints no claim rather
	// than [].
	ProductRoles []string
}

// MintResult is realm.Auth.Token's response.
type MintResult struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int    `json:"expires_in"`
	// RefreshExp is the absolute wall-clock expiry (unix seconds) of the
	// rotated refresh token (SPEC §4.1). 0 when the issuer does not surface
	// it; see Session.RefreshExp.
	RefreshExp int64 `json:"refresh_exp,omitempty"`
	// IdleTTL is the sliding-window idle-timeout duration (seconds) for the
	// session (ADR-070). 0 (absent / omitempty) means no idle timeout; see
	// Session.IdleTTL.
	IdleTTL int64 `json:"idle_ttl,omitempty"`
	// SubjectType is the minted token's subject class (SPEC §4.2):
	// "user", "service", or "platform" (ADR-051). The issuer returns it
	// on /auth/token for every refresh class; TenantID and Role are
	// populated only when SubjectType == "user".
	SubjectType string `json:"subject_type"`
	TenantID    string `json:"tenant_id"`
	Role        string `json:"role"`
}

// MFAVerifyRequest carries an MFA challenge response (SPEC §4.3).
type MFAVerifyRequest struct {
	ChallengeToken string
	Code           string
	Method         string // defaults to "totp", or "passkey" when Credential is set
	// CeremonyID and Credential answer a passkey challenge or enrol a passkey (SPEC §16.3). With a
	// Credential, Method defaults to "passkey" and `code` is omitted from the wire. A Code together with
	// a Credential, or Method "passkey" without one, is refused locally as bad_request.
	CeremonyID string
	Credential json.RawMessage
	// EmailRecoveryCodes is the person's opt-in to have recovery codes emailed (enrol-scoped passkey
	// verify only); sent only when true, never defaulted on.
	EmailRecoveryCodes bool
	// OnBehalfOfIP forwards the end-user's IP to the issuer via
	// X-On-Behalf-Of-IP so per-IP rate limits on /auth/mfa/verify see the
	// SPA's IP rather than the BFF's egress (ADR-050 plan §8.2).
	OnBehalfOfIP string
	// RefreshToken is the session's CURRENT refresh token (SPEC §4.3). When set
	// the call takes the same per-session lock as refresh, waits for it, and on
	// success stores the rotated token as the outcome a waiting refresh adopts —
	// under ADR-109 Issuer B a verify that races a refresh of the same session
	// is a reuse and revokes it. Empty = no lock (first-login MFA has no
	// session). Omitting it leaves a direct caller unprotected. Never sent on
	// the wire; the middleware leaves it unset because it already holds the lock.
	//
	// SCOPE: it is the one lock the middleware's refresh and MFA routes,
	// AuthClient.Token and the TokenManager refresh also take, so those are all
	// serialised against this call. It holds only across replicas that share one
	// SessionStore; a raw HTTP call to the issuer is not covered. Pass the newest
	// refresh token you hold.
	RefreshToken string
}

// RedeemRecoveryCodeRequest is the input to AuthClient.RedeemRecoveryCode.
type RedeemRecoveryCodeRequest struct {
	// ChallengeToken is the mfa_challenge_token the MFA gate minted.
	ChallengeToken string
	// Code is a single-use recovery code from enrollment.
	Code string
	// OnBehalfOfIP forwards the end-user's IP via X-On-Behalf-Of-IP so the
	// issuer's per-IP limits see the SPA, not the BFF's egress.
	OnBehalfOfIP string
	// RefreshToken is the session's CURRENT refresh token (SPEC §4.3). When set
	// the call takes the same per-session lock as refresh, waits for it, and on
	// success stores the rotated token as the outcome a waiting refresh adopts —
	// under ADR-109 Issuer B a verify that races a refresh of the same session
	// is a reuse and revokes it. Empty = no lock (first-login MFA has no
	// session). Omitting it leaves a direct caller unprotected. Never sent on
	// the wire; the middleware leaves it unset because it already holds the lock.
	//
	// SCOPE: it is the one lock the middleware's refresh and MFA routes,
	// AuthClient.Token and the TokenManager refresh also take, so those are all
	// serialised against this call. It holds only across replicas that share one
	// SessionStore; a raw HTTP call to the issuer is not covered. Pass the newest
	// refresh token you hold.
	RefreshToken string
}

// LogoutRequest optionally targets a specific refresh token. If
// RefreshToken is empty, the server uses the cookie / current session.
type LogoutRequest struct {
	RefreshToken string
	// AccessToken, when set, is pushed to the SDK's RevocationCache (if
	// configured) so the JWT's jti is rejected by Verify until natural
	// expiry. Bridges the gap between user logout and the access token's
	// stateless natural expiry per ADR-041 follow-up. The server-side
	// refresh revocation is independent and always happens.
	AccessToken string
	// All asks the issuer to end every session of the user; its response then
	// carries `revoked_sids` and the SDK revokes each locally (SPEC §10.1 step 3a).
	// Needs Issuer A (ADR-109): an older issuer ignores `all` and ends only the
	// one session, answering ok with no `revoked_sids`.
	All bool
}

// SessionInfo is one entry in realm.Auth.ListSessions.
type SessionInfo struct {
	ID string `json:"id"`
	// CreatedAt / LastUsedAt are unix seconds — the issuer serializes session
	// timestamps as JSON numbers (sessionDTO.CreatedAt/LastSeenAt). Mistyped
	// as string through go/v0.21.0; fixed in v0.22.0.
	//
	// The wire field for last-used is `last_seen_at` (issuer
	// httpapi.sessionDTO.LastSeenAt), NOT `last_used_at`. The Go field keeps
	// its LastUsedAt name for API stability; only the json tag maps to the
	// server's `last_seen_at`. (Through v0.22.0 the tag read `last_used_at`,
	// so LastUsedAt always decoded to zero.)
	CreatedAt  int64  `json:"created_at,omitempty"`
	LastUsedAt int64  `json:"last_seen_at,omitempty"`
	UserAgent  string `json:"user_agent,omitempty"`
	IP         string `json:"ip,omitempty"`
	// DeviceName is the human-readable device label recorded at login via
	// the X-Device-Name header (e.g. a CLI hostname), if any (ADR-062).
	DeviceName string `json:"device_name,omitempty"`
	// Origin is the azp / login origin recorded when the session was
	// created (issuer sessionstore.Session.Origin), e.g.
	// "https://app.realmid.dev". Empty for sessions that predate the
	// issuer recording it.
	Origin string `json:"origin,omitempty"`
}

// ListSessionsRequest selects the user whose sessions to list and how
// to attest the call.
//
// Escort form only (R60): the SDK's platform token is the bearer and the user's
// token rides as X-User-Token. UserID is optional attribution:
//   - UserID:     sends X-On-Behalf-Of-User: <UserID>.
//     Required when realm.config.require_bff_login=true
//     (ADR-041 §7).
//     The id ALONE is not an identity — since issuer v0.66.0 a bare
//     X-On-Behalf-Of-User is refused with 401 x_user_token_required —
//     so the call must also carry the user's verified access JWT via
//     realmid.WithUserToken(ctx, jwt). The SDK refuses locally when it
//     is missing rather than issuing a request that cannot succeed.
//
// OnBehalfOfIP, when set, is forwarded as X-On-Behalf-Of-IP so the
// issuer's per-IP rate limits see the SPA's IP, not the BFF's egress
// (ADR-050 plan §8.2).
type ListSessionsRequest struct {
	UserID       string
	OnBehalfOfIP string

	// Limit is the server page size (SPEC §7). Optional; <=0 sends nothing and
	// the issuer applies its own default of 50.
	//
	// It does NOT bound the iteration — ListSessions still follows next_cursor
	// to the end. What it bounds is one round trip, which is the only reason a
	// caller would set it and the only way a test can force a page boundary
	// without creating fifty-one sessions.
	//
	// Added for parity: ts (`listSessions(jwt, {limit})`) and Java
	// (`Paginated` opts) have always taken one, so Go's cursor loop was the
	// only one that could not be exercised below the server default — which is
	// exactly the code path the ts 0.37.0 truncation bug lived in.
	Limit int
}

// RevokeSessionRequest names the session to revoke and how to attest
// the caller. Auth shape is identical to ListSessionsRequest.
type RevokeSessionRequest struct {
	SessionID    string
	UserID       string
	OnBehalfOfIP string
}

// MFAChallengeRequest mints a step-up challenge for the user whose verified access token
// rides in X-User-Token (put it in ctx with WithUserToken, R60). OnBehalfOfIP, when set, is forwarded as
// X-On-Behalf-Of-IP for per-IP rate-limit attribution on
// /auth/mfa/challenge (ADR-050 plan §8.2).
type MFAChallengeRequest struct {
	OnBehalfOfIP string
}

// Login exchanges a provider token for a realm-scoped session. On a 412
// mfa_required, returns *RealmError{Code: mfa_required} with
// Details["mfa_challenge_token"] populated.
//
// # ⚠️ BREAKING (ADR-102 D10): Login MINTS now
//
// Once the tenant is settled, Login follows /auth/login with a /auth/token mint
// and the ProductRoles handler runs there. It is a CHANGED entry point, not a
// new one: a separate LoginAndMint would have been non-breaking and would have
// left the default wrong — every consumer who never knew to re-mint would keep
// the role-blind token, which is the exact failure this removes.
//
// Two branches, and they are the two /auth/login already has:
//
//   - EXACTLY ONE TENANT: mint immediately. The caller gets a fully-minted
//     session in one call, as today.
//   - SEVERAL TENANTS (NeedsTenantChoice): do NOT mint. The tenant list and the
//     refresh token come back; your app presents the choice — your labels, your
//     role names, your decision — and calls CompleteLogin on selection.
//
// ⚠️ Do NOT settle the multi-tenant branch with SelectTenant. It falls back to
// Tenants[0] when nothing is preferred, so wiring the branch through it would
// mint for an ARBITRARY tenant and resolve THAT tenant's roles — a silent wrong
// answer, not an error. The auto-pick is for a caller that has already decided.
//
// What moves for you: the 412 mfa_required gate now surfaces from Login where it
// previously surfaced from your own Token call.
//
// The session /auth/login created is NOT discarded when the mint fails. It rides
// on a *LoginMintError, which is the ADR-102 OQ8 RECOVERY ANCHOR — read that
// type's doc for why it is on the error rather than in the return value.
//
// Costs, accepted: one extra issuer round trip per login on the happy path, and
// one extra refresh-token ROTATION (the token login minted inline is
// immediately superseded). Both are per-login, not per-request.
func (a *AuthClient) Login(ctx ctxpkg.Context, req LoginRequest) (*Session, error) {
	if req.Method == LoginPasskey {
		// SPEC §16.3: Login with Method "passkey" IS PasskeyLogin (same tail, same hooks upstream).
		return a.PasskeyLogin(ctx, PasskeyLoginRequest{
			CeremonyID: req.CeremonyID, Credential: req.Credential, TenantID: req.TenantID,
			Origin: req.Origin, DeviceName: req.DeviceName,
		})
	}
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	headers := map[string]string{}
	origin := req.Origin
	if origin == "" {
		origin = a.realm.cfg.Origin
	}
	if origin == "" {
		// Auto-derive from realm.Info().
		if info, ierr := a.realm.info.Info(ctx); ierr == nil {
			origin = inferOrigin(info)
		}
	}
	if origin != "" {
		headers["Origin"] = origin
	}
	if label := headerSafeDeviceName(req.DeviceName); label != "" {
		headers["X-Device-Name"] = label
	}

	method := req.Method
	if method == "" {
		method = LoginFirebase
	}
	// ADR-051: send the canonical `grant_type` + `provider` pair, not the
	// deprecated `method` field (Sunset 2026-08-01). Auth.Login is always a
	// provider-token exchange — LoginMethod only ever names an IdP
	// (firebase/google/microsoft) — so the grant is fixed and the method
	// string carries through as the provider hint. The issuer's
	// legacyMethodToGrant shim is now unused by this SDK on the login path.
	body := map[string]any{
		"realm_id":   a.realm.realmID,
		"grant_type": grantProviderToken,
		"provider":   string(method),
		// Field name is "token" on the wire (see issuer httpapi/auth.go
		// loginReq.Token) — the IdP credential for grant_type=provider_token.
		"token": req.ProviderToken,
	}
	if req.TenantID != "" {
		body["tenant_id"] = req.TenantID
	}
	if req.RolePermissions != nil {
		body["role_permissions"] = req.RolePermissions
	}
	var resp Session
	if err := a.realm.http.do(ctx, requestOptions{
		Method:  "POST",
		Path:    "/auth/login",
		Bearer:  tok,
		Body:    body,
		Headers: headers,
	}, &resp); err != nil {
		return nil, err
	}
	// Consolidate the legacy "id" tenant field onto ID for callers that
	// branch on that. (Today's RealmID emits "tenant_id"; older mocked
	// issuers in tests emit "id".)
	for i := range resp.Tenants {
		if resp.Tenants[i].ID == "" && resp.Tenants[i].IDLegacy != "" {
			resp.Tenants[i].ID = resp.Tenants[i].IDLegacy
		}
	}
	// Backfill User.ID from the access token's sub claim — the wire
	// response shape omits a top-level user object today (see
	// api/internal/httpapi/auth.go loginResp). Email/DisplayName fall
	// out of the JWT too when present.
	// R62: login never yields an access token; drop one a stray issuer sends, so the mint below
	// (always /auth/token) is the only source of the session's access token.
	resp.AccessToken = ""
	// ADR-102 D10 — mint once the tenant is settled. See the doc comment.
	if tenantID := settledTenant(&resp); tenantID != "" {
		if err := a.mintProductRoles(ctx, &resp, FlowLogin, tenantID, req.RolePermissions); err != nil {
			// The session is HANDED BACK on the error, not discarded — see
			// LoginMintError. It is the ADR-102 OQ8 recovery anchor.
			return nil, &LoginMintError{Session: &resp, TenantID: tenantID, Err: err}
		}
	}
	return &resp, nil
}

// settledTenant returns the tenant a login resolved to, or "" when the caller
// must still choose (ADR-102 D10).
//
// "Settled" means the issuer picked one: a flat tenant_id on the response, or
// exactly one membership. It deliberately does NOT fall back to Tenants[0] on a
// multi-tenant login — that is what SelectTenant does for a caller who has
// already decided, and using it here would mint for an arbitrary org and resolve
// that org's roles.
func settledTenant(s *Session) string {
	if s == nil {
		return ""
	}
	if s.TenantID != "" {
		return s.TenantID
	}
	if len(s.Tenants) == 1 {
		return s.Tenants[0].ID
	}
	return ""
}

// CompleteLogin finishes a multi-tenant login: it runs the ProductRoles handler
// for the CHOSEN tenant and mints through /auth/token, updating the session in
// place (ADR-102 D10).
//
// Call it when Session.NeedsTenantChoice() reported true and your app has
// presented the choice. Passing a tenantID the session does not list is refused
// locally rather than sent — a tenant the user does not hold is a caller bug,
// and the issuer's answer for it (invalid_credentials) would read as a login
// failure.
//
// Safe to call on an already-minted single-tenant session: it re-mints for the
// named tenant, which is the tenant-switch operation.
func (a *AuthClient) CompleteLogin(ctx ctxpkg.Context, s *Session, tenantID string, rolePermissions []string) error {
	if s == nil {
		return errors.New("realmid: CompleteLogin needs a session")
	}
	if tenantID == "" {
		return errors.New("realmid: CompleteLogin needs a tenant_id — the multi-tenant " +
			"branch does not auto-pick, and SelectTenant's Tenants[0] fallback would " +
			"mint for an arbitrary org")
	}
	known := len(s.Tenants) == 0
	for _, t := range s.Tenants {
		if t.ID == tenantID {
			known = true
			break
		}
	}
	if !known {
		return fmt.Errorf("realmid: tenant %s is not one of this session's memberships", tenantID)
	}
	return a.mintProductRoles(ctx, s, FlowTenantChoice, tenantID, rolePermissions)
}

// mintProductRoles runs the handler and re-mints the session through
// /auth/token, updating it in place.
//
// # When it does nothing, and why that is the shape
//
// With NO handler configured and an access token ALREADY in hand, it returns
// immediately. A round trip that could only reproduce the token we are holding
// is pure cost, and skipping it is what keeps D10 from taxing every consumer who
// never adopts the claim.
//
// The remaining condition — no handler, no access token — is exactly the guard
// RealmID's own BFF hand-rolled (`if sess.AccessToken == ""`,
// api/internal/handlers/handlers.go), with a comment explaining that the issuer
// skips its inline single-tenant mint under MFA and that the 412 gate "fires on
// /auth/token, which login never calls". That is SDK documentation living in a
// consumer. Once Login mints, the guard collapses and the gate surfaces from
// Login for EVERY consumer, not just the one that knew to go looking — which
// ADR-102 D10 names as this decision's acceptance test.
func (a *AuthClient) mintProductRoles(ctx ctxpkg.Context, s *Session, flow AuthFlow, tenantID string, rolePermissions []string) error {
	// OnIdentityResolved fires FIRST, and above the short-circuit below on
	// purpose: a hook-only consumer must still be told, and a hook that fired
	// after the resolvers would be useless to the partner it exists for — their
	// Scopes handler reads the row this hook writes.
	//
	// The role lookup is HOISTED from the post-mint update further down. Same
	// read, no second source of truth.
	role := ""
	for _, t := range s.Tenants {
		if t.ID == tenantID {
			role = t.Role
			break
		}
	}
	if err := a.realm.fireIdentityResolved(ctx, IdentityResolvedEvent{
		Flow:        flow,
		TenantID:    tenantID,
		UserID:      s.User.ID,
		Role:        role,
		Email:       s.User.Email,
		DisplayName: s.User.DisplayName,
	}); err != nil {
		return err
	}
	if a.realm.cfg.ProductRoles == nil && a.realm.cfg.Scopes == nil && a.realm.cfg.CustomClaims == nil && s.AccessToken != "" {
		return nil
	}
	roles, err := a.realm.resolveProductRoles(ctx, tenantID, s.User.ID)
	if err != nil {
		// The handler's error, surfaced as a *ProductRolesError and NOT mapped
		// into a RealmError. The session stays intact so the caller can recover
		// — see Login's doc comment.
		return err
	}
	// ADR-097 granted authority, resolved on the SAME lanes and by the same
	// rules. A Config.Scopes that worked on refresh but not here would be the
	// mirror of the bug this whole seam exists to close, and would be found the
	// same way: by a partner, in production.
	scopes, err := a.realm.resolveScopes(ctx, tenantID, s.User.ID)
	if err != nil {
		return err
	}
	custom, err := a.realm.resolveCustomClaims(ctx, tenantID, s.User.ID)
	if err != nil {
		return err
	}
	mint, err := a.token(ctx, TokenRequest{
		RefreshToken:    s.RefreshToken,
		TenantID:        tenantID,
		ProductRoles:    roles,
		Scope:           scopes,
		CustomClaims:    custom,
		RolePermissions: rolePermissions,
	})
	if err != nil {
		return err
	}
	s.AccessToken = mint.AccessToken
	// The mint (not login) is the source of the token, so a user the login response did not
	// carry is read from it, the same local peek the refresh path uses.
	if s.User.ID == "" {
		if sub, email, name, perr := peekJWTUserFields(mint.AccessToken); perr == nil {
			s.User.ID, s.User.Email, s.User.DisplayName = sub, email, name
		}
	}
	s.RefreshToken = mint.RefreshToken
	s.ExpiresIn = mint.ExpiresIn
	if mint.RefreshExp != 0 {
		s.RefreshExp = mint.RefreshExp
	}
	s.TenantID = tenantID
	for _, t := range s.Tenants {
		if t.ID == tenantID {
			s.Role = t.Role
			break
		}
	}
	return nil
}

// token is Token's UNLOCKED inner: one /auth/token call. Everything that already
// holds the per-session lock (the middleware's mint, the derived-claims re-mint,
// the post-login mint on a freshly rotated token) calls this, never Token — the
// lock is not re-entrant.
func (a *AuthClient) token(ctx ctxpkg.Context, req TokenRequest) (*MintResult, error) {
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	body := map[string]any{
		"realm_id":      a.realm.realmID,
		"refresh_token": req.RefreshToken,
		"tenant_id":     req.TenantID,
	}
	if len(req.CustomClaims) > 0 {
		body["custom_claims"] = req.CustomClaims
	}
	// Keyed on nil, not len — an EMPTY supplied list is a real instruction ("this
	// role confers nothing here"), and the issuer answers it with a 403 naming
	// the org. Folding it into "not supplied" would silently mint the unnarrowed
	// cap instead, which is the widest possible reading of the narrowest possible
	// input.
	if req.RolePermissions != nil {
		body["role_permissions"] = req.RolePermissions
	}
	// Keyed on EMPTINESS, not nil (ADR-102 D11 rule 2) — the opposite of
	// RolePermissions directly above, and the difference is the whole point.
	// An empty role_permissions is an instruction ("this role confers nothing
	// here"); an empty product_roles is not, because absent and empty must mean
	// the same thing. Every token issued before ADR-102 has no claim at all, so
	// a reader handles absence regardless, and minting [] would invent a third
	// state for them to interpret.
	if len(req.ProductRoles) > 0 {
		body["product_roles"] = req.ProductRoles
	}
	// Keyed on emptiness, not nil — the inverse of RolePermissions above, and
	// for the stated reason: parseScope trims and returns nil for "", so an
	// empty scope IS an absent one and a "scope": "" on the wire could not mean
	// anything. Refused before the request leaves, so a bad entry never spends
	// (and rotates away) the refresh token.
	scopeWire, err := scopeWireValue(req.Scope)
	if err != nil {
		return nil, err
	}
	if scopeWire != "" {
		body["scope"] = scopeWire
	}
	if a.realm.split != nil {
		return a.realm.splitToken(ctx, tok, body)
	}
	var resp MintResult
	if err := a.realm.http.do(ctx, requestOptions{
		Method: "POST",
		Path:   "/auth/token",
		Bearer: tok,
		Body:   body,
	}, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

// OTPLoginRequest is the input for AuthClient.OTPLogin (partner OTP
// proposal §3.2.1). RealmID is overridden via the Realm config; pass
// Identifier (email or E.164 phone) + Presented (the OTP value the user
// typed). Returns Session on success; an enumeration-safe
// invalid_credentials on miss.
type OTPLoginRequest struct {
	Identifier string
	Presented  string
	Origin     string
	TenantID   string
	// OnBehalfOfIP is the END USER's IP, sent as X-On-Behalf-Of-IP, so that the
	// issuer counts its per-address sign-in limits against that person and not
	// against your server. Empty sends no header.
	OnBehalfOfIP string
}

// SendLoginCodeRequest is the input for AuthClient.SendLoginCode (SPEC §X.4a,
// issuer ADR-116). Identifier is a strict E.164 phone number; DeliveryMode is
// DeliveryModeSMS or DeliveryModeWhatsApp (required, no default, no fallback).
// With DeliveryModeEmail (issuer ADR-123) Identifier is an email address instead; that works only
// when the realm's owner turned email_otp_login_enabled on (else 403 method_not_enabled), never
// on RealmID's own realm. RealmID has no captcha on this route: run your own first.
// TenantID is an optional hint; send the same one to OTPLogin. OnBehalfOfIP is
// the END USER's IP, sent as X-On-Behalf-Of-IP: without it only the per-phone
// limit applies; when set it must parse as IPv4/IPv6 (else 400
// invalid_on_behalf_of_ip).
type SendLoginCodeRequest struct {
	Identifier   string
	DeliveryMode string
	TenantID     string
	OnBehalfOfIP string
}

// SendLoginCodeResponse is the bare 202 body. SentIfRegistered is ALWAYS true:
// it does not say whether the number belongs to anyone.
type SendLoginCodeResponse struct {
	SentIfRegistered bool `json:"sent_if_registered"`
}

// MFAVerifyOTPRequest is the input for AuthClient.MFAVerifyOTP (partner
// OTP proposal §3.2.2). The MFA challenge token comes from the prior
// /auth/login response; Presented is the OTP value the user typed.
type MFAVerifyOTPRequest struct {
	MFAToken     string
	Presented    string
	OnBehalfOfIP string
	// RefreshToken: see MFAVerifyRequest.RefreshToken.
	RefreshToken string
}

// SendLoginCode asks RealmID to send a sign-in code by SMS or WhatsApp to a
// person who is NOT signed in (SPEC §X.4a, ADR-116): POST /auth/otp/send-login
// with the platform token. The reply is enumeration-safe by design, so show the
// same text whether or not the number is registered, then call OTPLogin with the
// same Identifier (and TenantID). The 202 body is bare, not {"data":…}.
func (a *AuthClient) SendLoginCode(ctx ctxpkg.Context, req SendLoginCodeRequest) (*SendLoginCodeResponse, error) {
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	headers := map[string]string{}
	if req.OnBehalfOfIP != "" {
		headers["X-On-Behalf-Of-IP"] = req.OnBehalfOfIP
	}
	body := map[string]any{
		"identifier":    req.Identifier,
		"delivery_mode": req.DeliveryMode,
	}
	if req.TenantID != "" {
		body["tenant_id"] = req.TenantID
	}
	var resp SendLoginCodeResponse
	if err := a.realm.http.do(ctx, requestOptions{
		Method:  "POST",
		Path:    "/auth/otp/send-login",
		Bearer:  tok,
		Body:    body,
		Headers: headers,
	}, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

// OTPLogin exchanges an identifier + manager-issued OTP for a realm-
// scoped session. Single-factor variant of the partner OTP primitive
// (proposal §3.2.1). Gated server-side by realms.config.otp_login_enabled.
func (a *AuthClient) OTPLogin(ctx ctxpkg.Context, req OTPLoginRequest) (*Session, error) {
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	headers := map[string]string{}
	origin := req.Origin
	if origin == "" {
		origin = a.realm.cfg.Origin
	}
	if origin == "" {
		if info, ierr := a.realm.info.Info(ctx); ierr == nil {
			origin = inferOrigin(info)
		}
	}
	if origin != "" {
		headers["Origin"] = origin
	}
	if req.OnBehalfOfIP != "" {
		headers["X-On-Behalf-Of-IP"] = req.OnBehalfOfIP
	}
	// ADR-051: canonical grant_type, not the deprecated `method` field.
	body := map[string]any{
		"realm_id":   a.realm.realmID,
		"grant_type": grantOTP,
		"identifier": req.Identifier,
		"presented":  req.Presented,
	}
	if req.TenantID != "" {
		body["tenant_id"] = req.TenantID
	}
	// No role_permissions here, deliberately. The field narrows a USER API KEY's
	// stored cap (ADR-100 D5), and an OTP login is not key-derived — there is no
	// cap for it to intersect with, so accepting one would be a knob that does
	// nothing. Add it only if a grant appears that can produce a capped token.
	var resp Session
	if err := a.realm.http.do(ctx, requestOptions{
		Method:  "POST",
		Path:    "/auth/login",
		Bearer:  tok,
		Body:    body,
		Headers: headers,
	}, &resp); err != nil {
		return nil, err
	}
	for i := range resp.Tenants {
		if resp.Tenants[i].ID == "" && resp.Tenants[i].IDLegacy != "" {
			resp.Tenants[i].ID = resp.Tenants[i].IDLegacy
		}
	}
	// R62: login never yields an access token; drop one a stray issuer sends, so the mint below
	// (always /auth/token) is the only source of the session's access token.
	resp.AccessToken = ""
	// ADR-102 D10 — an OTP login is a login: once the tenant is settled the
	// derived-claims handlers run and the session is re-minted. Added when the
	// AST-derived lane guard found this lane uncovered; the defect report that
	// prompted the guard named only MFAVerify, and a hand-written list had said
	// "three call sites" for months.
	if tenantID := settledTenant(&resp); tenantID != "" {
		if err := a.mintProductRoles(ctx, &resp, FlowOTP, tenantID, nil); err != nil {
			return nil, &LoginMintError{Session: &resp, TenantID: tenantID, Err: err}
		}
	}
	return &resp, nil
}

// ServiceAccountOTPLoginRequest is the input to AuthClient.ServiceAccountOTPLogin. TenantID is
// REQUIRED (owner ruling Q3, 2026-10-29): a bot has no login walk to settle a tenant.
type ServiceAccountOTPLoginRequest struct {
	Identifier string
	Presented  string
	TenantID   string
}

// ServiceAccountOTPLogin pairs a SERVICE ACCOUNT by OTP in ONE call to POST /auth/token
// (/auth/token/partial on a split realm) with grant_type=otp and a required tenant_id, and returns
// the access and refresh tokens. It never touches /auth/login, which stays people-only. A missing
// TenantID is refused before the request leaves, as the issuer's 400 missing_tenant_id would be.
// People keep using OTPLogin.
func (a *AuthClient) ServiceAccountOTPLogin(ctx ctxpkg.Context, req ServiceAccountOTPLoginRequest) (*MintResult, error) {
	if req.TenantID == "" {
		return nil, &RealmError{
			Code: ErrCodeBadRequest, HTTPStatus: http.StatusBadRequest,
			Message: "tenant_id is required for a service-account OTP login",
			Details: map[string]any{"server_code": "missing_tenant_id"},
		}
	}
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	body := map[string]any{
		"realm_id":   a.realm.realmID,
		"grant_type": grantOTP,
		"identifier": req.Identifier,
		"presented":  req.Presented,
		"tenant_id":  req.TenantID,
	}
	if a.realm.split != nil {
		return a.realm.splitToken(ctx, tok, body)
	}
	var resp MintResult
	if err := a.realm.http.do(ctx, requestOptions{Method: "POST", Path: "/auth/token", Bearer: tok, Body: body}, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

// WorkloadLoginRequest is the input to AuthClient.WorkloadLogin (SPEC §17.4).
// No released server has workload links yet.
type WorkloadLoginRequest struct {
	SubjectToken string // the workload's identity token (OIDC JWT). Required.
	BindingID    string // the link id. Required.
	OnBehalfOfIP string // optional: the workload's IP, sent as X-On-Behalf-Of-IP
}

// WorkloadLogin signs a customer's workload in as the service account its link
// names (SPEC §17.4): ONE call to POST /auth/token (/auth/token/partial on a
// split realm). No organization is sent, it comes from the link, and there is
// no refresh token: fetch a new identity token and call again. Sent exactly
// once, so `409 assertion_replayed` reaches the caller.
//
// Read Details["server_code"] before Code: a refusal of the PLATFORM's own token
// also arrives as `unauthorized`, and there the name is in server_code. A
// caller handing the token to a customer MUST refuse a SubjectType other than
// "service".
// No released server has workload links yet.
func (a *AuthClient) WorkloadLogin(ctx ctxpkg.Context, req WorkloadLoginRequest) (*MintResult, error) {
	// Refused locally: without a link id the issuer searches, and on a
	// platform's realm answers a bare 401 that names no cause.
	missing := ""
	switch {
	case req.BindingID == "":
		missing = "missing_binding_id"
	case req.SubjectToken == "":
		missing = "missing_subject_token"
	}
	if missing != "" {
		return nil, &RealmError{
			Code: ErrCodeBadRequest, HTTPStatus: http.StatusBadRequest,
			Message: "a link id and a subject token are required for a workload login",
			Details: map[string]any{"server_code": missing},
		}
	}
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, markPlatformTokenUnavailable(err)
	}
	headers := map[string]string{}
	if req.OnBehalfOfIP != "" {
		headers["X-On-Behalf-Of-IP"] = req.OnBehalfOfIP
	}
	body := map[string]any{
		"grant_type":         grantTokenExchange,
		"subject_token":      req.SubjectToken,
		"subject_token_type": subjectTokenTypeJWT,
		"binding_id":         req.BindingID,
		"platform_id":        a.realm.realmID,
	}
	if a.realm.split != nil {
		return a.realm.splitToken(ctx, tok, body, headers)
	}
	var resp MintResult
	if err := a.realm.http.do(ctx, requestOptions{Method: "POST", Path: "/auth/token", Bearer: tok, Body: body, Headers: headers}, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

// markPlatformTokenUnavailable names a bare `unauthorized` from the handle's OWN
// platform-token mint, which otherwise reads exactly like a refused identity
// token (SPEC §17.4 rule 7). The error is copied: callers joined on one
// in-flight mint share it.
func markPlatformTokenUnavailable(err error) error {
	var re *RealmError
	if !errors.As(err, &re) || re.Code != ErrCodeUnauthorized {
		return err
	}
	if _, stated := re.Details["server_code"]; stated {
		return err
	}
	out := *re
	out.Details = map[string]any{"server_code": "platform_token_unavailable"}
	for k, v := range re.Details {
		out.Details[k] = v
	}
	return &out
}

// PasswordLoginRequest is the input to AuthClient.PasswordLogin (ADR-104).
type PasswordLoginRequest struct {
	// Identifier is an email, an E.164 phone, or a USERNAME.
	//
	// It is CLASSIFIED ONCE by the issuer, never tried as several kinds in
	// turn: a fallthrough would let a string valid as two kinds resolve
	// differently depending on which store answered first — a nondeterministic
	// identity. The three grammars are disjoint by construction.
	Identifier string
	Presented  string
	// NewPassword changes the password at sign-in (SPEC §4.1.8): set it only
	// after a `403 password_must_change`, with Presented = the current
	// password. Sent as `new_password`; empty is omitted from the wire.
	NewPassword string
	Origin      string
	// TenantID is OPTIONAL for an email or phone and LOAD-BEARING for a
	// USERNAME.
	//
	// Usernames are unique per TENANT, not per realm — `alice` in two orgs is
	// routinely two people — so a username alone does not identify a principal.
	// The issuer resolves the tenant as: this field if present, else the tenant
	// bound to the request's host. EXPLICIT WINS, including when the two
	// disagree: a partner BFF is server-side and its Origin is its own, not the
	// end user's org, so an Origin-wins rule would make BFF-fronted username
	// login unimplementable without one host per org.
	//
	// Neither source yielding one is `400 tenant_required` — a NAMED code, not a
	// credential failure, because it is an integration mistake rather than a
	// wrong password. The SDK does NOT guess a tenant and does not fall back to
	// Tenants[0].
	TenantID string
	// TenantCode is the organization's company code, for a person who typed it:
	// send it in place of TenantID. Sent as `tenant_code`, as you set it; empty
	// is omitted from the wire. The issuer answers `400 ambiguous_tenant` when
	// both are sent.
	TenantCode string
	// OnBehalfOfIP is the END USER's IP, sent as X-On-Behalf-Of-IP, so that the
	// issuer counts its per-address sign-in limits against that person and not
	// against your server. Empty sends no header.
	OnBehalfOfIP string
}

// PasswordLogin signs a principal in with a native username/password
// credential (ADR-104).
//
// Every failure collapses to `401 invalid_credentials` — an unknown handle, a
// user with no credential row, a wrong password, a stored algorithm this issuer
// cannot verify. Reporting "this account has no password set" separately would
// tell a prober which accounts are password-enabled.
//
// ⚠️ `403 password_must_change` is DIFFERENT and is not collapsed: the password
// was CORRECT, but an administrator set it, so it is an assertion rather than a
// proof. The holder replaces it IN THE SAME CALL that signs them in: resend the
// identical request with NewPassword added (Presented is then the CURRENT,
// temporary password). Send NewPassword only after that 403; the SDK does not
// pre-validate its length (the issuer owns the rule: password_too_short /
// password_too_long arrive as Details["server_code"], password_unchanged and
// password_change_not_required are typed). Success is an ordinary login and
// revokes every other session of the membership. A 5xx may leave the NEW
// password in force: retry with Presented = the new password and NO NewPassword.
// The SDK never retries this call.
//
// A `kind=service` account cannot hold a password: its lanes are `api_key` and
// `otp`/`view_bff` (ADR-071), and a service account with a human-chosen secret
// is a shared password by another name.
//
// Like OTPLogin, this takes no RolePermissions: that field narrows a USER API
// KEY's stored cap (ADR-100 D5) and a password login is not key-derived, so
// accepting one would be a knob that does nothing.
func (a *AuthClient) PasswordLogin(ctx ctxpkg.Context, req PasswordLoginRequest) (*Session, error) {
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	headers := map[string]string{}
	origin := req.Origin
	if origin == "" {
		origin = a.realm.cfg.Origin
	}
	if origin == "" {
		if info, ierr := a.realm.info.Info(ctx); ierr == nil {
			origin = inferOrigin(info)
		}
	}
	if origin != "" {
		headers["Origin"] = origin
	}
	body := map[string]any{
		"realm_id":   a.realm.realmID,
		"grant_type": grantPassword,
		"identifier": req.Identifier,
		"presented":  req.Presented,
	}
	if req.NewPassword != "" {
		body["new_password"] = req.NewPassword
	}
	if req.TenantID != "" {
		body["tenant_id"] = req.TenantID
	}
	if req.TenantCode != "" {
		body["tenant_code"] = req.TenantCode
	}
	if req.OnBehalfOfIP != "" {
		headers["X-On-Behalf-Of-IP"] = req.OnBehalfOfIP
	}
	return a.passwordShapedLogin(ctx, "/auth/login", tok, body, headers)
}

// passwordShapedLogin POSTs to a route whose success body is EXACTLY the
// password grant's (PasswordLogin; AcceptInvitation, ADR-117 D6) and finishes it
// the one way: revoked-sid write-through, tenant-ref and user-summary fill-in,
// product-roles mint. One completion path so the two lanes cannot drift.
func (a *AuthClient) passwordShapedLogin(ctx ctxpkg.Context, path, tok string, body map[string]any, headers map[string]string) (*Session, error) {
	return a.passwordShapedLoginFlow(ctx, path, tok, body, headers, FlowPassword)
}

// passwordShapedLoginFlow is passwordShapedLogin with the flow the hook is told
// (PasskeyLogin reports FlowPasskey; every other caller reports FlowPassword).
func (a *AuthClient) passwordShapedLoginFlow(ctx ctxpkg.Context, path, tok string, body map[string]any, headers map[string]string, flow AuthFlow) (*Session, error) {
	var wire struct {
		Session
		RevokedSIDs any `json:"revoked_sids"`
	}
	if err := a.realm.http.do(ctx, requestOptions{
		Method:  "POST",
		Path:    path,
		Bearer:  tok,
		Body:    body,
		Headers: headers,
	}, &wire); err != nil {
		return nil, err
	}
	resp := wire.Session
	// ADR-104 R-e: the change at sign-in ended the holder's other sessions; write
	// them into the SessionStore like Logout does so local verify refuses them.
	resp.RevokedSIDs = logoutSessionIDs("", wire.RevokedSIDs)
	a.revokeLocally(ctx, resp.RevokedSIDs)
	for i := range resp.Tenants {
		if resp.Tenants[i].ID == "" && resp.Tenants[i].IDLegacy != "" {
			resp.Tenants[i].ID = resp.Tenants[i].IDLegacy
		}
	}
	// R62: login never yields an access token; drop one a stray issuer sends, so the mint below
	// (always /auth/token) is the only source of the session's access token.
	resp.AccessToken = ""
	// ADR-102 D10 — same mint rule as Login: once the tenant is settled the
	// product-roles handler runs and the session is re-minted. A password login
	// is a login, so it must not be the one lane that returns a role-blind token.
	if tenantID := settledTenant(&resp); tenantID != "" {
		if err := a.mintProductRoles(ctx, &resp, flow, tenantID, nil); err != nil {
			return nil, &LoginMintError{Session: &resp, TenantID: tenantID, Err: err}
		}
	}
	return &resp, nil
}

// MFAVerifyOTP completes an otp_internal second-factor challenge. Same
// response shape as Login. The first-factor login response carries an
// `mfa_challenge_token` and a `methods` list including "otp_internal"
// when the user is enrolled (per-user mfa_methods or per-role
// required_mfa_methods, gated by realms.config.otp_mfa_enabled).
func (a *AuthClient) MFAVerifyOTP(ctx ctxpkg.Context, req MFAVerifyOTPRequest) (*Session, error) {
	return a.MFAVerify(ctx, MFAVerifyRequest{
		ChallengeToken: req.MFAToken,
		Code:           req.Presented,
		Method:         otpMethodMFA,
		OnBehalfOfIP:   req.OnBehalfOfIP,
		RefreshToken:   req.RefreshToken,
	})
}

// MFAVerify completes an MFA challenge. Same response shape as Login. When
// req.RefreshToken is set it runs under the per-session refresh lock (see
// MFAVerifyRequest.RefreshToken).
func (a *AuthClient) MFAVerify(ctx ctxpkg.Context, req MFAVerifyRequest) (*Session, error) {
	var out *Session
	err := a.realm.withSessionLock(ctx, req.RefreshToken, func(c ctxpkg.Context) (string, error) {
		var err error
		out, err = a.mfaVerify(c, req)
		return rotatedRefreshToken(out, err), err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (a *AuthClient) mfaVerify(ctx ctxpkg.Context, req MFAVerifyRequest) (*Session, error) {
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	method := req.Method
	if method == "" {
		method = "totp"
		if len(req.Credential) > 0 {
			method = "passkey"
		}
	}
	if (len(req.Credential) > 0 && (req.Code != "" || method != "passkey")) || (method == "passkey" && len(req.Credential) == 0) {
		return nil, &RealmError{Code: ErrCodeBadRequest, Message: "mfa verify: a passkey answer takes a credential and no code; a code answer takes no credential"}
	}
	body := map[string]any{
		"realm_id":            a.realm.realmID,
		"mfa_challenge_token": req.ChallengeToken,
		"method":              method,
	}
	if len(req.Credential) > 0 {
		body["ceremony_id"] = req.CeremonyID
		body["credential"] = req.Credential // json.RawMessage: marshalled verbatim
		if req.EmailRecoveryCodes {
			body["email_recovery_codes"] = true
		}
	} else {
		body["code"] = req.Code
	}
	headers := map[string]string{}
	if req.OnBehalfOfIP != "" {
		headers["X-On-Behalf-Of-IP"] = req.OnBehalfOfIP
	}
	var resp Session
	if err := a.realm.http.do(ctx, requestOptions{
		Method:  "POST",
		Path:    "/auth/mfa/verify",
		Bearer:  tok,
		Body:    body,
		Headers: headers,
	}, &resp); err != nil {
		return nil, err
	}
	if err := a.finishMFASession(ctx, &resp, FlowMFAVerify); err != nil {
		return nil, err
	}
	return &resp, nil
}

// Logout revokes a refresh token. If req.RefreshToken is empty, the
// caller's cookie / current session is used (server-side).
//
// When req.AccessToken is set AND a RevocationCache is configured on the
// Realm, the access token's jti is added to the cache on successful
// logout — bridging the gap between user logout and the access token's
// stateless natural expiry (ADR-041 follow-up). Failure to push to the
// cache does NOT fail the logout call; the server-side refresh
// revocation is the load-bearing operation.
func (a *AuthClient) Logout(ctx ctxpkg.Context, req *LogoutRequest) error {
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return err
	}
	body := map[string]any{"realm_id": a.realm.realmID}
	if req != nil && req.RefreshToken != "" {
		body["refresh_token"] = req.RefreshToken
	}
	if req != nil && req.All {
		body["all"] = true
	}
	var resp struct {
		SID         string `json:"sid"`
		RevokedSIDs any    `json:"revoked_sids"`
	}
	callErr := a.realm.http.do(ctx, requestOptions{
		Method: "POST",
		Path:   "/auth/logout",
		Bearer: tok,
		Body:   body,
	}, &resp)
	// SPEC §10.1 step 3: the issuer NAMES the session(s) to revoke (`sid`, and
	// `revoked_sids` for all=true). Failing that, a VERIFIED, UNEXPIRED bearer.
	// Anything else revokes nothing locally.
	ids := logoutSessionIDs(resp.SID, resp.RevokedSIDs)
	if len(ids) == 0 && req != nil && req.AccessToken != "" {
		if claims, verr := a.realm.Verify(ctx, req.AccessToken, nil); verr == nil {
			if k := claims.SessionKey(); k != "" {
				ids = []string{k}
			}
		}
	}
	a.revokeLocally(ctx, ids)
	return callErr
}

// revokeLocally writes each session id into the partner's SessionStore (and the
// RevocationCache when configured). The one copy of the policy shared by Logout
// and the whole-identity revokes (ADR-104 R-e): a store write error is logged by
// TokensClient.RevokeSession and never returned.
func (a *AuthClient) revokeLocally(ctx ctxpkg.Context, ids []string) {
	for _, id := range ids {
		a.realm.Tokens.RevokeSession(ctx, id)
		if a.realm.revocation != nil {
			rctx, rcancel := freshCtx(ctx)
			_ = a.realm.revocation.Revoke(rctx, id, a.realm.Tokens.until())
			rcancel()
		}
	}
}

// logoutSessionIDs merges the logout response's `sid` with `revoked_sids`,
// de-duplicated, skipping empties. A non-list `revoked_sids` is ignored.
func logoutSessionIDs(sid string, revoked any) []string {
	var out []string
	seen := map[string]bool{}
	add := func(s string) {
		if s != "" && !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	add(sid)
	if list, ok := revoked.([]any); ok {
		for _, v := range list {
			if s, ok := v.(string); ok {
				add(s)
			}
		}
	}
	return out
}

// RevokeSession removes a session by id. The caller identifies the
// user either via a user-bearer JWT (legacy / public-client realms) or
// via UserID + the SDK's platform token (BFF realms; ADR-041 §7).
func (a *AuthClient) RevokeSession(ctx ctxpkg.Context, req RevokeSessionRequest) error {
	bearer, headers, err := a.resolveOnBehalfOf(ctx, req.UserID, req.OnBehalfOfIP, true)
	if err != nil {
		return err
	}
	return a.realm.http.do(ctx, requestOptions{
		Method:  "DELETE",
		Path:    "/auth/sessions/" + url.PathEscape(req.SessionID),
		Bearer:  bearer,
		Headers: headers,
	}, nil)
}

// ListSessions iterates sessions for the user named in req. The SDK
// sends the platform token plus X-User-Token (WithUserToken) and, when UserID
// is set, X-On-Behalf-Of-User (R60).
func (a *AuthClient) ListSessions(ctx ctxpkg.Context, req ListSessionsRequest) iter.Seq2[*SessionInfo, error] {
	return func(yield func(*SessionInfo, error) bool) {
		bearer, headers, err := a.resolveOnBehalfOf(ctx, req.UserID, req.OnBehalfOfIP, true)
		if err != nil {
			yield(nil, err)
			return
		}
		var cursor string
		for {
			q := map[string]string{}
			if cursor != "" {
				q["cursor"] = cursor
			}
			if req.Limit > 0 {
				q["limit"] = strconv.Itoa(req.Limit)
			}
			var raw map[string]any
			if err := a.realm.http.do(ctx, requestOptions{
				Method:  "GET",
				Path:    "/auth/sessions",
				Bearer:  bearer,
				Query:   q,
				Headers: headers,
			}, &raw); err != nil {
				yield(nil, err)
				return
			}
			items, next, err := decodeSessionPage(raw)
			if err != nil {
				yield(nil, err)
				return
			}
			for i := range items {
				if !yield(&items[i], nil) {
					return
				}
			}
			if next == "" {
				return
			}
			cursor = next
		}
	}
}

func decodeSessionPage(raw map[string]any) ([]SessionInfo, string, error) {
	// Accept both the locked {items, next_cursor} envelope and the
	// legacy flat {sessions: [...]} shape (no pagination).
	itemsRaw, hasItems := raw["items"]
	if !hasItems {
		if alt, ok := raw["sessions"]; ok {
			itemsRaw = alt
		} else {
			return nil, "", &RealmError{Code: ErrCodeServerError, Message: "session list missing items"}
		}
	}
	arr, ok := itemsRaw.([]any)
	if !ok {
		return nil, "", &RealmError{Code: ErrCodeServerError, Message: "session list items not an array"}
	}
	out := make([]SessionInfo, 0, len(arr))
	for _, x := range arr {
		obj, ok := x.(map[string]any)
		if !ok {
			continue
		}
		out = append(out, SessionInfo{
			ID:         strField(obj, "id"),
			CreatedAt:  intField(obj, "created_at"),
			LastUsedAt: intField(obj, "last_seen_at"),
			UserAgent:  strField(obj, "user_agent"),
			IP:         strField(obj, "ip"),
			DeviceName: strField(obj, "device_name"),
			Origin:     strField(obj, "origin"),
		})
	}
	next, _ := raw["next_cursor"].(string)
	return out, next, nil
}

// headerSafeDeviceName removes the characters an HTTP header field value cannot
// carry (C0 controls and DEL). It is NOT a policy check: the issuer's
// sanitizeDeviceName strips the same class AND caps the value at 120
// characters, and the cap stays there — a client-side copy of a server policy
// drifts the day either side changes.
//
// It exists because the transport refuses such a value outright: net/http fails
// the request with "invalid header field value" (measured, not assumed), as
// undici and the JDK client do, so a label containing a newline never arrived
// sanitized — the whole login failed with an error naming the network rather
// than the argument. Stripping here yields exactly the value the server would
// have stored.
func headerSafeDeviceName(s string) string {
	return strings.TrimSpace(strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, s))
}

func strField(m map[string]any, k string) string {
	if v, ok := m[k].(string); ok {
		return v
	}
	return ""
}

// intField reads a unix-seconds timestamp from a generically-decoded JSON
// object. encoding/json decodes numbers into float64 for map[string]any, so
// that is the live path; the other cases are defensive (a json.Number-mode
// decoder, or a server that ever emits the value as a numeric string).
func intField(m map[string]any, k string) int64 {
	switch v := m[k].(type) {
	case float64:
		return int64(v)
	case int64:
		return v
	case string:
		n, _ := strconv.ParseInt(v, 10, 64)
		return n
	}
	return 0
}

// inferOrigin derives a value for the Origin header from realm metadata.
func inferOrigin(info *RealmInfo) string {
	if info == nil {
		return ""
	}
	host := info.Audience
	if host == "" {
		host = info.Domain
	}
	if host == "" {
		return ""
	}
	if strings.HasPrefix(host, "http://") || strings.HasPrefix(host, "https://") {
		return host
	}
	return "https://" + host
}

// MintMFAChallenge calls POST /auth/mfa/challenge to mint a step-up
// challenge token for the user whose verified access token rides in X-User-Token
// (escort form, R60): put it there with WithUserToken(ctx, jwt). The platform
// token is the bearer. With no user token in ctx the call is refused locally as
// ErrActorRequired. Used by the middleware when an MFA-protected route receives
// a token that lacks fresh MFA proof. Returns ("", nil, error) when the server
// hasn't shipped the endpoint yet — the middleware downgrades to a generic 412
// envelope without a pre-minted challenge.
func (a *AuthClient) MintMFAChallenge(ctx ctxpkg.Context, req MFAChallengeRequest) (string, []string, error) {
	if userTokenFrom(ctx) == "" {
		return "", nil, newActorRequired()
	}
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return "", nil, err
	}
	headers := map[string]string{}
	if req.OnBehalfOfIP != "" {
		headers["X-On-Behalf-Of-IP"] = req.OnBehalfOfIP
	}
	var resp struct {
		MFAChallengeToken string   `json:"mfa_challenge_token"`
		Methods           []string `json:"methods"`
	}
	if err := a.realm.http.do(ctx, requestOptions{
		Method: "POST",
		Path:   "/auth/mfa/challenge",
		// Empty body — the X-User-Token identifies user, session, and realm.
		Body:    map[string]string{},
		Bearer:  tok,
		Headers: headers,
	}, &resp); err != nil {
		return "", nil, err
	}
	return resp.MFAChallengeToken, resp.Methods, nil
}

// resolveOnBehalfOf picks the bearer + headers for endpoints that act on a
// specific user, in the escort form (R60): the realm's platform token is ALWAYS
// the bearer, and the actor's token rides as X-User-Token (from
// WithUserToken(ctx, …); httpClient.do attaches it). There is no mode that puts
// a user token in the bearer slot. onBehalfOfIP, when set, rides as
// X-On-Behalf-Of-IP for per-IP rate-limit attribution (ADR-050 plan §8.2).
//
// idAssertsIdentity distinguishes the two meanings userID carries on the wire.
// On the sessions + MFA-self routes the actor IS the identity, so a call with
// no X-User-Token is refused locally as ErrActorRequired (R61, R86) rather than
// issuing a request that cannot succeed. On the OTP routes userID is a DOMAIN
// PARAMETER — the OTP subject, read straight off the header — so either it or
// an actor token must be present.
func (a *AuthClient) resolveOnBehalfOf(ctx ctxpkg.Context, userID, onBehalfOfIP string, idAssertsIdentity bool) (string, map[string]string, error) {
	if idAssertsIdentity {
		if userTokenFrom(ctx) == "" {
			return "", nil, newActorRequired()
		}
	} else if userID == "" && userTokenFrom(ctx) == "" {
		return "", nil, newActorRequired()
	}
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return "", nil, err
	}
	headers := map[string]string{}
	if onBehalfOfIP != "" {
		headers["X-On-Behalf-Of-IP"] = onBehalfOfIP
	}
	if userID != "" {
		headers["X-On-Behalf-Of-User"] = userID
	}
	return tok, headers, nil
}
