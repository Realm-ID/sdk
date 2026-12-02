package realmid

// PasskeyHandlers (SPEC §16.5; Go only, like DeviceHandlers): the browser passkey-management routes a
// partner BFF mounts behind Realm.Middleware. Each reads the person from ClaimsFrom and sends the
// inbound verified bearer as X-User-Token by construction.

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
)

// DefaultPasskeyPaths are the paths Mount registers, relative to its prefix (SPEC §16.5). The method is
// part of the pattern; PATCH and DELETE carry the passkey id as {id}.
var DefaultPasskeyPaths = struct{ RegisterOptions, RegisterFinish, List, Item string }{
	RegisterOptions: "/passkeys/register/options", RegisterFinish: "/passkeys/register/finish",
	List: "/passkeys", Item: "/passkeys/{id}",
}

// PasskeyOptions configures PasskeyHandlers. It has no required field today; it exists so options can be
// added without changing the constructor's signature.
type PasskeyOptions struct{}

// PasskeyHandlerSet is the five browser handlers (SPEC §16.5).
type PasskeyHandlerSet struct {
	RegisterOptions, RegisterFinish, List, Rename, Delete http.Handler
}

type passkeySet struct {
	realm *Realm
	opts  PasskeyOptions
}

// PasskeyHandlers builds the handler set. It returns an error, never a half-built set, for a nil client.
func PasskeyHandlers(client *Realm, opts PasskeyOptions) (*PasskeyHandlerSet, error) {
	if client == nil {
		return nil, errors.New("realmid: PasskeyHandlers needs a Realm")
	}
	s := &passkeySet{realm: client, opts: opts}
	return &PasskeyHandlerSet{
		RegisterOptions: s.handle(s.registerOptions), RegisterFinish: s.handle(s.registerFinish),
		List: s.handle(s.list), Rename: s.handle(s.rename), Delete: s.handle(s.delete),
	}, nil
}

// Mount registers all five at DefaultPasskeyPaths under prefix, as DeviceHandlerSet.Mount does. All five
// must sit behind Realm.Middleware (or MiddlewareE).
func (s *PasskeyHandlerSet) Mount(mux *http.ServeMux, prefix string) {
	prefix = strings.TrimRight(prefix, "/")
	mux.Handle("POST "+prefix+DefaultPasskeyPaths.RegisterOptions, s.RegisterOptions)
	mux.Handle("POST "+prefix+DefaultPasskeyPaths.RegisterFinish, s.RegisterFinish)
	mux.Handle("GET "+prefix+DefaultPasskeyPaths.List, s.List)
	mux.Handle("PATCH "+prefix+DefaultPasskeyPaths.Item, s.Rename)
	mux.Handle("DELETE "+prefix+DefaultPasskeyPaths.Item, s.Delete)
}

// passkeyView is the camelCase BFF-to-browser Passkey (SPEC §16.5). The WebAuthn JSON inside
// publicKey/credential is never re-cased.
type passkeyView struct {
	ID                   string   `json:"id"`
	Name                 string   `json:"name"`
	AAGUID               string   `json:"aaguid,omitempty"`
	AuthenticatorName    string   `json:"authenticatorName,omitempty"`
	CreatedAt            int64    `json:"createdAt"`
	LastUsedAt           int64    `json:"lastUsedAt,omitempty"`
	BackupEligible       bool     `json:"backupEligible"`
	BackupState          bool     `json:"backupState"`
	Transports           []string `json:"transports"`
	State                string   `json:"state"`
	RPID                 string   `json:"rpId"`
	SignIn               bool     `json:"signIn,omitempty"`
	RecoveryCodes        []string `json:"recoveryCodes,omitempty"`
	RecoveryCodesEmailed *bool    `json:"recoveryCodesEmailed,omitempty"`
}

func viewOf(p Passkey) passkeyView {
	tr := p.Transports
	if tr == nil {
		tr = []string{}
	}
	return passkeyView{
		ID: p.ID, Name: p.Name, AAGUID: p.AAGUID, AuthenticatorName: p.AuthenticatorName,
		CreatedAt: p.CreatedAt, LastUsedAt: p.LastUsedAt, BackupEligible: p.BackupEligible,
		BackupState: p.BackupState, Transports: tr, State: p.State, RPID: p.RPID, SignIn: p.SignIn,
		RecoveryCodes: p.RecoveryCodes, RecoveryCodesEmailed: p.RecoveryCodesEmailed,
	}
}

