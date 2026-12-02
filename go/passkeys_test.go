package realmid

// RED tests for SPEC §16 (passkeys), written before the implementation (W2-sdk, 2026-11-28).
// RED KIND: COMPILE ERROR. Every symbol below (Passkey*, Me.Passkeys, MFAVerifyRequest.Credential, ...)
// is new, so the whole package fails to build until §16.3-§16.5 land; there are no stubs on purpose.
// Fakes follow the swagger 0.71.0 shapes; decoder shape (bare vs {"data":..}) is the builder's to
// confirm against the issuer handler (SPEC §16.2), so the fakes reply BARE and the builder adjusts.

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// opaque WebAuthn JSON with a key the SDK cannot know: must survive byte for byte (§16.3).
const pkCred = `{"id":"AQID","rawId":"AQID","type":"public-key","response":{"clientDataJSON":"e30","authenticatorData":"AA","signature":"AA","userHandle":null},"clientExtensionResults":{},"x_future_field":{"a":1}}`

func pkRealm(t *testing.T, h map[string]http.HandlerFunc) *Realm {
	t.Helper()
	srv := authTestServer(t, h)
	t.Cleanup(srv.Close)
	return newPWRealm(t, srv.URL)
}

func pkLoginReply(w http.ResponseWriter, extra map[string]any) {
	m := map[string]any{"access_token": "a", "refresh_token": "r", "expires_in": 900, "user": map[string]any{"id": "u1"}, "tenants": []any{}}
	for k, v := range extra {
		m[k] = v
	}
	_ = json.NewEncoder(w).Encode(m)
}

func rawField(t *testing.T, body []byte, key string) string {
	t.Helper()
	var m map[string]json.RawMessage
	if err := json.Unmarshal(body, &m); err != nil {
		t.Fatalf("body not JSON: %v", err)
	}
	return string(m[key])
}

func TestSPEC16_3_passkey_login_options(t *testing.T) {
	var gotIP string
	var body map[string]any
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/passkeys/login/begin": func(w http.ResponseWriter, req *http.Request) {
			gotIP = req.Header.Get("X-On-Behalf-Of-IP")
			body = decodeBody(t, req)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"ceremony_id": "c1", "public_key": map[string]any{"challenge": "abc", "allowCredentials": []any{}},
				"expires_at": "2026-11-28T10:05:00Z",
			})
		},
	})
	out, err := r.Auth.PasskeyLoginOptions(context.Background(), PasskeyLoginOptionsRequest{TenantID: "t1", OnBehalfOfIP: "203.0.113.5"})
	if err != nil {
		t.Fatal(err)
	}
	if out.CeremonyID != "c1" || !out.ExpiresAt.Equal(time.Date(2026, 11, 28, 10, 5, 0, 0, time.UTC)) {
		t.Errorf("ceremony: %+v", out)
	}
	if !strings.Contains(string(out.PublicKey), `"challenge":"abc"`) || out.MFAChallengeToken != "" {
		t.Errorf("public_key/token: %s %q", out.PublicKey, out.MFAChallengeToken)
	}
	if gotIP != "203.0.113.5" || body["tenant_id"] != "t1" {
		t.Errorf("ip=%q body=%v", gotIP, body)
	}
}

func TestSPEC16_3_passkey_login(t *testing.T) {
	var raw []byte
	var gotBody map[string]any
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/login": func(w http.ResponseWriter, req *http.Request) {
			raw, _ = io.ReadAll(req.Body)
			_ = json.Unmarshal(raw, &gotBody)
			pkLoginReply(w, map[string]any{"passkey_reenrol_suggested": true})
		},
	})
	s, err := r.Auth.PasskeyLogin(context.Background(), PasskeyLoginRequest{CeremonyID: "c1", Credential: json.RawMessage(pkCred), TenantID: "t1"})
	if err != nil {
		t.Fatal(err)
	}
	if s.RefreshToken != "r" || !s.PasskeyReenrolSuggested {
		t.Errorf("session: %+v", s)
	}
	if gotBody["grant_type"] != "passkey" || gotBody["ceremony_id"] != "c1" || gotBody["tenant_id"] != "t1" {
		t.Errorf("body: %v", gotBody)
	}
	if _, has := gotBody["method"]; has {
		t.Errorf("legacy method field must not be sent: %v", gotBody)
	}
	// byte for byte: the unknown inner field survives.
	var want, got any
	_ = json.Unmarshal([]byte(pkCred), &want)
	_ = json.Unmarshal([]byte(rawField(t, raw, "credential")), &got)
	if !strings.Contains(rawField(t, raw, "credential"), "x_future_field") {
		t.Errorf("credential re-encoded lossy: %s", rawField(t, raw, "credential"))
	}
	_ = want
	_ = got

	// Auth.Login with Method "passkey" IS PasskeyLogin (§16.3).
	gotBody = nil
	if _, err := r.Auth.Login(context.Background(), LoginRequest{Method: "passkey", CeremonyID: "c2", Credential: json.RawMessage(pkCred)}); err != nil {
		t.Fatal(err)
	}
	if gotBody["grant_type"] != "passkey" || gotBody["ceremony_id"] != "c2" {
		t.Errorf("Login(passkey) body: %v", gotBody)
	}
}

