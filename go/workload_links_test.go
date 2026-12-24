package realmid

// SPEC §17 (ADR-057 § Amendment 2026-12-23): customer workload links and sign-in. Each test
// cites its row of the §17.7 table.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const subjectJWT = "workload.identity.token"

func refusal(code string) map[string]any {
	e := map[string]any{"message": "refused"}
	if code != "" {
		e["code"] = code
	}
	return map[string]any{"error": e}
}

// tokenExchange installs h for the token-exchange calls; the platform mint stays fakeIssuer's.
func tokenExchange(f *fakeIssuer, status int, body any) {
	f.on("/auth/token", func(w http.ResponseWriter, _ *http.Request, _ map[string]any) {
		jsonReply(w, status, body)
	})
}

// exchanges returns the recorded workload exchanges on path, platform mints excluded.
func exchanges(f *fakeIssuer, path string) []seenReq {
	var out []seenReq
	for _, s := range f.reqs(path) {
		if s.Body["grant_type"] != "platform_api_key" {
			out = append(out, s)
		}
	}
	return out
}

func realmErr(t *testing.T, err error) *RealmError {
	t.Helper()
	var re *RealmError
	if !errors.As(err, &re) {
		t.Fatalf("err = %v, want a *RealmError", err)
	}
	return re
}

func TestSPEC17_1_target(t *testing.T) {
	f := newFakeIssuer(t)
	base := "/platforms/" + testRealmID + "/federation-bindings"
	row := map[string]any{"id": "fb1", "status": "active",
		"target": map[string]any{"kind": "service_account", "tenant_id": "t1", "user_id": "sa1"}}
	f.on(base, func(w http.ResponseWriter, r *http.Request, _ map[string]any) {
		if r.Method == "GET" {
			jsonReply(w, 200, map[string]any{"items": []any{row}})
			return
		}
		jsonReply(w, 200, row)
	})
	r := f.realm(t, nil)
	in := FederationBindingCreate{
		Issuer: "https://accounts.google.com", MatchClaims: map[string]string{"sub": "1"},
		Target: &FederationBindingTarget{Kind: FederationTargetServiceAccount, TenantID: "t1", UserID: "sa1"},
	}
	if _, err := r.FederationBindings.Create(context.Background(), in); err != nil {
		t.Fatalf("Create: %v", err)
	}
	in.Target = nil
	if _, err := r.FederationBindings.Create(context.Background(), in); err != nil {
		t.Fatalf("Create without target: %v", err)
	}
	sent := f.reqs(base)
	got, _ := json.Marshal(sent[0].Body["target"])
	const want = `{"kind":"service_account","tenant_id":"t1","user_id":"sa1"}`
	if string(got) != want {
		t.Errorf("target on the wire = %s, want %s", got, want)
	}
	if _, ok := sent[1].Body["target"]; ok {
		t.Errorf("target sent when none was given: %v", sent[1].Body)
	}

	page, err := r.FederationBindings.List(context.Background()).Page(context.Background(), nil)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if tg := page.Items[0].Target; tg == nil || tg.Kind != "service_account" || tg.TenantID != "t1" || tg.UserID != "sa1" {
		t.Fatalf("listed target = %+v", tg)
	}
	enc, _ := json.Marshal(page.Items[0])
	if !strings.Contains(string(enc), `"target":`+want) {
		t.Errorf("re-encoded row lost target: %s", enc)
	}
	if FederationTargetPlatform != "platform" || FederationTargetPlatformMgmt != "platform_mgmt" {
		t.Errorf("kind constants = %q %q", FederationTargetPlatform, FederationTargetPlatformMgmt)
	}
}

