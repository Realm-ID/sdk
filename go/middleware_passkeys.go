package realmid

// Middleware passkey routes (SPEC §16.4): the two opt-in ceremony-start routes and the small helpers the
// login and MFA-verify routes use to forward opaque WebAuthn JSON.

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
)

// stringField returns the first non-empty string value among keys (camelCase first, then snake_case).
func stringField(body map[string]any, keys ...string) string {
	for _, k := range keys {
		if s, _ := body[k].(string); s != "" {
			return s
		}
	}
	return ""
}

// rawBodyField returns the raw bytes of one top-level JSON key of the request body, so an opaque
// WebAuthn `credential` reaches the issuer byte for byte (a decoded map would re-order and re-encode
// it). readJSON has already re-seated req.Body. Absent or JSON null yields nil.
func rawBodyField(req *http.Request, key string) json.RawMessage {
	if req.Body == nil {
		return nil
	}
	var m map[string]json.RawMessage
	buf, err := io.ReadAll(io.LimitReader(req.Body, 1<<20))
	req.Body = io.NopCloser(bytes.NewReader(buf)) // re-seat for later readers
	if err != nil || json.Unmarshal(buf, &m) != nil {
		return nil
	}
	v := m[key]
	if string(v) == "null" {
		return nil
	}
	return v
}

// passkeyResponseFields adds the passkey-specific answers to a login or MFA-verify response body, only
// when present (recovery codes are shown once; the re-enrol flag is the issuer's, SPEC §16.13).
func passkeyResponseFields(resp map[string]any, s *Session) {
	if s == nil {
		return
	}
	if len(s.RecoveryCodes) > 0 {
		resp["recovery_codes"] = s.RecoveryCodes
	}
	if s.RecoveryCodesEmailed != nil {
		resp["recovery_codes_emailed"] = *s.RecoveryCodesEmailed
	}
	if s.PasskeyReenrolSuggested {
		resp["passkey_reenrol_suggested"] = true
	}
}

// ceremonyBody is the BFF-to-browser camelCase shape of a PasskeyCeremony (SPEC §16.5); publicKey is
// passed through un-recased.
func ceremonyBody(c *PasskeyCeremony) map[string]any {
	out := map[string]any{"ceremonyId": c.CeremonyID, "publicKey": c.PublicKey, "expiresAt": c.ExpiresAt}
	if c.MFAChallengeToken != "" {
		out["mfaChallengeToken"] = c.MFAChallengeToken
	}
	return out
}

// handlePasskeyLoginOptions serves PasskeyLoginOptionsPath: anonymous, forwards the end user's IP.
func (r *Realm) handlePasskeyLoginOptions(w http.ResponseWriter, req *http.Request, opts *MiddlewareOptions) {
	body, err := readJSON(req)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": map[string]any{"code": "bad_request", "message": err.Error()}})
		return
	}
	c, err := r.Auth.PasskeyLoginOptions(req.Context(), PasskeyLoginOptionsRequest{
		TenantID: stringField(body, "tenantId", "tenant_id"), OnBehalfOfIP: opts.endUserIP(req),
	})
	if err != nil {
		r.respondAuthFail(w, req, opts, stageLogin, asRealmError(err))
		return
	}
	writeJSON(w, http.StatusOK, ceremonyBody(c))
}

// handleMFAPasskeyOptions serves MFAPasskeyOptionsPath: authorised by the challenge token in the body.
func (r *Realm) handleMFAPasskeyOptions(w http.ResponseWriter, req *http.Request, opts *MiddlewareOptions) {
	body, err := readJSON(req)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": map[string]any{"code": "bad_request", "message": err.Error()}})
		return
	}
	c, err := r.Auth.MFAPasskeyOptions(req.Context(), MFAPasskeyOptionsRequest{
		ChallengeToken: stringField(body, "challengeToken", "challenge_token", "mfa_challenge_token"),
		OnBehalfOfIP:   opts.endUserIP(req),
	})
	if err != nil {
		r.respondAuthFail(w, req, opts, stageMFAVerify, asRealmError(err))
		return
	}
	writeJSON(w, http.StatusOK, ceremonyBody(c))
}