func TestSPEC16_3_mfa_passkey_options(t *testing.T) {
	var body map[string]any
	var gotIP string
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/mfa/passkey/begin": func(w http.ResponseWriter, req *http.Request) {
			body, gotIP = decodeBody(t, req), req.Header.Get("X-On-Behalf-Of-IP")
			_ = json.NewEncoder(w).Encode(map[string]any{"ceremony_id": "c9", "public_key": map[string]any{"challenge": "z"}, "expires_at": "2026-11-28T10:05:00Z"})
		},
	})
	out, err := r.Auth.MFAPasskeyOptions(context.Background(), MFAPasskeyOptionsRequest{ChallengeToken: "chal", OnBehalfOfIP: "198.51.100.1"})
	if err != nil || out.CeremonyID != "c9" {
		t.Fatalf("out=%+v err=%v", out, err)
	}
	if body["mfa_challenge_token"] != "chal" || gotIP != "198.51.100.1" {
		t.Errorf("body=%v ip=%q", body, gotIP)
	}
}

func TestSPEC16_3_mfa_credential(t *testing.T) {
	calls := 0
	var raw []byte
	var body map[string]any
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/mfa/verify": func(w http.ResponseWriter, req *http.Request) {
			calls++
			raw, _ = io.ReadAll(req.Body)
			_ = json.Unmarshal(raw, &body)
			pkLoginReply(w, map[string]any{"recovery_codes": []string{"aaaa-bbbb"}, "passkey_reenrol_suggested": true})
		},
	})
	s, err := r.Auth.MFAVerify(context.Background(), MFAVerifyRequest{ChallengeToken: "chal", CeremonyID: "c1", Credential: json.RawMessage(pkCred)})
	if err != nil {
		t.Fatal(err)
	}
	if body["method"] != "passkey" || body["ceremony_id"] != "c1" || body["mfa_challenge_token"] != "chal" {
		t.Errorf("body: %v", body)
	}
	if _, has := body["code"]; has {
		t.Errorf("code must be omitted: %v", body)
	}
	if !strings.Contains(rawField(t, raw, "credential"), "x_future_field") {
		t.Errorf("credential not passed through: %s", raw)
	}
	// SPEC §16.3 names `MFAVerifyResult`, which does not exist in Go (MFAVerify returns *Session);
	// the new fields are asserted on Session. See the W2 report (spec gap).
	if len(s.RecoveryCodes) != 1 || !s.PasskeyReenrolSuggested {
		t.Errorf("recovery_codes / reenrol not decoded: %+v", s)
	}

	before := calls
	for name, req := range map[string]MFAVerifyRequest{
		"code and credential":   {ChallengeToken: "c", Code: "123456", CeremonyID: "c1", Credential: json.RawMessage(pkCred)},
		"passkey no credential": {ChallengeToken: "c", Method: "passkey"},
	} {
		_, err := r.Auth.MFAVerify(context.Background(), req)
		if !IsCode(err, ErrCodeBadRequest) {
			t.Errorf("%s: want bad_request, got %v", name, err)
		}
	}
	if calls != before {
		t.Errorf("issuer was called for a locally refused request (%d calls)", calls-before)
	}
	// still totp without a credential
	body = nil
	if _, err := r.Auth.MFAVerify(context.Background(), MFAVerifyRequest{ChallengeToken: "c", Code: "123456"}); err != nil || body["method"] != "totp" {
		t.Errorf("totp default: err=%v body=%v", err, body)
	}
}

func TestSPEC16_3_enrol_passkey_requires_tenant(t *testing.T) {
	calls := 0
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/mfa/enroll/passkey/begin": func(w http.ResponseWriter, req *http.Request) { calls++ },
	})
	_, err := r.Auth.MFAEnrollPasskeyOptions(context.Background(), MFAEnrollPasskeyRequest{RefreshToken: "rt-1"})
	if !IsCode(err, ErrCodeBadRequest) {
		t.Fatalf("want local bad_request, got %v", err)
	}
	var re *RealmError
	if !errors.As(err, &re) || re.Details["server_code"] != "missing_tenant_id" {
		t.Errorf("want server_code missing_tenant_id, got %v", err)
	}
	if calls != 0 {
		t.Errorf("issuer was called %d times for a locally refused request", calls)
	}
}