func TestSPEC17_2_org_links(t *testing.T) {
	f := newFakeIssuer(t)
	f.on("/tenants/t1/federation-bindings", func(w http.ResponseWriter, _ *http.Request, _ map[string]any) {
		jsonReply(w, 200, map[string]any{"items": []any{map[string]any{"id": "fb1"}}, "next_cursor": "c2", "has_more": true})
	})
	f.on("/tenants/t1/federation-bindings/fb1", func(w http.ResponseWriter, r *http.Request, _ map[string]any) {
		if r.Header.Get("X-User-Token") == "stale" {
			jsonReply(w, 412, map[string]any{"error": map[string]any{"code": "mfa_required", "message": "step up",
				"mfa_challenge_token": "chal", "methods": []any{"totp"}}})
			return
		}
		jsonReply(w, 200, map[string]any{"status": "revoked", "id": "fb1"})
	})
	r := f.realm(t, nil)
	ctx := WithUserToken(context.Background(), "person")

	page, err := r.Tenants.FederationBindings.List(ctx, "t1").Page(ctx, nil)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if !page.HasMore || page.NextCursor != "c2" || len(page.Items) != 1 || page.Items[0].ID != "fb1" || page.Total != nil {
		t.Errorf("page = %+v", page)
	}
	res, err := r.Tenants.FederationBindings.Revoke(ctx, "t1", "fb1")
	if err != nil {
		t.Fatalf("Revoke: %v", err)
	}
	if res.Status != "revoked" || res.ID != "fb1" {
		t.Errorf("revoke = %+v", res)
	}
	list, del := f.reqs("/tenants/t1/federation-bindings"), f.reqs("/tenants/t1/federation-bindings/fb1")
	if len(list) != 1 || list[0].Method != "GET" || list[0].UserToken != "person" || list[0].Auth != "Bearer ptok" {
		t.Errorf("list request = %+v", list)
	}
	if len(del) != 1 || del[0].Method != "DELETE" || del[0].UserToken != "person" || del[0].Auth != "Bearer ptok" {
		t.Errorf("revoke request = %+v", del)
	}

	// A server that states has_more:false beside a cursor has said stop.
	f.on("/tenants/t1/federation-bindings", func(w http.ResponseWriter, _ *http.Request, _ map[string]any) {
		jsonReply(w, 200, map[string]any{"items": []any{}, "next_cursor": "c3", "has_more": false})
	})
	last, err := r.Tenants.FederationBindings.List(ctx, "t1").Page(ctx, nil)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if last.HasMore || last.NextCursor != "c3" {
		t.Errorf("page with has_more:false = %+v", last)
	}

	stale := WithUserToken(context.Background(), "stale")
	_, err = r.Tenants.FederationBindings.Revoke(stale, "t1", "fb1")
	re := realmErr(t, err)
	tok, methods := re.MFAChallenge()
	if re.Code != ErrCodeMFARequired || tok != "chal" || len(methods) != 1 {
		t.Errorf("412 = %v tok=%q methods=%v", re, tok, methods)
	}
}

// Without an actor the request is sent and the issuer's 403 reaches the caller.
func TestSPEC17_2_org_links_no_actor(t *testing.T) {
	f := newFakeIssuer(t)
	refuse := func(w http.ResponseWriter, _ *http.Request, _ map[string]any) {
		jsonReply(w, 403, refusal("actor_required"))
	}
	f.on("/tenants/t1/federation-bindings", refuse)
	f.on("/tenants/t1/federation-bindings/fb1", refuse)
	r := f.realm(t, nil)
	ctx := context.Background()
	_, listErr := r.Tenants.FederationBindings.List(ctx, "t1").Page(ctx, nil)
	_, revokeErr := r.Tenants.FederationBindings.Revoke(ctx, "t1", "fb1")
	for _, err := range []error{listErr, revokeErr} {
		if re := realmErr(t, err); re.HTTPStatus != 403 || !IsActorRequired(err) {
			t.Errorf("err = %v status=%d, want the issuer's 403 actor_required", err, re.HTTPStatus)
		}
	}
	if n := len(f.reqs("/tenants/t1/federation-bindings")) + len(f.reqs("/tenants/t1/federation-bindings/fb1")); n != 2 {
		t.Errorf("requests = %d, want both sent", n)
	}
}

func TestSPEC17_4_missing_link_id(t *testing.T) {
	for _, c := range []struct {
		name, want string
		req        WorkloadLoginRequest
	}{
		{"no link id", "missing_binding_id", WorkloadLoginRequest{SubjectToken: subjectJWT}},
		{"neither: the link id is checked first", "missing_binding_id", WorkloadLoginRequest{}},
		{"no subject token", "missing_subject_token", WorkloadLoginRequest{BindingID: "fb1"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			f := newFakeIssuer(t)
			_, err := f.realm(t, nil).Auth.WorkloadLogin(context.Background(), c.req)
			re := realmErr(t, err)
			if re.Code != ErrCodeBadRequest || re.HTTPStatus != 400 || re.Details["server_code"] != c.want {
				t.Errorf("err = %v details=%v, want bad_request 400 %s", re, re.Details, c.want)
			}
			if p := f.paths(); len(p) != 0 {
				t.Errorf("requests left the client: %v", p)
			}
			if strings.Contains(re.Error(), subjectJWT) {
				t.Errorf("the identity token is in the error: %v", re)
			}
		})
	}
}

