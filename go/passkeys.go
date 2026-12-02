package realmid

// Passkey (WebAuthn) client surface, SPEC §16.2, §16.3, §16.11. Ceremony JSON (`public_key`,
// `credential`) travels as opaque json.RawMessage, byte for byte: the SDK never re-encodes it, so a
// field it does not know survives (§4.1.4). Every route below answers a BARE object (the issuer
// handlers return raw(...), issuer/internal/httpapi/passkeys_self.go, passkey_mfa.go, passkey_admin.go).

import (
	ctxpkg "context"
	"encoding/json"
	"net/http"
	"net/url"
	"time"
)

// PasskeyCeremony is the answer of every ceremony-begin route (swagger `PasskeyCeremony`).
// ExpiresAt is an RFC 3339 date-time on the wire, the only passkey timestamp that is not unix seconds.
// MFAChallengeToken is set only by Auth.MFAEnrollPasskeyOptions (an ENROLL-scoped challenge).
type PasskeyCeremony struct {
	CeremonyID        string          `json:"ceremony_id"`
	PublicKey         json.RawMessage `json:"public_key"`
	ExpiresAt         time.Time       `json:"expires_at"`
	MFAChallengeToken string          `json:"mfa_challenge_token,omitempty"`
}

// Passkey is one registered passkey (SPEC §16.11). CreatedAt / LastUsedAt are unix seconds; LastUsedAt 0
// = never used. RecoveryCodes (shown once, F4) and RecoveryCodesEmailed appear only on the
// register-finish answer; RecoveryCodesEmailed is nil unless the opt-in was sent AND codes were issued,
// and a non-nil false means "not sent".
type Passkey struct {
	Type                 string   `json:"type,omitempty"`
	ID                   string   `json:"id"`
	Name                 string   `json:"name"`
	AAGUID               string   `json:"aaguid,omitempty"`
	AuthenticatorName    string   `json:"authenticator_name,omitempty"`
	CreatedAt            int64    `json:"created_at"`
	LastUsedAt           int64    `json:"last_used_at,omitempty"`
	BackupEligible       bool     `json:"backup_eligible"`
	BackupState          bool     `json:"backup_state"`
	Transports           []string `json:"transports"`
	State                string   `json:"state"` // "active" | "orphaned"
	RPID                 string   `json:"rp_id"`
	SignIn               bool     `json:"sign_in,omitempty"`
	RecoveryCodes        []string `json:"recovery_codes,omitempty"`
	RecoveryCodesEmailed *bool    `json:"recovery_codes_emailed,omitempty"`
}

func passkeyFromAuthenticator(a Authenticator) Passkey {
	return Passkey{
		Type: a.Type, ID: a.ID, Name: a.Name, AAGUID: a.AAGUID, AuthenticatorName: a.AuthenticatorName,
		CreatedAt: a.CreatedAt, LastUsedAt: a.LastUsedAt, BackupEligible: a.BackupEligible,
		BackupState: a.BackupState, Transports: a.Transports, State: a.State, RPID: a.RPID, SignIn: a.SignIn,
	}
}

// PasskeyRevokeResult is the answer of Tenants.Users.RevokePasskeys.
type PasskeyRevokeResult struct {
	Revoked         int `json:"revoked"`
	SessionsRevoked int `json:"sessions_revoked"`
}

// PasskeyLoginOptionsRequest starts a passkey sign-in. TenantID optionally pins an org.
type PasskeyLoginOptionsRequest struct {
	TenantID     string
	OnBehalfOfIP string
}

// PasskeyLoginRequest finishes a passkey sign-in. Credential is the browser's AuthenticationResponseJSON,
// passed through unchanged.
type PasskeyLoginRequest struct {
	CeremonyID   string
	Credential   json.RawMessage
	TenantID     string
	OnBehalfOfIP string
	Origin       string // optional override of the SDK-derived Origin header
	DeviceName   string
}

// MFAPasskeyOptionsRequest starts the passkey answer to an MFA challenge.
type MFAPasskeyOptionsRequest struct {
	ChallengeToken string
	OnBehalfOfIP   string
}

// MFAEnrollPasskeyRequest starts enrolling a passkey as the FIRST MFA factor (refresh-authed, like
// SelfEnrollMFA). UserToken is sent as X-User-Token when set (needed after first login).
type MFAEnrollPasskeyRequest struct {
	RefreshToken string
	UserToken    string
	// TenantID is REQUIRED: the issuer never guesses the membership (owner ruling Q-W3c-1). An empty
	// value is refused locally as bad_request / missing_tenant_id, with no HTTP call.
	TenantID string
	// OnBehalfOfIP is the END USER's IP, sent as X-On-Behalf-Of-IP like the other begin calls: the issuer
	// rate-limits this route per IP, so without it every user behind a BFF shares one bucket.
	OnBehalfOfIP string
}