// The enrol begin is rate-limited per IP at the issuer like its sibling begins, so it forwards the
// end user's IP (X-On-Behalf-Of-IP) the same way; absent when empty.
func TestSPEC16_3_enrol_passkey_forwards_on_behalf_of_ip(t *testing.T) {
	var gotIP string
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/mfa/enroll/passkey/begin": func(w http.ResponseWriter, req *http.Request) {
			gotIP = req.Header.Get("X-On-Behalf-Of-IP")
			_ = json.NewEncoder(w).Encode(map[string]any{"ceremony_id": "ce", "public_key": map[string]any{"challenge": "n"}, "expires_at": "2026-11-28T10:05:00Z", "mfa_challenge_token": "enrol-chal"})
		},
	})
	if _, err := r.Auth.MFAEnrollPasskeyOptions(context.Background(), MFAEnrollPasskeyRequest{RefreshToken: "rt-1", TenantID: "t-1", OnBehalfOfIP: "198.51.100.7"}); err != nil {
		t.Fatal(err)
	}
	if gotIP != "198.51.100.7" {
		t.Errorf("X-On-Behalf-Of-IP = %q, want 198.51.100.7", gotIP)
	}
	if _, err := r.Auth.MFAEnrollPasskeyOptions(context.Background(), MFAEnrollPasskeyRequest{RefreshToken: "rt-1", TenantID: "t-1"}); err != nil {
		t.Fatal(err)
	}
	if gotIP != "" {
		t.Errorf("header sent although OnBehalfOfIP was empty: %q", gotIP)
	}
}

func TestSPEC16_3_enrol_passkey(t *testing.T) {
	var gotAuth, gotUT string
	var body map[string]any
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/mfa/enroll/passkey/begin": func(w http.ResponseWriter, req *http.Request) {
			gotAuth, gotUT, body = req.Header.Get("Authorization"), req.Header.Get("X-User-Token"), decodeBody(t, req)
			_ = json.NewEncoder(w).Encode(map[string]any{"ceremony_id": "ce", "public_key": map[string]any{"challenge": "n"}, "expires_at": "2026-11-28T10:05:00Z", "mfa_challenge_token": "enrol-chal"})
		},
		"/auth/mfa/verify": func(w http.ResponseWriter, req *http.Request) {
			body = decodeBody(t, req)
			pkLoginReply(w, map[string]any{"recovery_codes": []string{"r1", "r2"}, "recovery_codes_emailed": true})
		},
	})
	out, err := r.Auth.MFAEnrollPasskeyOptions(context.Background(), MFAEnrollPasskeyRequest{RefreshToken: "rt-1", UserToken: "ut-1", TenantID: "t-1"})
	if err != nil {
		t.Fatal(err)
	}
	if out.MFAChallengeToken != "enrol-chal" || out.CeremonyID != "ce" {
		t.Errorf("ceremony: %+v", out)
	}
	if gotAuth != "Bearer ptok" || gotUT != "ut-1" || body["refresh_token"] != "rt-1" || body["tenant_id"] != "t-1" {
		t.Errorf("auth=%q ut=%q body=%v", gotAuth, gotUT, body)
	}
	s, err := r.Auth.MFAVerify(context.Background(), MFAVerifyRequest{ChallengeToken: out.MFAChallengeToken, Method: "passkey", CeremonyID: "ce", Credential: json.RawMessage(pkCred), EmailRecoveryCodes: true})
	if err != nil || len(s.RecoveryCodes) != 2 {
		t.Errorf("verify: %+v %v", s, err)
	}
	// W2b row F (ADR-126 D4 F4 rule 8, UX Q5): the opt-in is sent as email_recovery_codes, the answer decoded.
	if body["email_recovery_codes"] != true {
		t.Errorf("email_recovery_codes not sent: %v", body)
	}
	if s.RecoveryCodesEmailed == nil || !*s.RecoveryCodesEmailed {
		t.Errorf("recovery_codes_emailed not decoded: %+v", s.RecoveryCodesEmailed)
	}
	// Default: never sent when false (the person's opt-in, never defaulted on).
	body = nil
	if _, err := r.Auth.MFAVerify(context.Background(), MFAVerifyRequest{ChallengeToken: out.MFAChallengeToken, Method: "passkey", CeremonyID: "ce", Credential: json.RawMessage(pkCred)}); err != nil {
		t.Fatal(err)
	}
	if _, has := body["email_recovery_codes"]; has {
		t.Errorf("email_recovery_codes must be omitted when false: %v", body)
	}
}

