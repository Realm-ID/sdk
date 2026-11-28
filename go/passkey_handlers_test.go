package realmid

// RED tests for SPEC §16.5 (PasskeyHandlers). RED KIND: COMPILE ERROR (PasskeyHandlers, PasskeyOptions,
// PasskeyHandlerSet, DefaultPasskeyPaths do not exist yet). No stubs, by instruction.

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func pkCall(h http.Handler, method, path, body string, c *Claims) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer usertok")
	if c != nil {
		req = req.WithContext(context.WithValue(req.Context(), claimsKey, c))
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestSPEC16_5_constructor_refuses_nil_client(t *testing.T) {
	if s, err := PasskeyHandlers(nil, PasskeyOptions{}); err == nil || s != nil {
		t.Errorf("want (nil, error), got (%v, %v)", s, err)
	}
}

func TestSPEC16_5_mount_default_paths(t *testing.T) {
	r := pkRealm(t, nil)
	s, err := PasskeyHandlers(r, PasskeyOptions{})
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	s.Mount(mux, "/api")
	for _, c := range [][2]string{
		{"POST", "/api/passkeys/register/options"}, {"POST", "/api/passkeys/register/finish"},
		{"GET", "/api/passkeys"}, {"PATCH", "/api/passkeys/p1"}, {"DELETE", "/api/passkeys/p1"},
	} {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(c[0], c[1], strings.NewReader("{}")))
		if rec.Code == http.StatusNotFound || rec.Code == http.StatusMethodNotAllowed {
			t.Errorf("%s %s not mounted (%d)", c[0], c[1], rec.Code)
		}
	}
}

