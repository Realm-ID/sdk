package realmid

import (
	ctxpkg "context"
	"net/url"
)

// IdentityProvider is one row from the public identity-provider
// discovery endpoint. The shape mirrors the issuer's
// `publicIDPEntry`: admin-only fields are stripped, leaving the
// minimum the SPA needs to render its login provider list.
type IdentityProvider struct {
	Type       string `json:"type"`
	ClientType string `json:"client_type"`
	ClientID   string `json:"client_id"`
	// Config carries the provider's PUBLIC config (e.g. the Firebase web
	// config: apiKey/authDomain/appId); empty/absent for plain-OIDC providers.
	Config map[string]string `json:"config,omitempty"`
}

// IdentityProvidersResponse is the typed result of
// Realm.IdentityProviders. TenantID is set only when the issuer
// resolved the call to a specific tenant (origin-passthrough or
// explicit `tenant_id`); the SPA passes it through on
// POST /auth/login when present (required for method=google per
// ADR-046).
type IdentityProvidersResponse struct {
	TenantID  string             `json:"tenant_id,omitempty"`
	Providers []IdentityProvider `json:"providers"`

	// CredentialMethods are the NON-IdP login methods the realm can
	// actually complete: "password" (ADR-104) and "otp" (ADR-103).
	//
	// ⚠️ THIS FIELD MUST EXIST HERE EVEN IF NO GO CALLER READS IT. The
	// reference BFF decodes the issuer's response into this struct and
	// re-serialises it to the browser, so a field missing from this type
	// is DELETED from the response the login screen sees — silently, with
	// no error anywhere. That is exactly what shipped: the issuer
	// advertised `credential_methods`, the browser SDK mapped it, the
	// console rendered from it, and this struct dropped it in between, so
	// credential sign-in was unreachable from any BFF-fronted console.
	//
	// ABSENT means "the server did not say", never "none" — an older
	// issuer omits the field, and reading absence as an empty list tells a
	// login screen credential login is off when it is not.
	CredentialMethods []string `json:"credential_methods,omitempty"`

	// PasswordPolicy is the promise a login screen shows (ADR-111 P9; SPEC
	// §4.1.4). Present exactly when CredentialMethods contains "password". A
	// POINTER: nil means the server did not say, never "false". Like
	// CredentialMethods it must live here so a BFF re-serialising this struct
	// does not delete it.
	PasswordPolicy *PasswordPolicy `json:"password_policy,omitempty"`

	// PhoneChannels lists the phone channels ("whatsapp", "sms") the realm has
	// configured AND that are operational right now (ADR-115 B3a; SPEC §4.1.4a).
	// A POINTER TO A SLICE: nil means the server did not say (an older issuer);
	// non-nil and empty means the realm has no working phone channel. A plain
	// slice with omitempty would drop `[]` and make the two facts one. Like
	// CredentialMethods it must live here so a BFF re-serialising this struct
	// does not delete it. Offer a phone option via OffersPhoneLogin.
	PhoneChannels *[]string `json:"phone_channels,omitempty"`

	// Passkey is the realm's passkey offer (ADR-126 D8; spec 0.71.0). Present
	// exactly when the realm's passkeys are on AND an rp_id is set. A POINTER:
	// nil means the server did not say, never "off". Like CredentialMethods it
	// must live here so a BFF re-serialising this struct does not delete it.
	Passkey *IdentityProviderPasskey `json:"passkey,omitempty"`
}

// IdentityProviderPasskey mirrors the `passkey` object of the identity-providers
// response (spec 0.71.0; both fields required by the schema).
type IdentityProviderPasskey struct {
	// RPID is the relying-party id a passkey ceremony runs under, so a screen
	// can say which site's passkeys apply.
	RPID string `json:"rp_id"`
	// SignIn says whether a passkey may sign a person in ON ITS OWN here (it
	// follows the realm's password_login_enabled). When false, offer no passkey
	// sign-in button or autofill, but keep offering passkeys at the MFA step.
	SignIn bool `json:"sign_in"`
}

// OffersPhoneLogin reports whether a login screen should offer a phone option:
// CredentialMethods contains "otp" AND PhoneChannels is present and non-empty.
// An absent PhoneChannels (older issuer) offers nothing.
func (r *IdentityProvidersResponse) OffersPhoneLogin() bool {
	if r == nil || r.PhoneChannels == nil || len(*r.PhoneChannels) == 0 {
		return false
	}
	for _, m := range r.CredentialMethods {
		if m == "otp" {
			return true
		}
	}
	return false
}

// PasswordPolicy is the discovery view of a realm's password promise.
// RequireVerifiedEmail true: the password is set by its holder through a link
// sent to their verified email. False: an administrator may set a first
// password, which the holder must change at first sign-in.
type PasswordPolicy struct {
	RequireVerifiedEmail bool `json:"require_verified_email"`
}

// IdentityProvidersOptions tunes the IdentityProviders call.
type IdentityProvidersOptions struct {
	// Platform narrows discovery to a single client surface
	// ("web" | "ios" | "android" | "desktop" | "other"). Empty
	// defaults to the issuer's behavior (currently "web").
	Platform string

	// TenantID pins discovery to a specific tenant on this realm.
	// When empty, the issuer falls back to Origin resolution (if
	// any) or realm-scope.
	TenantID string

	// Origin, when set, rides as the Origin header so the issuer's
	// domain-mappings lookup can resolve a tenant from the caller's
	// SPA origin (ADR-047 §1.0).
	Origin string
}

// IdentityProviders calls GET /platforms/{realm_id}/identity-providers
// — the public, platform-token-authed discovery endpoint used by SPAs
// to populate their login provider list. The realm's platform token
// is attached automatically (the call mints + caches it like every
// other SDK call).
func (r *Realm) IdentityProviders(ctx ctxpkg.Context, opts *IdentityProvidersOptions) (*IdentityProvidersResponse, error) {
	tok, err := r.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}
	query := map[string]string{}
	headers := map[string]string{}
	if opts != nil {
		if opts.Platform != "" {
			query["platform"] = opts.Platform
		}
		if opts.TenantID != "" {
			query["tenant_id"] = opts.TenantID
		}
		if opts.Origin != "" {
			headers["Origin"] = opts.Origin
		}
	}
	var resp IdentityProvidersResponse
	if err := r.http.do(ctx, requestOptions{
		Method:  "GET",
		Path:    "/platforms/" + url.PathEscape(r.realmID) + "/identity-providers",
		Query:   query,
		Bearer:  tok,
		Headers: headers,
	}, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}