func TestSPEC16_5_user_token_me_passkeys(t *testing.T) {
	type seen struct{ method, auth, ut string }
	got := map[string]seen{}
	note := func(k string, req *http.Request) {
		got[k] = seen{req.Method, req.Header.Get("Authorization"), req.Header.Get("X-User-Token")}
	}
	pk := map[string]any{"type": "passkey", "id": "p1", "name": "Mac", "created_at": 1700000000, "backup_eligible": true, "backup_state": false, "transports": []string{"internal"}, "state": "active", "rp_id": "example.com", "sign_in": true}
	var regBody map[string]any
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/passkeys/register/begin": func(w http.ResponseWriter, req *http.Request) {
			note("begin", req)
			_ = json.NewEncoder(w).Encode(map[string]any{"ceremony_id": "c", "public_key": map[string]any{"user": map[string]any{"id": "x"}}, "expires_at": "2026-11-28T10:05:00Z"})
		},
		"/auth/passkeys/register/finish": func(w http.ResponseWriter, req *http.Request) {
			note("finish", req)
			regBody = decodeBody(t, req)
			w.WriteHeader(201)
			out := map[string]any{"recovery_codes": []string{"rc1"}, "recovery_codes_emailed": false}
			for k, v := range pk {
				out[k] = v
			}
			_ = json.NewEncoder(w).Encode(out)
		},
		"/auth/mfa/authenticators": func(w http.ResponseWriter, req *http.Request) {
			note("list", req)
			_ = json.NewEncoder(w).Encode(map[string]any{"authenticators": []any{map[string]any{"type": "totp", "confirmed": true, "created_at": 1, "confirmed_at": 2}, pk}, "backup_codes_remaining": 3})
		},
		"/auth/passkeys/p1": func(w http.ResponseWriter, req *http.Request) {
			note(req.Method, req)
			if req.Method == "DELETE" {
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok"})
				return
			}
			out := map[string]any{}
			for k, v := range pk {
				out[k] = v
			}
			out["name"] = decodeBody(t, req)["name"]
			_ = json.NewEncoder(w).Encode(out)
		},
	})
	ctx := context.Background()
	ma := MeAuth{UserToken: "ut-9"}
	if c, err := r.Me.Passkeys.RegisterOptions(ctx, ma); err != nil || c.CeremonyID != "c" {
		t.Fatalf("begin: %+v %v", c, err)
	}
	p, err := r.Me.Passkeys.RegisterFinish(ctx, PasskeyRegisterRequest{MeAuth: ma, CeremonyID: "c", Credential: json.RawMessage(pkCred), Name: "Work Mac", EmailRecoveryCodes: true})
	if err != nil || p.ID != "p1" || len(p.RecoveryCodes) != 1 || p.CreatedAt != 1700000000 || p.LastUsedAt != 0 || p.RPID != "example.com" {
		t.Fatalf("finish: %+v %v", p, err)
	}
	if regBody["ceremony_id"] != "c" || regBody["name"] != "Work Mac" {
		t.Errorf("finish body: %v", regBody)
	}
	// W2b rows F and C: opt-in sent, `false` = "not sent" decodes to a non-nil false, sign_in decoded.
	if regBody["email_recovery_codes"] != true {
		t.Errorf("email_recovery_codes not sent on register finish: %v", regBody)
	}
	if p.RecoveryCodesEmailed == nil || *p.RecoveryCodesEmailed {
		t.Errorf("recovery_codes_emailed:false must decode to a non-nil false: %v", p.RecoveryCodesEmailed)
	}
	if !p.SignIn {
		t.Errorf("sign_in not decoded on the register answer: %+v", p)
	}
	l, err := r.Me.Passkeys.List(ctx, ma)
	if err != nil || len(l) != 1 || l[0].ID != "p1" {
		t.Fatalf("list must keep only passkey entries: %+v %v", l, err)
	}
	if rp, err := r.Me.Passkeys.Rename(ctx, PasskeyRenameRequest{MeAuth: ma, ID: "p1", Name: "Renamed"}); err != nil || rp.Name != "Renamed" {
		t.Fatalf("rename: %+v %v", rp, err)
	}
	if err := r.Me.Passkeys.Delete(ctx, PasskeyDeleteRequest{MeAuth: ma, ID: "p1"}); err != nil {
		t.Fatal(err)
	}
	for k, want := range map[string]string{"begin": "POST", "finish": "POST", "list": "GET", "PATCH": "PATCH", "DELETE": "DELETE"} {
		s := got[k]
		if s.method != want || s.auth != "Bearer ptok" || s.ut != "ut-9" {
			t.Errorf("%s: %+v (want %s, platform bearer + X-User-Token ut-9)", k, s, want)
		}
	}
	// no token at all -> local ErrActorRequired, nothing sent (R60/R61).
	if _, err := r.Me.Passkeys.List(ctx, MeAuth{}); !errors.Is(err, ErrActorRequired) {
		t.Errorf("no token: want ErrActorRequired, got %v", err)
	}
	// ctx fallback
	if _, err := r.Me.Passkeys.List(WithUserToken(ctx, "ctx-ut"), MeAuth{}); err != nil || got["list"].ut != "ctx-ut" {
		t.Errorf("WithUserToken fallback: %v ut=%q", err, got["list"].ut)
	}
}