func TestSPEC17_4_exchange(t *testing.T) {
	f := newFakeIssuer(t)
	var ip string
	f.on("/auth/token", func(w http.ResponseWriter, r *http.Request, _ map[string]any) {
		ip = r.Header.Get("X-On-Behalf-Of-IP")
		jsonReply(w, 200, map[string]any{"access_token": "minted-access-token", "expires_in": 300, "subject_type": "service"})
	})
	var logs bytes.Buffer
	r := f.realm(t, func(c *Config) {
		c.Logger = slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	})
	out, err := r.Auth.WorkloadLogin(context.Background(),
		WorkloadLoginRequest{SubjectToken: subjectJWT, BindingID: "fb1", OnBehalfOfIP: "203.0.113.9"})
	if err != nil {
		t.Fatalf("WorkloadLogin: %v", err)
	}
	if out.AccessToken != "minted-access-token" || out.ExpiresIn != 300 || out.SubjectType != "service" ||
		out.RefreshToken != "" || out.TenantID != "" || out.Role != "" {
		t.Errorf("result = %+v", out)
	}
	got := exchanges(f, "/auth/token")
	if len(got) != 1 || got[0].Auth != "Bearer ptok" || got[0].UserToken != "" || ip != "203.0.113.9" {
		t.Fatalf("requests = %+v ip=%q", got, ip)
	}
	body, _ := json.Marshal(got[0].Body)
	want, _ := json.Marshal(map[string]any{
		"grant_type":         "urn:ietf:params:oauth:grant-type:token-exchange",
		"subject_token":      subjectJWT,
		"subject_token_type": "urn:ietf:params:oauth:token-type:jwt",
		"binding_id":         "fb1",
		"platform_id":        testRealmID,
	})
	if string(body) != string(want) {
		t.Errorf("body = %s, want %s", body, want)
	}
	if !strings.Contains(logs.String(), "/auth/token") {
		t.Fatalf("no request was logged, so the two checks below prove nothing: %q", logs.String())
	}
	for _, secret := range []string{subjectJWT, "minted-access-token"} {
		if strings.Contains(logs.String(), secret) {
			t.Errorf("%q was logged", secret)
		}
	}
}

func TestSPEC17_4_split(t *testing.T) {
	k := newSplitKey(t, "split-1")
	f := newFakeIssuer(t)
	claims := userClaims(issuerOf(f))
	var ip string
	f.on("/auth/token/partial", func(w http.ResponseWriter, req *http.Request, _ map[string]any) {
		ip = req.Header.Get("X-On-Behalf-Of-IP")
		a := k.partialAnswer(t, claims, "")
		a["subject_type"] = "service"
		jsonReply(w, 200, a)
	})
	r := f.realm(t, func(c *Config) { c.Split = true; c.ShareSource = &memShares{b: k.bundle(testRealmID)} })
	out, err := r.Auth.WorkloadLogin(context.Background(),
		WorkloadLoginRequest{SubjectToken: subjectJWT, BindingID: "fb1", OnBehalfOfIP: "203.0.113.9"})
	if ip != "203.0.113.9" {
		t.Errorf("X-On-Behalf-Of-IP on the partial path = %q", ip)
	}
	if err != nil {
		t.Fatalf("WorkloadLogin: %v", err)
	}
	if out.AccessToken != k.fullJWT(t, claims) { // RS256 is deterministic: the whole-key signature verifies
		t.Errorf("access token is not the finished signature: %q", out.AccessToken)
	}
	got := f.reqs("/auth/token/partial")
	if len(got) != 1 || got[0].Body["binding_id"] != "fb1" || got[0].Body["platform_id"] != testRealmID {
		t.Errorf("partial requests = %+v", got)
	}
	if n := len(exchanges(f, "/auth/token")); n != 0 {
		t.Errorf("a split handle sent %d exchanges to /auth/token", n)
	}
}