// PasskeyRegisterRequest finishes a registration. EmailRecoveryCodes is the person's opt-in, sent only
// when true and never defaulted on.
type PasskeyRegisterRequest struct {
	MeAuth
	CeremonyID         string
	Credential         json.RawMessage
	Name               string
	EmailRecoveryCodes bool
}

// PasskeyRenameRequest renames a passkey (name 1-120).
type PasskeyRenameRequest struct {
	MeAuth
	ID, Name string
}

// PasskeyDeleteRequest removes a passkey. Step-up (412) is the issuer's gate; the caller answers it.
type PasskeyDeleteRequest struct {
	MeAuth
	ID string
}

// PasskeysClient is realm.Me.Passkeys (SPEC §16.3). Every call carries the person's token as
// X-User-Token beside the platform bearer, like every realm.Me call.
type PasskeysClient struct {
	me *MeClient
}

func (a *AuthClient) ceremony(ctx ctxpkg.Context, path string, body map[string]any, ip string, headers map[string]string, bearer string) (*PasskeyCeremony, error) {
	if headers == nil {
		headers = map[string]string{}
	}
	if ip != "" {
		headers["X-On-Behalf-Of-IP"] = ip
	}
	var out PasskeyCeremony
	if err := a.realm.http.do(ctx, requestOptions{
		Method: "POST", Path: path, Bearer: bearer, Body: body, Headers: headers,
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// PasskeyLoginOptions starts a passkey sign-in via POST /auth/passkeys/login/begin (anonymous: platform
// bearer, no actor). The options carry an EMPTY allowCredentials (discoverable credentials).
func (a *AuthClient) PasskeyLoginOptions(ctx ctxpkg.Context, req PasskeyLoginOptionsRequest) (*PasskeyCeremony, error) {
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	body := map[string]any{}
	if req.TenantID != "" {
		body["tenant_id"] = req.TenantID
	}
	return a.ceremony(ctx, "/auth/passkeys/login/begin", body, req.OnBehalfOfIP, nil, tok)
}

// MFAPasskeyOptions starts the passkey answer to an MFA challenge via POST /auth/mfa/passkey/begin; the
// challenge token in the body is the credential.
func (a *AuthClient) MFAPasskeyOptions(ctx ctxpkg.Context, req MFAPasskeyOptionsRequest) (*PasskeyCeremony, error) {
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	body := map[string]any{"mfa_challenge_token": req.ChallengeToken}
	return a.ceremony(ctx, "/auth/mfa/passkey/begin", body, req.OnBehalfOfIP, nil, tok)
}

// MFAEnrollPasskeyOptions starts enrolling a passkey as the first MFA factor via
// POST /auth/mfa/enroll/passkey/begin. Like SelfEnrollMFA it is refresh-authed (refresh token in the
// body, no per-session lock: it does not rotate); TenantID is required (see MFAEnrollPasskeyRequest). The answer carries an ENROLL-scoped
// MFAChallengeToken; finish with MFAVerify{ChallengeToken, Method: "passkey", CeremonyID, Credential}.
func (a *AuthClient) MFAEnrollPasskeyOptions(ctx ctxpkg.Context, req MFAEnrollPasskeyRequest) (*PasskeyCeremony, error) {
	if req.TenantID == "" {
		return nil, &RealmError{
			Code: ErrCodeBadRequest, HTTPStatus: http.StatusBadRequest,
			Message: "tenant_id is required to enrol a passkey as an MFA factor",
			Details: map[string]any{"server_code": "missing_tenant_id"},
		}
	}
	tok, err := a.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	var headers map[string]string
	if req.UserToken != "" {
		headers = map[string]string{"X-User-Token": req.UserToken}
	}
	return a.ceremony(ctx, "/auth/mfa/enroll/passkey/begin", map[string]any{"refresh_token": req.RefreshToken, "tenant_id": req.TenantID}, req.OnBehalfOfIP, headers, tok)
}

// PasskeyLogin finishes a passkey sign-in via POST /auth/login grant_type=passkey. It runs the SAME tail
// as PasswordLogin (login, then the product-roles mint once the tenant is settled; a mint failure hands
// the session back as *LoginMintError). A tenant pick after a multi-org login is the ordinary one: settle
// it with Session.SelectTenant / CompleteLogin, or send TenantID. Typed refusals: ErrPasskeySignInDisabled,
// ErrPasskeyWrongOrg, ErrPasskeySecondFactorOnly. A credential is single-use: never retry it.
func (a *AuthClient) PasskeyLogin(ctx ctxpkg.Context, req PasskeyLoginRequest) (*Session, error) {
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
	if label := headerSafeDeviceName(req.DeviceName); label != "" {
		headers["X-Device-Name"] = label
	}
	if req.OnBehalfOfIP != "" {
		headers["X-On-Behalf-Of-IP"] = req.OnBehalfOfIP
	}
	body := map[string]any{
		"realm_id":    a.realm.realmID,
		"grant_type":  grantPasskey,
		"ceremony_id": req.CeremonyID,
		"credential":  req.Credential, // json.RawMessage: marshalled verbatim
	}
	if req.TenantID != "" {
		body["tenant_id"] = req.TenantID
	}
	return a.passwordShapedLoginFlow(ctx, "/auth/login", tok, body, headers, FlowPasskey)
}

// RegisterOptions starts a registration via POST /auth/passkeys/register/begin. The issuer gates it
// (412 mfa_required step-up, or 409 passkey_needs_fresh_sign_in).
func (c *PasskeysClient) RegisterOptions(ctx ctxpkg.Context, auth MeAuth) (*PasskeyCeremony, error) {
	bearer, headers, err := c.me.bearer(ctx, auth)
	if err != nil {
		return nil, err
	}
	var out PasskeyCeremony
	if err := c.me.realm.http.do(ctx, requestOptions{
		Method: "POST", Path: "/auth/passkeys/register/begin", Bearer: bearer, Headers: headers, Body: map[string]any{},
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// RegisterFinish completes a registration via POST /auth/passkeys/register/finish. The answer carries
// RecoveryCodes (shown once) only when this passkey became the person's first second factor.
func (c *PasskeysClient) RegisterFinish(ctx ctxpkg.Context, req PasskeyRegisterRequest) (*Passkey, error) {
	bearer, headers, err := c.me.bearer(ctx, req.MeAuth)
	if err != nil {
		return nil, err
	}
	body := map[string]any{"ceremony_id": req.CeremonyID, "credential": req.Credential}
	if req.Name != "" {
		body["name"] = req.Name
	}
	if req.EmailRecoveryCodes {
		body["email_recovery_codes"] = true
	}
	var out Passkey
	if err := c.me.realm.http.do(ctx, requestOptions{
		Method: "POST", Path: "/auth/passkeys/register/finish", Bearer: bearer, Headers: headers, Body: body,
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// List returns the caller's passkeys: GET /auth/mfa/authenticators filtered to type == "passkey".
func (c *PasskeysClient) List(ctx ctxpkg.Context, auth MeAuth) ([]Passkey, error) {
	bearer, headers, err := c.me.bearer(ctx, auth)
	if err != nil {
		return nil, err
	}
	var out AuthenticatorList
	if err := c.me.realm.http.do(ctx, requestOptions{
		Method: "GET", Path: "/auth/mfa/authenticators", Bearer: bearer, Headers: headers,
	}, &out); err != nil {
		return nil, err
	}
	return out.Passkeys(), nil
}

// Rename renames a passkey via PATCH /auth/passkeys/{id}. `404 passkey_not_found` for an id that is not
// the caller's.
func (c *PasskeysClient) Rename(ctx ctxpkg.Context, req PasskeyRenameRequest) (*Passkey, error) {
	bearer, headers, err := c.me.bearer(ctx, req.MeAuth)
	if err != nil {
		return nil, err
	}
	var out Passkey
	if err := c.me.realm.http.do(ctx, requestOptions{
		Method: "PATCH", Path: "/auth/passkeys/" + url.PathEscape(req.ID), Bearer: bearer, Headers: headers,
		Body: map[string]any{"name": req.Name},
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// Delete removes a passkey via DELETE /auth/passkeys/{id}. Errors: 404 passkey_not_found, 409
// last_mfa_factor, 409 passkey_needs_fresh_sign_in, and the 412 step-up the caller answers.
func (c *PasskeysClient) Delete(ctx ctxpkg.Context, req PasskeyDeleteRequest) error {
	bearer, headers, err := c.me.bearer(ctx, req.MeAuth)
	if err != nil {
		return err
	}
	return c.me.realm.http.do(ctx, requestOptions{
		Method: "DELETE", Path: "/auth/passkeys/" + url.PathEscape(req.ID), Bearer: bearer, Headers: headers,
	}, nil)
}

// RevokePasskeys deletes every passkey ANCHORED AT the member's row in this org and ends the sessions
// signed in with them (POST /tenants/{tid}/users/{uid}/passkeys/revoke; `users:manage` in tid; ADR-126
// D10). No fresh-MFA gate. Org-local, never realm-wide (O-7).
func (c *UsersClient) RevokePasskeys(ctx ctxpkg.Context, tenantID, userID string) (*PasskeyRevokeResult, error) {
	tok, err := c.realm.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	var out PasskeyRevokeResult
	if err := c.realm.http.do(ctx, requestOptions{
		Method: "POST",
		Path:   "/tenants/" + url.PathEscape(tenantID) + "/users/" + url.PathEscape(userID) + "/passkeys/revoke",
		Bearer: tok,
		Body:   map[string]any{},
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}