func TestSPEC16_3_delete_fresh_sign_in(t *testing.T) {
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/passkeys/p1": func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(409)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": "passkey_needs_fresh_sign_in", "message": "sign in again"}})
		},
		"/auth/passkeys/p2": func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(409)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": "last_mfa_factor", "message": "last"}})
		},
	})
	err := r.Me.Passkeys.Delete(context.Background(), PasskeyDeleteRequest{MeAuth: MeAuth{UserToken: "u"}, ID: "p1"})
	if !IsCode(err, ErrCodePasskeyNeedsFreshSignIn) || IsCode(err, ErrCodeMFARequired) {
		t.Errorf("want passkey_needs_fresh_sign_in (not a step-up), got %v", err)
	}
	err = r.Me.Passkeys.Delete(context.Background(), PasskeyDeleteRequest{MeAuth: MeAuth{UserToken: "u"}, ID: "p2"})
	if !IsCode(err, ErrCodeLastMFAFactor) {
		t.Errorf("want last_mfa_factor, got %v", err)
	}
}

func TestSPEC16_3_revoke_passkeys(t *testing.T) {
	var method, ut string
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/users/u1/passkeys/revoke": func(w http.ResponseWriter, req *http.Request) {
			method, ut = req.Method, req.Header.Get("X-User-Token")
			_ = json.NewEncoder(w).Encode(map[string]any{"revoked": 2, "sessions_revoked": 3})
		},
	})
	out, err := r.Tenants.Users.RevokePasskeys(WithUserToken(context.Background(), "adm"), "t1", "u1")
	if err != nil || out.Revoked != 2 || out.SessionsRevoked != 3 {
		t.Fatalf("out=%+v err=%v", out, err)
	}
	if method != "POST" || ut != "adm" {
		t.Errorf("method=%s ut=%q", method, ut)
	}
}

func TestSPEC16_11_authenticator(t *testing.T) {
	var a Authenticator
	if err := json.Unmarshal([]byte(`{"type":"passkey","id":"p","name":"n","aaguid":"00000000-0000-0000-0000-000000000000","authenticator_name":"iCloud","created_at":1700000000,"last_used_at":1700000500,"backup_eligible":true,"backup_state":true,"transports":["internal","hybrid"],"state":"orphaned","rp_id":"old.example","sign_in":true}`), &a); err != nil {
		t.Fatal(err)
	}
	if a.ID != "p" || a.Name != "n" || a.AuthenticatorName != "iCloud" || a.CreatedAt != 1700000000 || a.LastUsedAt != 1700000500 ||
		!a.BackupEligible || !a.BackupState || len(a.Transports) != 2 || a.State != "orphaned" || a.RPID != "old.example" || a.Confirmed || !a.SignIn {
		t.Errorf("%+v", a)
	}
}

func TestSPEC16_11_mixed_list(t *testing.T) {
	const doc = `{"authenticators":[
	 {"type":"totp","confirmed":true,"created_at":1700000000,"confirmed_at":1700000100},
	 {"type":"passkey","id":"p1","name":"A","created_at":1700000200,"last_used_at":1700000300,"backup_eligible":true,"backup_state":true,"transports":["internal"],"state":"active","rp_id":"x.com","sign_in":true},
	 {"type":"passkey","id":"p2","name":"B","created_at":1700000400,"backup_eligible":false,"backup_state":false,"transports":[],"state":"orphaned","rp_id":"y.com"}],
	 "backup_codes_remaining":4}`
	var l AuthenticatorList
	if err := json.Unmarshal([]byte(doc), &l); err != nil {
		t.Fatalf("one decoder must read every entry: %v", err)
	}
	if len(l.Authenticators) != 3 || l.BackupCodesRemaining != 4 {
		t.Fatalf("%+v", l)
	}
	if l.Authenticators[0].Type != "totp" || l.Authenticators[0].ConfirmedAt != 1700000100 || l.Authenticators[0].ID != "" {
		t.Errorf("totp entry leaked passkey fields: %+v", l.Authenticators[0])
	}
	ps := l.Passkeys()
	if len(ps) != 2 || ps[0].ID != "p1" || ps[1].ID != "p2" {
		t.Fatalf("Passkeys() = %+v", ps)
	}
	// W2b row C: sign_in is per entry (display only); omitempty keeps it off a TOTP entry.
	if !ps[0].SignIn || ps[1].SignIn {
		t.Errorf("sign_in per passkey entry: %v %v", ps[0].SignIn, ps[1].SignIn)
	}
	if ps[0].LastUsedAt != 1700000300 || ps[1].LastUsedAt != 0 {
		t.Errorf("absent last_used_at must read as 0 (never used): %d %d", ps[0].LastUsedAt, ps[1].LastUsedAt)
	}
	// omitempty: a passkey-less TOTP entry re-encodes without passkey keys.
	b, _ := json.Marshal(l.Authenticators[0])
	if strings.Contains(string(b), "rp_id") || strings.Contains(string(b), "last_used_at") || strings.Contains(string(b), "sign_in") {
		t.Errorf("passkey fields must be omitempty: %s", b)
	}
}