// The clock moves past the 5s floor under which a platform token is never
// re-minted, so only the never-resent list keeps the identity token from being
// sent twice (SPEC §4.0 rule 4b).
func TestSPEC17_4_once(t *testing.T) {
	k := newSplitKey(t, "split-1")
	for _, split := range []bool{false, true} {
		path := "/auth/token"
		if split {
			path = "/auth/token/partial"
		}
		for _, c := range []struct {
			name   string
			status int
			code   string
			want   ErrorCode
		}{
			{"invalid_bearer", 401, "invalid_bearer", ErrCodeUnauthorized},
			{"code-less 401", 401, "", ErrCodeUnauthorized},
			{"binding_refused", 401, "binding_refused", ErrCodeBindingRefused},
			{"assertion_replayed", 409, "assertion_replayed", ErrCodeAssertionReplayed},
		} {
			t.Run(path+" "+c.name, func(t *testing.T) {
				f := newFakeIssuer(t)
				f.on(path, func(w http.ResponseWriter, _ *http.Request, _ map[string]any) {
					jsonReply(w, c.status, refusal(c.code))
				})
				now := time.Now()
				r := f.realm(t, func(cfg *Config) {
					cfg.Clock = func() time.Time { return now }
					if split {
						cfg.Split, cfg.ShareSource = true, &memShares{b: k.bundle(testRealmID)}
					}
				})
				if _, err := r.platformToken.get(context.Background()); err != nil {
					t.Fatalf("mint: %v", err)
				}
				now = now.Add(10 * time.Second)

				_, err := r.Auth.WorkloadLogin(context.Background(),
					WorkloadLoginRequest{SubjectToken: subjectJWT, BindingID: "fb1"})
				re := realmErr(t, err)
				if re.Code != c.want || re.HTTPStatus != c.status {
					t.Errorf("err = %v, want %d %s", re, c.status, c.want)
				}
				if n := len(exchanges(f, path)); n != 1 {
					t.Errorf("the identity token was sent %d times, want once", n)
				}
				mints := 0
				for _, s := range f.reqs("/auth/token") {
					if s.Body["grant_type"] == "platform_api_key" {
						mints++
					}
				}
				if mints != 1 {
					t.Errorf("platform mints = %d, want one", mints)
				}
			})
		}
	}
}

func TestSPEC17_4_whose_fault(t *testing.T) {
	req := WorkloadLoginRequest{SubjectToken: subjectJWT, BindingID: "fb1"}
	for _, code := range []string{"invalid_bearer", "platform_bearer_required", "bff_bearer_invalid_tenant",
		"binding_requires_repository_ids"} {
		t.Run(code, func(t *testing.T) {
			f := newFakeIssuer(t)
			tokenExchange(f, 401, refusal(code))
			_, err := f.realm(t, nil).Auth.WorkloadLogin(context.Background(), req)
			re := realmErr(t, err)
			if re.Code != ErrCodeUnauthorized || re.Details["server_code"] != code {
				t.Errorf("err = %v details=%v, want unauthorized + %s", re, re.Details, code)
			}
		})
	}
	t.Run("bare 401 from the exchange has no server_code", func(t *testing.T) {
		f := newFakeIssuer(t)
		tokenExchange(f, 401, refusal("unauthorized"))
		_, err := f.realm(t, nil).Auth.WorkloadLogin(context.Background(), req)
		re := realmErr(t, err)
		if _, ok := re.Details["server_code"]; ok || re.Code != ErrCodeUnauthorized {
			t.Errorf("err = %v details=%v", re, re.Details)
		}
	})
	for _, c := range []struct{ name, stated, want string }{
		{"platform key refused", "invalid_credentials", "invalid_credentials"},
		{"bare unauthorized from the platform mint", "unauthorized", "platform_token_unavailable"},
		{"code-less 401 from the platform mint", "", "platform_token_unavailable"},
	} {
		t.Run(c.name, func(t *testing.T) {
			calls := 0
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				calls++
				jsonReply(w, 401, refusal(c.stated))
			}))
			defer srv.Close()
			r, err := NewRealm(Config{SessionStore: NewMemorySessionStore(), RealmID: testRealmID, APIKey: "rk", BaseURL: srv.URL})
			if err != nil {
				t.Fatal(err)
			}
			_, err = r.Auth.WorkloadLogin(context.Background(), req)
			re := realmErr(t, err)
			if re.Code != ErrCodeUnauthorized || re.HTTPStatus != 401 || re.Details["server_code"] != c.want {
				t.Errorf("err = %v details=%v, want unauthorized + %s", re, re.Details, c.want)
			}
			if calls != 1 {
				t.Errorf("calls = %d, want the mint only", calls)
			}
		})
	}
}