func TestSPEC16_5_user_token(t *testing.T) {
	// Every handler must send the inbound verified bearer as X-User-Token (the B3 bug).
	seen := map[string]string{}
	pk := map[string]any{"type": "passkey", "id": "p1", "name": "Mac", "authenticator_name": "iCloud", "created_at": 1700000000, "backup_eligible": true, "backup_state": true, "transports": []string{"internal"}, "state": "active", "rp_id": "example.com"}
	var finishBody map[string]any
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/passkeys/register/begin": func(w http.ResponseWriter, req *http.Request) {
			seen["options"] = req.Header.Get("X-User-Token")
			_ = json.NewEncoder(w).Encode(map[string]any{"ceremony_id": "c1", "public_key": map[string]any{"challenge": "AAA", "user": map[string]any{"id": "dXNlcg"}}, "expires_at": "2026-11-28T10:05:00Z"})
		},
		"/auth/passkeys/register/finish": func(w http.ResponseWriter, req *http.Request) {
			seen["finish"] = req.Header.Get("X-User-Token")
			b, _ := io.ReadAll(req.Body)
			_ = json.Unmarshal(b, &finishBody)
			w.WriteHeader(201)
			out := map[string]any{"recovery_codes": []string{"rc-1"}}
			for k, v := range pk {
				out[k] = v
			}
			_ = json.NewEncoder(w).Encode(out)
		},
		"/auth/mfa/authenticators": func(w http.ResponseWriter, req *http.Request) {
			seen["list"] = req.Header.Get("X-User-Token")
			_ = json.NewEncoder(w).Encode(map[string]any{"authenticators": []any{map[string]any{"type": "totp", "confirmed": true}, pk}, "backup_codes_remaining": 0})
		},
		"/auth/passkeys/p1": func(w http.ResponseWriter, req *http.Request) {
			seen[req.Method] = req.Header.Get("X-User-Token")
			if req.Method == "DELETE" {
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok"})
				return
			}
			_ = json.NewEncoder(w).Encode(pk)
		},
	})
	s, err := PasskeyHandlers(r, PasskeyOptions{})
	if err != nil {
		t.Fatal(err)
	}
	c := freshClaims()

	rec := pkCall(s.RegisterOptions, "POST", "/x", `{}`, c)
	var opt map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &opt)
	if rec.Code != 200 || opt["ceremonyId"] != "c1" || opt["expiresAt"] == nil || opt["publicKey"] == nil {
		t.Errorf("options camelCase: %d %s", rec.Code, rec.Body.String())
	}
	if pubKey, _ := json.Marshal(opt["publicKey"]); !strings.Contains(string(pubKey), `"user":{"id":"dXNlcg"}`) {
		t.Errorf("publicKey must pass through un-recased: %s", pubKey)
	}

	rec = pkCall(s.RegisterFinish, "POST", "/x", `{"ceremonyId":"c1","credential":{"id":"AQID","rawId":"AQID","x_future":1},"name":"Mac"}`, c)
	var fin map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &fin)
	if rec.Code != 201 && rec.Code != 200 || fin["authenticatorName"] != "iCloud" || fin["rpId"] != "example.com" ||
		fin["backupEligible"] != true || fin["recoveryCodes"] == nil {
		t.Errorf("finish camelCase passkey: %d %s", rec.Code, rec.Body.String())
	}
	if finishBody["ceremony_id"] != "c1" || finishBody["name"] != "Mac" {
		t.Errorf("finish issuer body: %v", finishBody)
	}
	if cred, _ := json.Marshal(finishBody["credential"]); !strings.Contains(string(cred), "x_future") {
		t.Errorf("credential must pass through: %s", cred)
	}

	rec = pkCall(s.List, "GET", "/x", ``, c)
	var lst struct {
		Passkeys []map[string]any `json:"passkeys"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &lst)
	if rec.Code != 200 || len(lst.Passkeys) != 1 || lst.Passkeys[0]["id"] != "p1" {
		t.Errorf("list must be {passkeys:[...]} filtered to passkeys: %d %s", rec.Code, rec.Body.String())
	}

	// Rename / Delete read the id from the path value; drive through a mux so PathValue is set.
	mux := http.NewServeMux()
	s.Mount(mux, "")
	for _, m := range []struct{ method, body string }{{"PATCH", `{"name":"New"}`}, {"DELETE", ``}} {
		req := httptest.NewRequest(m.method, "/passkeys/p1", strings.NewReader(m.body))
		req.Header.Set("Authorization", "Bearer usertok")
		rr := httptest.NewRecorder()
		// Mount's handlers need claims; wrap the mux so every request carries them.
		http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
			mux.ServeHTTP(w, q.WithContext(context.WithValue(q.Context(), claimsKey, c)))
		}).ServeHTTP(rr, req)
		if rr.Code != 200 {
			t.Errorf("%s: %d %s", m.method, rr.Code, rr.Body.String())
		}
	}
	for k, v := range seen {
		if v != "usertok" {
			t.Errorf("%s sent X-User-Token=%q, want the inbound bearer %q", k, v, "usertok")
		}
	}
	for _, k := range []string{"options", "finish", "list", "PATCH", "DELETE"} {
		if _, ok := seen[k]; !ok {
			t.Errorf("handler for %s never reached the issuer", k)
		}
	}
}

func TestSPEC16_5_unauthenticated_401(t *testing.T) {
	r := pkRealm(t, nil)
	s, _ := PasskeyHandlers(r, PasskeyOptions{})
	for name, h := range map[string]http.Handler{"options": s.RegisterOptions, "finish": s.RegisterFinish, "list": s.List, "rename": s.Rename, "delete": s.Delete} {
		if rec := pkCall(h, "POST", "/x", `{}`, nil); rec.Code != 401 {
			t.Errorf("%s without claims: %d, want 401", name, rec.Code)
		}
	}
}

func TestSPEC16_5_step_up_relayed(t *testing.T) {
	r := pkRealm(t, map[string]http.HandlerFunc{
		"/auth/passkeys/register/begin": func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(412)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error":               map[string]any{"code": "mfa_required", "message": "step up"},
				"mfa_challenge_token": "chal-1", "methods": []string{"totp", "passkey"}, "operation": "passkey.register",
			})
		},
		"/auth/passkeys/p9": func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(409)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": "passkey_needs_fresh_sign_in", "message": "sign in again"}})
		},
	})
	s, _ := PasskeyHandlers(r, PasskeyOptions{})
	rec := pkCall(s.RegisterOptions, "POST", "/x", `{}`, freshClaims())
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	errObj, _ := out["error"].(map[string]any)
	if rec.Code != 412 || errObj["code"] != "mfa_required" || out["mfa_challenge_token"] != "chal-1" {
		t.Fatalf("412 envelope not relayed with both levels: %d %s", rec.Code, rec.Body.String())
	}
	if m, _ := json.Marshal(out["methods"]); string(m) != `["totp","passkey"]` {
		t.Errorf("issuer methods list must be relayed as is: %s", m)
	}

	mux := http.NewServeMux()
	s.Mount(mux, "")
	req := httptest.NewRequest("DELETE", "/passkeys/p9", nil)
	rr := httptest.NewRecorder()
	http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		mux.ServeHTTP(w, q.WithContext(context.WithValue(q.Context(), claimsKey, freshClaims())))
	}).ServeHTTP(rr, req)
	if rr.Code != 409 || !strings.Contains(rr.Body.String(), "passkey_needs_fresh_sign_in") {
		t.Errorf("409 must be relayed as is: %d %s", rr.Code, rr.Body.String())
	}
}