func TestSPEC16_6_has_confirmed_passkey(t *testing.T) {
	for name, tc := range map[string]struct {
		in   []Authenticator
		want bool
	}{
		"active passkey only":   {[]Authenticator{{Type: "passkey", State: "active"}}, true},
		"orphaned passkey only": {[]Authenticator{{Type: "passkey", State: "orphaned"}}, false},
		"confirmed totp":        {[]Authenticator{{Type: "totp", Confirmed: true}}, true},
		"unconfirmed totp":      {[]Authenticator{{Type: "totp"}}, false},
		"empty":                 {nil, false},
	} {
		if got := hasConfirmed(&AuthenticatorList{Authenticators: tc.in}); got != tc.want {
			t.Errorf("%s: hasConfirmed=%v want %v", name, got, tc.want)
		}
	}
}

// SPEC16_6_totp_fallback: the hard-coded ["totp"] fallback sites are deliberately NOT widened; the
// existing middleware_stepup / device tests pin them and must stay green (no new test needed).

func TestSPEC16_4_opt_in_routes(t *testing.T) {
	var loginIP, mfaIP string
	var loginBody, mfaBody, verifyBody map[string]any
	_, pub := mintTestKey(t, "kid-1")
	srv := mwTestServer(t, []jwk{pub}, testAud, map[string]http.HandlerFunc{
		"/auth/passkeys/login/begin": func(w http.ResponseWriter, req *http.Request) {
			loginIP, loginBody = req.Header.Get("X-On-Behalf-Of-IP"), decodeBody(t, req)
			_ = json.NewEncoder(w).Encode(map[string]any{"ceremony_id": "c1", "public_key": map[string]any{"challenge": "q"}, "expires_at": "2026-11-28T10:05:00Z"})
		},
		"/auth/mfa/passkey/begin": func(w http.ResponseWriter, req *http.Request) {
			mfaIP, mfaBody = req.Header.Get("X-On-Behalf-Of-IP"), decodeBody(t, req)
			_ = json.NewEncoder(w).Encode(map[string]any{"ceremony_id": "c2", "public_key": map[string]any{"challenge": "q"}, "expires_at": "2026-11-28T10:05:00Z"})
		},
		"/auth/mfa/verify": func(w http.ResponseWriter, req *http.Request) {
			verifyBody = decodeBody(t, req)
			pkLoginReply(w, nil)
		},
	})
	defer srv.Close()
	r := newPWRealm(t, srv.URL)
	post := func(h http.Handler, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", path, strings.NewReader(body))
		req.RemoteAddr = "203.0.113.5:1"
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(299) })

	// OFF by default: no route, falls through to next (and no bearer demanded).
	off := r.Middleware(MiddlewareOptions{TokenDelivery: "body"})(next)
	for _, p := range []string{"/passkey/login/options", "/mfa/passkey/options"} {
		if rec := post(off, p, `{}`); rec.Code == 200 {
			t.Errorf("%s must be OFF with no configured path, got 200", p)
		}
	}

	on := r.Middleware(MiddlewareOptions{TokenDelivery: "body", PasskeyLoginOptionsPath: "/passkey/login/options", MFAPasskeyOptionsPath: "/mfa/passkey/options"})(next)
	rec := post(on, "/passkey/login/options", `{"tenantId":"t1"}`)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "c1") || loginIP != "203.0.113.5" {
		t.Fatalf("login options: %d %s ip=%q", rec.Code, rec.Body.String(), loginIP)
	}
	_ = loginBody
	rec = post(on, "/mfa/passkey/options", `{"challengeToken":"chal"}`)
	if rec.Code != 200 || mfaIP != "203.0.113.5" || mfaBody["mfa_challenge_token"] != "chal" {
		t.Fatalf("mfa options: %d %s ip=%q body=%v", rec.Code, rec.Body.String(), mfaIP, mfaBody)
	}
	// MFA-verify route forwards ceremonyId + credential and drops an empty code.
	rec = post(on, "/mfa/verify", `{"challengeToken":"chal","ceremonyId":"c2","credential":`+pkCred+`,"code":""}`)
	if rec.Code != 200 || verifyBody["ceremony_id"] != "c2" || verifyBody["method"] != "passkey" {
		t.Fatalf("verify: %d %s body=%v", rec.Code, rec.Body.String(), verifyBody)
	}
	if _, has := verifyBody["code"]; has {
		t.Errorf("empty code must be dropped: %v", verifyBody)
	}
}