// A registered code from the platform's own mint arrives on Code.
func TestSPEC17_4_whose_fault_registered_mint_code(t *testing.T) {
	for _, c := range []struct {
		status int
		want   ErrorCode
	}{
		{410, ErrCodeRealmSuspended},
		{403, ErrCodeUserSuspended},
		{403, ErrCodeTenantDisabled},
		{429, ErrCodeRateLimited},
	} {
		t.Run(string(c.want), func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				jsonReply(w, c.status, refusal(string(c.want)))
			}))
			defer srv.Close()
			r, err := NewRealm(Config{SessionStore: NewMemorySessionStore(), RealmID: testRealmID, APIKey: "rk", BaseURL: srv.URL})
			if err != nil {
				t.Fatal(err)
			}
			_, err = r.Auth.WorkloadLogin(context.Background(), WorkloadLoginRequest{SubjectToken: subjectJWT, BindingID: "fb1"})
			re := realmErr(t, err)
			if re.Code != c.want || re.HTTPStatus != c.status || re.Details["server_code"] != nil {
				t.Errorf("err = %v details=%v, want %d %s on Code", re, re.Details, c.status, c.want)
			}
		})
	}
}

func TestSPEC17_5_confirm_links(t *testing.T) {
	f := newFakeIssuer(t)
	var queries []string
	f.on("/tenants/t1/users/sa1/role", func(w http.ResponseWriter, r *http.Request, _ map[string]any) {
		queries = append(queries, r.URL.RawQuery)
		if r.URL.Query().Get("confirm_links") != "true" {
			jsonReply(w, 409, map[string]any{"error": map[string]any{"code": "service_account_has_links",
				"message": "has links", "active_links": 2}})
			return
		}
		jsonReply(w, 200, map[string]any{"id": "sa1", "role": "admin", "tenant_id": "t1"})
	})
	r := f.realm(t, nil)
	ctx := context.Background()

	_, err := r.Tenants.UpdateUserRole(ctx, "t1", "sa1", "admin")
	re := realmErr(t, err)
	if re.Code != ErrCodeServiceAccountHasLinks || re.Details["active_links"] != float64(2) {
		t.Errorf("err = %v details=%v", re, re.Details)
	}
	if _, err := r.Tenants.UpdateUserRoleWithOptions(ctx, "t1", "sa1", "admin", UpdateUserRoleOptions{}); err == nil {
		t.Error("an unconfirmed call succeeded")
	}
	out, err := r.Tenants.UpdateUserRoleWithOptions(ctx, "t1", "sa1", "admin", UpdateUserRoleOptions{ConfirmLinks: true})
	if err != nil {
		t.Fatalf("confirmed: %v", err)
	}
	if out.Role != "admin" {
		t.Errorf("result = %+v", out)
	}
	if strings.Join(queries, "|") != "||confirm_links=true" {
		t.Errorf("queries = %q", queries)
	}
}

func TestSPEC17_6_codes(t *testing.T) {
	for code, c := range map[string]struct {
		status int
		want   ErrorCode
	}{
		"binding_refused":           {401, ErrCodeBindingRefused},
		"binding_owner_only":        {403, ErrCodeBindingOwnerOnly},
		"binding_managers_only":     {403, ErrCodeBindingManagersOnly},
		"service_account_has_links": {409, ErrCodeServiceAccountHasLinks},
	} {
		body, _ := json.Marshal(refusal(code))
		re := ParseErrorEnvelope(body, c.status)
		if re.Code != c.want || string(re.Code) != code {
			t.Errorf("%s: Code = %q details=%v, want it on Code", code, re.Code, re.Details)
		}
		if _, ok := re.Details["server_code"]; ok {
			t.Errorf("%s also landed in server_code", code)
		}
	}
}