// handle is the shared prologue: 401 without verified claims or a bearer; the bearer rides on the context
// as X-User-Token. Step-up (412) and 409s are relayed by relayBrowserError with both envelope levels.
func (s *passkeySet) handle(h func(http.ResponseWriter, *http.Request, string)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		claims, ok := ClaimsFrom(r.Context())
		if !ok || claims == nil {
			relayBrowserError(w, &RealmError{Code: ErrCodeUnauthorized, Message: "sign in to continue", HTTPStatus: http.StatusUnauthorized})
			return
		}
		// The middleware verified a bearer to set the claims, so the header is there in production; a
		// request without one is relayed with no actor and the issuer refuses it (actor_required).
		token := ""
		if authz := r.Header.Get("Authorization"); strings.HasPrefix(strings.ToLower(authz), "bearer ") {
			token = strings.TrimSpace(authz[len("bearer "):])
		}
		h(w, r, token)
	})
}

func meAuthOf(token string) MeAuth { return MeAuth{UserToken: token, relayWithoutActor: true} }

func (s *passkeySet) registerOptions(w http.ResponseWriter, r *http.Request, token string) {
	c, err := s.realm.Me.Passkeys.RegisterOptions(WithUserToken(r.Context(), token), meAuthOf(token))
	if err != nil {
		relayBrowserError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, ceremonyBody(c))
}

func (s *passkeySet) registerFinish(w http.ResponseWriter, r *http.Request, token string) {
	var in struct {
		CeremonyID         string          `json:"ceremonyId"`
		Credential         json.RawMessage `json:"credential"`
		Name               string          `json:"name"`
		EmailRecoveryCodes bool            `json:"emailRecoveryCodes"`
	}
	if !decodeBrowserBody(w, r, &in) {
		return
	}
	if in.CeremonyID == "" || len(in.Credential) == 0 {
		relayBrowserError(w, &RealmError{Code: ErrCodeBadRequest, Message: "ceremonyId and credential are required", HTTPStatus: http.StatusBadRequest})
		return
	}
	p, err := s.realm.Me.Passkeys.RegisterFinish(WithUserToken(r.Context(), token), PasskeyRegisterRequest{
		MeAuth: meAuthOf(token), CeremonyID: in.CeremonyID, Credential: in.Credential,
		Name: in.Name, EmailRecoveryCodes: in.EmailRecoveryCodes,
	})
	if err != nil {
		relayBrowserError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, viewOf(*p))
}

func (s *passkeySet) list(w http.ResponseWriter, r *http.Request, token string) {
	ps, err := s.realm.Me.Passkeys.List(WithUserToken(r.Context(), token), meAuthOf(token))
	if err != nil {
		relayBrowserError(w, err)
		return
	}
	out := make([]passkeyView, 0, len(ps))
	for _, p := range ps {
		out = append(out, viewOf(p))
	}
	writeJSON(w, http.StatusOK, map[string]any{"passkeys": out})
}

func (s *passkeySet) rename(w http.ResponseWriter, r *http.Request, token string) {
	var in struct {
		Name string `json:"name"`
	}
	if !decodeBrowserBody(w, r, &in) {
		return
	}
	p, err := s.realm.Me.Passkeys.Rename(WithUserToken(r.Context(), token), PasskeyRenameRequest{
		MeAuth: meAuthOf(token), ID: r.PathValue("id"), Name: in.Name,
	})
	if err != nil {
		relayBrowserError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, viewOf(*p))
}

func (s *passkeySet) delete(w http.ResponseWriter, r *http.Request, token string) {
	err := s.realm.Me.Passkeys.Delete(WithUserToken(r.Context(), token), PasskeyDeleteRequest{
		MeAuth: meAuthOf(token), ID: r.PathValue("id"),
	})
	if err != nil {
		relayBrowserError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok"})
}

// decodeBrowserBody decodes the JSON body into v (an empty body leaves v zero); it writes the 400 and
// returns false on malformed JSON.
func decodeBrowserBody(w http.ResponseWriter, r *http.Request, v any) bool {
	if r.Body == nil {
		return true
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	if err := dec.Decode(v); err != nil && err.Error() != "EOF" {
		relayBrowserError(w, &RealmError{Code: ErrCodeBadRequest, Message: "malformed JSON body", HTTPStatus: http.StatusBadRequest})
		return false
	}
	return true
}