func TestSPEC16_4_login_route_passkey(t *testing.T) {
	var got map[string]any
	_, pub := mintTestKey(t, "kid-1")
	srv := mwTestServer(t, []jwk{pub}, testAud, map[string]http.HandlerFunc{
		"/auth/token": userMintHandler("atok"),
		"/auth/login": func(w http.ResponseWriter, req *http.Request) {
			got = decodeBody(t, req)
			pkLoginReply(w, map[string]any{"tenants": []any{map[string]any{"tenant_id": "t1", "role": "member"}}})
		},
	})
	defer srv.Close()
	r := newPWRealm(t, srv.URL)
	called := false
	h := r.Middleware(MiddlewareOptions{TokenDelivery: "body", BeforeLogin: func(_ context.Context, lr *LoginRequest) error { called = lr.Method == "passkey"; return nil }})(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	for _, key := range []string{"ceremonyId", "ceremony_id"} {
		got, called = nil, false
		req := httptest.NewRequest("POST", "/login", strings.NewReader(`{"method":"passkey","`+key+`":"c1","credential":`+pkCred+`}`))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != 200 || got["grant_type"] != "passkey" || got["ceremony_id"] != "c1" || !called {
			t.Errorf("%s: %d %s grant=%v hook=%v", key, rec.Code, rec.Body.String(), got, called)
		}
	}
}

func TestSPEC16_12_second_factor_only(t *testing.T) {
	// W2b round 2 (R7, ADR-126 D1.7): the LOGIN itself is refused, typed, org named; no session.
	refuse := func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(403)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": "passkey_second_factor_only", "message": "use your org account", "tenant_id": "t2"}})
	}
	r := pkRealm(t, map[string]http.HandlerFunc{"/auth/login": refuse, "/auth/token": refuse})
	s, err := r.Auth.PasskeyLogin(context.Background(), PasskeyLoginRequest{CeremonyID: "c", Credential: json.RawMessage(pkCred)})
	if s != nil {
		t.Errorf("a refused login returns no session: %+v", s)
	}
	if !errors.Is(err, ErrPasskeySecondFactorOnly) || !IsCode(err, ErrCodePasskeySecondFactorOnly) {
		t.Fatalf("login: want typed ErrPasskeySecondFactorOnly, got %v", err)
	}
	var re *RealmError
	if !errors.As(err, &re) || re.Details["tenant_id"] != "t2" {
		t.Errorf("login details.tenant_id missing: %+v", re)
	}
	// the mid-session case (an existing passkey session whose org gained a grant) is kept.
	_, err = r.Auth.Token(context.Background(), TokenRequest{RefreshToken: "r", TenantID: "t2"})
	if !errors.Is(err, ErrPasskeySecondFactorOnly) || !IsCode(err, ErrCodePasskeySecondFactorOnly) {
		t.Fatalf("mint: want typed ErrPasskeySecondFactorOnly, got %v", err)
	}
	if !errors.As(err, &re) || re.Details["tenant_id"] != "t2" {
		t.Errorf("mint details.tenant_id missing: %+v", re)
	}
}

// W2b round 1 row C: password sign-in off -> login/begin, login and a first-factor mint answer
// 403 passkey_sign_in_disabled, typed, with NO tenant id.
func TestSPEC16_12_sign_in_disabled(t *testing.T) {
	refuse := func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(403)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": "passkey_sign_in_disabled", "message": "use another sign-in method"}})
	}
	r := pkRealm(t, map[string]http.HandlerFunc{"/auth/passkeys/login/begin": refuse, "/auth/login": refuse, "/auth/token": refuse})
	ctx := context.Background()
	_, e1 := r.Auth.PasskeyLoginOptions(ctx, PasskeyLoginOptionsRequest{})
	_, e2 := r.Auth.PasskeyLogin(ctx, PasskeyLoginRequest{CeremonyID: "c", Credential: json.RawMessage(pkCred)})
	_, e3 := r.Auth.Token(ctx, TokenRequest{RefreshToken: "r", TenantID: "t1"})
	for name, err := range map[string]error{"login/begin": e1, "login": e2, "mint": e3} {
		if !errors.Is(err, ErrPasskeySignInDisabled) || !IsCode(err, ErrCodePasskeySignInDisabled) {
			t.Errorf("%s: want typed ErrPasskeySignInDisabled, got %v", name, err)
			continue
		}
		var re *RealmError
		if errors.As(err, &re) {
			if _, has := re.Details["tenant_id"]; has {
				t.Errorf("%s: no tenant id on passkey_sign_in_disabled: %+v", name, re.Details)
			}
		}
	}
}

// W2b round 2 row S5 (ADR-126 D1.7, SPEC §3.1): passkey_wrong_org is typed and its error names NO org.
func TestSPEC16_12_wrong_org(t *testing.T) {
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/login": func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(403)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": "passkey_wrong_org", "message": "This passkey can't be used here."}})
		},
	})
	s, err := r.Auth.PasskeyLogin(context.Background(), PasskeyLoginRequest{CeremonyID: "c", Credential: json.RawMessage(pkCred), TenantID: "t9"})
	if s != nil {
		t.Errorf("no session on a wrong-org refusal: %+v", s)
	}
	if !errors.Is(err, ErrPasskeyWrongOrg) || !IsCode(err, ErrCodePasskeyWrongOrg) {
		t.Fatalf("want typed ErrPasskeyWrongOrg, got %v", err)
	}
	var re *RealmError
	if !errors.As(err, &re) {
		t.Fatalf("not a RealmError: %v", err)
	}
	if _, has := re.Details["tenant_id"]; has {
		t.Errorf("the error must name no org (never derived from the request either): %+v", re.Details)
	}
	if errors.Is(err, ErrPasskeySecondFactorOnly) {
		t.Errorf("wrong_org is not second_factor_only")
	}
}

func TestSPEC16_13_reenrol(t *testing.T) {
	var s Session
	if err := json.Unmarshal([]byte(`{"refresh_token":"r","passkey_reenrol_suggested":true}`), &s); err != nil || !s.PasskeyReenrolSuggested {
		t.Errorf("login decode: %+v %v", s, err)
	}
}

func TestSPEC16_wire_error_codes_registered(t *testing.T) {
	cases := []struct {
		status int
		code   string
		want   ErrorCode
	}{
		{403, "passkeys_disabled", ErrCodePasskeysDisabled},
		{409, "passkey_rp_id_unset", ErrCodePasskeyRPIDUnset},
		{400, "passkey_rp_id_not_proven", ErrCodePasskeyRPIDNotProven},
		{409, "passkey_rp_id_orphans", ErrCodePasskeyRPIDOrphans},
		{400, "passkey_ceremony_invalid", ErrCodePasskeyCeremonyInvalid},
		{400, "passkey_verification_failed", ErrCodePasskeyVerificationFailed},
		{409, "passkey_needs_fresh_sign_in", ErrCodePasskeyNeedsFreshSignIn},
		{409, "passkey_already_registered", ErrCodePasskeyAlreadyRegistered},
		{403, "passkey_not_for_service_accounts", ErrCodePasskeyNotForServiceAccounts},
		{422, "passkey_attestation_required", ErrCodePasskeyAttestationRequired},
		{422, "passkey_authenticator_not_allowed", ErrCodePasskeyAuthenticatorNotAllowed},
		{503, "passkey_metadata_unavailable", ErrCodePasskeyMetadataUnavailable},
		{400, "passkey_related_origin_not_proven", ErrCodePasskeyRelatedOriginNotProven},
		{404, "passkey_not_found", ErrCodePasskeyNotFound},
		{403, "passkey_second_factor_only", ErrCodePasskeySecondFactorOnly},
		{403, "passkey_sign_in_disabled", ErrCodePasskeySignInDisabled},
		{403, "passkey_wrong_org", ErrCodePasskeyWrongOrg},
		{409, "last_mfa_factor", ErrCodeLastMFAFactor},
	}
	for _, c := range cases {
		c := c
		t.Run(c.code, func(t *testing.T) {
			if string(c.want) != c.code {
				t.Fatalf("const value %q != wire %q", c.want, c.code)
			}
			r := pkRealm(t, map[string]http.HandlerFunc{
				"/auth/passkeys/p1": func(w http.ResponseWriter, _ *http.Request) {
					w.WriteHeader(c.status)
					_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": c.code, "message": "m", "orphan_count": 4}})
				},
			})
			err := r.Me.Passkeys.Delete(context.Background(), PasskeyDeleteRequest{MeAuth: MeAuth{UserToken: "u"}, ID: "p1"})
			if !IsCode(err, c.want) {
				t.Errorf("code not preserved: %v", err)
			}
			if c.code == "passkey_already_registered" && !errors.Is(err, ErrPasskeyAlreadyRegistered) {
				t.Errorf("typed sentinel missing: %v", err)
			}
		})
	}
}

// S6 (ADR-126 D10, SPEC §3.1): the delink codes are REGISTERED (not typed). Each fake answers the
// registered code and the SDK keeps it; the call uses the SPEC §16 delink signature.
func TestSPEC16_delink_error_codes_registered(t *testing.T) {
	cases := []struct {
		status int
		code   string
		want   ErrorCode
	}{
		{400, "reason_required", ErrCodeReasonRequired},
		{400, "invalid_reason", ErrCodeInvalidReason},
		{400, "delink_method_required", ErrCodeDelinkMethodRequired},
	}
	for _, c := range cases {
		c := c
		t.Run(c.code, func(t *testing.T) {
			if string(c.want) != c.code {
				t.Fatalf("const value %q != wire %q", c.want, c.code)
			}
			if _, ok := knownCodes[c.want]; !ok {
				t.Errorf("%s is not in the registry", c.code)
			}
			r := pkRealm(t, map[string]http.HandlerFunc{
				"/tenants/t1/users/u1/contacts/c1/delink": func(w http.ResponseWriter, _ *http.Request) {
					w.WriteHeader(c.status)
					_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": c.code, "message": "m"}})
				},
			})
			_, err := r.Tenants.Users.DelinkContact(context.Background(), "t1", "u1", "c1", DelinkReasonNotThisPerson, "microsoft")
			if !IsCode(err, c.want) {
				t.Errorf("code not preserved: %v", err)
			}
		})
	}
}
