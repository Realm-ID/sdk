package realmid

import (
	ctxpkg "context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const signInState = `{"items":[{"id":"d1","provider":"microsoft","directory_id":"7f3c","domain":"globex.example","added_at":"2027-01-03T10:00:00Z","added_by":{"id":"u1","name":"Priya Shah"}}],"yours":{"provider":"microsoft","directory_id":"7f3c","domain":"globex.example","can_add":false,"reason":"already_named"},"accepted_domains":[],"members":{"ready":9,"other_account":3,"not_known":-1,"outside_address":4,"no_address":1,"exceptions":1},"domains":[{"domain":"de.globex.example","checked":false,"people_only_here":3}]}`

func signInRealm(t *testing.T, h map[string]http.HandlerFunc) *Realm {
	t.Helper()
	srv := authTestServer(t, h)
	t.Cleanup(srv.Close)
	return newPWRealm(t, srv.URL)
}

// SPEC18_calls: every answer is bare JSON. A state without items (wrapped in `data`, say) is an
// error, never "the rule is off".
func TestSPEC18_calls_answers_are_bare(t *testing.T) {
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/directories": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(`{"data":` + signInState + `}`))
		},
	})
	got, err := r.Tenants.SignIn.Directories(ctxpkg.Background(), "t1")
	var re *RealmError
	if !errors.As(err, &re) || re.Code != ErrCodeServerError || got != nil {
		t.Fatalf("got = %+v err = %v", got, err)
	}
}

// SPEC18_refusal: the sign-in of a person's only organization is the typed refusal, session kept.
func TestSPEC18_refusal_at_sign_in(t *testing.T) {
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/auth/login": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(`{"refresh_token":"r","expires_in":900,"user":{"id":"u1"},"tenants":[{"tenant_id":"t1","role":"member"}]}`))
		},
		"/auth/token": func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(403)
			_, _ = w.Write([]byte(`{"error":{"code":"directory_sign_in_required","message":"m","tenant_id":"t1","provider":"microsoft","domain":"globex.example"}}`))
		},
	})
	_, err := r.Auth.Login(ctxpkg.Background(), LoginRequest{Method: "google", ProviderToken: "x"})
	got, ok := AsDirectorySignInRequired(err)
	var lme *LoginMintError
	if !errors.Is(err, ErrDirectorySignInRequired) || !ok || got.TenantID != "t1" || !errors.As(err, &lme) || lme.Session.RefreshToken != "r" {
		t.Fatalf("err = %v got = %+v", err, got)
	}
}

// SPEC18_marks: the middleware's login answer relays not_opened and the marks.
func TestSPEC18_marks_middleware_relays(t *testing.T) {
	srv := mwTestServer(t, nil, testAud, map[string]http.HandlerFunc{
		"/auth/login": func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"refresh_token":"r","expires_in":900,"user":{"id":"u1"},"tenants":[{"tenant_id":"t1","role":"member","directory_sign_in_required":true,"directory":{"provider":"microsoft","domain":"globex.example"}},{"tenant_id":"t2","role":"member"}],"not_opened":[{"tenant_id":"t3","code":"contact_admin_required"}]}`))
		},
	})
	defer srv.Close()
	r, _ := NewRealm(Config{SessionStore: NewMemorySessionStore(), RealmID: testRealmID, APIKey: "rk", BaseURL: srv.URL})
	h := r.Middleware(MiddlewareOptions{TokenDelivery: "body"})(http.NotFoundHandler())
	req := httptest.NewRequest("POST", "/login", strings.NewReader(`{"method":"google","provider_token":"x"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var body struct {
		Tenants   []map[string]any  `json:"tenants"`
		NotOpened []NotOpenedTenant `json:"not_opened"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || rec.Code != 200 {
		t.Fatalf("%d %s %v", rec.Code, rec.Body.String(), err)
	}
	if len(body.NotOpened) != 1 || body.NotOpened[0].TenantID != "t3" || len(body.Tenants) != 2 || body.Tenants[0]["directory_sign_in_required"] != true {
		t.Fatalf("body = %s", rec.Body.String())
	}
	if _, sent := body.Tenants[1]["directory_sign_in_required"]; sent {
		t.Fatalf("an unmarked organization carries the mark: %s", rec.Body.String())
	}
}

// SPEC18_calls: including a checked domain, and what waits for it (SPEC §18).
func TestSPEC18_calls_include_domain(t *testing.T) {
	const state = `{"items":[],"accepted_domains":[],"domains":[{"domain":"globex.example","checked":true,"included":true,"people_only_here":11},{"domain":"de.globex.example","checked":true,"included":false,"people_only_here":15,"waiting":{"people":-1,"ready":-1,"with_password":-1,"to_clear":-1,"locks_you_out":true}},{"domain":"fr.globex.example","checked":false,"people_only_here":3}]}`
	var bodies []map[string]any
	var seen []string
	status, answer := 200, state
	h := func(w http.ResponseWriter, req *http.Request) {
		seen = append(seen, req.Method+" "+req.URL.Path)
		bodies = append(bodies, decodeBody(t, req))
		w.WriteHeader(status)
		_, _ = w.Write([]byte(answer))
	}
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/directories":            h,
		"/tenants/t1/sign-in/directories/d1/domains": h,
	})
	ctx := ctxpkg.Background()
	got, err := r.Tenants.SignIn.IncludeDomain(ctx, "t1", "d1", "de.globex.example")
	if err != nil {
		t.Fatal(err)
	}
	if seen[0] != "POST /tenants/t1/sign-in/directories/d1/domains" || len(bodies[0]) != 1 || bodies[0]["domain"] != "de.globex.example" {
		t.Fatalf("seen = %v bodies = %v", seen, bodies)
	}
	d := got.Domains
	if d[0].Included == nil || !*d[0].Included || d[0].Waiting != nil || d[1].Included == nil || *d[1].Included || d[2].Included != nil {
		t.Fatalf("included = %+v", d)
	}
	if w := d[1].Waiting; w == nil || *w != (SignInDomainWaiting{People: -1, Ready: -1, WithPassword: -1, ToClear: -1, LocksYouOut: true}) {
		t.Fatalf("waiting = %+v", w)
	}
	req := SignInDirectoryRequest{Provider: "microsoft", DirectoryID: "7f3c"}
	if _, err := r.Tenants.SignIn.AddDirectory(ctx, "t1", req); err != nil {
		t.Fatal(err)
	}
	if _, sent := bodies[1]["include_domains"]; sent {
		t.Fatalf("include_domains sent when empty: %v", bodies[1])
	}
	req.IncludeDomains = []string{"de.globex.example"}
	if _, err := r.Tenants.SignIn.AddDirectory(ctx, "t1", req); err != nil {
		t.Fatal(err)
	}
	if l, _ := bodies[2]["include_domains"].([]any); len(l) != 1 || l[0] != "de.globex.example" {
		t.Fatalf("body = %v", bodies[2])
	}
	status, answer = 409, `{"error":{"code":"domain_not_includable","message":"m","domain":"de.globex.example","reason":"rule_is_off"}}`
	_, err = r.Tenants.SignIn.IncludeDomain(ctx, "t1", "d1", "de.globex.example")
	var re *RealmError
	if !errors.As(err, &re) || re.Code != "domain_not_includable" || re.Details["domain"] != "de.globex.example" || re.Details["reason"] != "rule_is_off" {
		t.Fatalf("refusal = %v", err)
	}
	for _, code := range []string{"domain_not_includable", "domain_required", "directory_not_found"} {
		if !isKnownCode(code) {
			t.Errorf("%s not registered", code)
		}
	}
}

// SPEC18_calls: the platform clears the owner's old link (SPEC §18).
func TestSPEC18_calls_owner_link_clear(t *testing.T) {
	var status int
	var answer string
	var seen []string
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/owner-link/clear": func(w http.ResponseWriter, req *http.Request) {
			seen = append(seen, req.Method+" "+req.URL.Path)
			w.WriteHeader(status)
			_, _ = w.Write([]byte(answer))
		},
	})
	ctx := ctxpkg.Background()
	status, answer = 200, `{"status":"cleared","provider":"microsoft","owner_notified":false}`
	got, err := r.Tenants.SignIn.ClearOwnerLink(ctx, "t1")
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != "cleared" || got.Provider != "microsoft" || got.OwnerNotified == nil || *got.OwnerNotified {
		t.Fatalf("cleared = %+v", got)
	}
	status, answer = 200, `{"status":"nothing_to_clear"}`
	got, err = r.Tenants.SignIn.ClearOwnerLink(ctx, "t1")
	if err != nil || got.Status != "nothing_to_clear" || got.Provider != "" || got.OwnerNotified != nil {
		t.Fatalf("nothing = %+v %v", got, err)
	}
	status, answer = 409, `{"error":{"code":"owner_link_not_clearable","message":"m","reason":"rule_is_on"}}`
	_, err = r.Tenants.SignIn.ClearOwnerLink(ctx, "t1")
	var re *RealmError
	if !errors.As(err, &re) || re.Code != "owner_link_not_clearable" || re.Details["reason"] != "rule_is_on" {
		t.Fatalf("refusal = %v", err)
	}
	if !isKnownCode("owner_link_not_clearable") {
		t.Error("owner_link_not_clearable not registered")
	}
	if len(seen) != 3 || seen[0] != "POST /tenants/t1/sign-in/owner-link/clear" {
		t.Fatalf("seen = %v", seen)
	}
}

// SPEC18_calls: the three directory routes, -1 kept.
func TestSPEC18_calls_directories(t *testing.T) {
	for name, wire := range map[string]string{"bare": signInState} {
		t.Run(name, func(t *testing.T) {
			var seen []string
			var posted map[string]any
			h := func(w http.ResponseWriter, req *http.Request) {
				seen = append(seen, req.Method+" "+req.URL.Path)
				if req.Method == "POST" {
					posted = decodeBody(t, req)
				}
				_, _ = w.Write([]byte(wire))
			}
			r := signInRealm(t, map[string]http.HandlerFunc{
				"/tenants/t1/sign-in/directories":    h,
				"/tenants/t1/sign-in/directories/d1": h,
			})
			ctx := ctxpkg.Background()
			got, err := r.Tenants.SignIn.Directories(ctx, "t1")
			if err != nil {
				t.Fatal(err)
			}
			if len(got.Items) != 1 || got.Items[0].DirectoryID != "7f3c" || got.Items[0].AddedBy.Name != "Priya Shah" {
				t.Fatalf("items = %+v", got.Items)
			}
			if got.Members == nil || got.Members.NotKnown != -1 || got.Members.Ready != 9 {
				t.Fatalf("members = %+v", got.Members)
			}
			if got.Yours == nil || got.Yours.CanAdd || got.Yours.Reason != "already_named" {
				t.Fatalf("yours = %+v", got.Yours)
			}
			if len(got.Domains) != 1 || got.Domains[0].PeopleOnlyHere != 3 || got.OwnerNotified != nil {
				t.Fatalf("domains = %+v notified = %v", got.Domains, got.OwnerNotified)
			}
			if _, err := r.Tenants.SignIn.AddDirectory(ctx, "t1", SignInDirectoryRequest{Provider: "microsoft", DirectoryID: "7f3c"}); err != nil {
				t.Fatal(err)
			}
			if posted["provider"] != "microsoft" || posted["directory_id"] != "7f3c" {
				t.Fatalf("body = %v", posted)
			}
			if _, err := r.Tenants.SignIn.RemoveDirectory(ctx, "t1", "d1"); err != nil {
				t.Fatal(err)
			}
			want := []string{"GET /tenants/t1/sign-in/directories", "POST /tenants/t1/sign-in/directories", "DELETE /tenants/t1/sign-in/directories/d1"}
			if len(seen) != 3 || seen[0] != want[0] || seen[1] != want[1] || seen[2] != want[2] {
				t.Fatalf("seen = %v", seen)
			}
		})
	}
}

// SPEC18_calls: the platform's side gets no counts, no names and no `yours`: absent, not zero.
func TestSPEC18_calls_platform_side(t *testing.T) {
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/directories/d1": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(`{"items":[],"accepted_domains":[],"last_removed":{"at":"2027-01-05T09:00:00Z","side":"platform"},"owner_notified":false}`))
		},
	})
	got, err := r.Tenants.SignIn.RemoveDirectory(ctxpkg.Background(), "t1", "d1")
	if err != nil {
		t.Fatal(err)
	}
	if got.Members != nil || got.Yours != nil || got.Domains != nil {
		t.Fatalf("got = %+v", got)
	}
	if got.OwnerNotified == nil || *got.OwnerNotified || got.LastRemoved == nil || got.LastRemoved.Side != "platform" {
		t.Fatalf("got = %+v", got)
	}
}

func TestSPEC18_calls_exceptions_and_members(t *testing.T) {
	var posted map[string]any
	var queries []string
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/exceptions": func(w http.ResponseWriter, req *http.Request) {
			if req.Method == "POST" {
				posted = decodeBody(t, req)
				_, _ = w.Write([]byte(`{"user_id":"u2","name":"Priya","other_ways":[]}`))
				return
			}
			_, _ = w.Write([]byte(`{"items":[{"user_id":"u1","other_ways":["password"]},{"user_id":"u3","other_ways":null}],"next_cursor":null}`))
		},
		"/tenants/t1/sign-in/exceptions/u2": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(`{"status":"removed"}`))
		},
		"/tenants/t1/sign-in/directory-members": func(w http.ResponseWriter, req *http.Request) {
			queries = append(queries, req.URL.RawQuery)
			switch {
			case req.URL.Query().Get("show") == "to_clear":
				_, _ = w.Write([]byte(`{"items":[{"user_id":"u1","name":"Dana","contact_id":"c1","address":"dana@globex.example","method":"google","account":"not_known"}],"next_cursor":null}`))
			case req.URL.Query().Get("show") == "other_ways":
				_, _ = w.Write([]byte(`{"items":[{"user_id":"u4","name":"Sam","why":"unchecked_domain","domain":"de.globex.example"}],"next_cursor":null}`))
			case req.URL.Query().Get("user_id") == "u1":
				_, _ = w.Write([]byte(`{"items":[{"user_id":"u1","name":"Dana","standing":"other_account","covered":true}],"next_cursor":null}`))
			default:
				_, _ = w.Write([]byte(`{"items":[],"next_cursor":null}`))
			}
		},
	})
	ctx := ctxpkg.Background()
	s := r.Tenants.SignIn
	page, err := s.Exceptions(ctx, "t1").Page(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	// null = could not be read; a list, empty or not, was read.
	if len(page.Items) != 2 || len(page.Items[0].OtherWays) != 1 || page.Items[1].OtherWays != nil {
		t.Fatalf("exceptions = %+v", page.Items)
	}
	added, err := s.AddException(ctx, "t1", "u2")
	if err != nil {
		t.Fatal(err)
	}
	if posted["user_id"] != "u2" || added.UserID != "u2" || added.OtherWays == nil || len(added.OtherWays) != 0 {
		t.Fatalf("posted = %v added = %+v", posted, added)
	}
	removed, err := s.RemoveException(ctx, "t1", "u2")
	if err != nil || removed.Status != "removed" {
		t.Fatalf("removed = %+v %v", removed, err)
	}
	clear, err := s.MembersToClear(ctx, "t1").Page(ctx, nil)
	if err != nil || len(clear.Items) != 1 || clear.Items[0].ContactID != "c1" || clear.Items[0].Account != "not_known" {
		t.Fatalf("to_clear = %+v %v", clear, err)
	}
	other, err := s.MembersWithOtherWays(ctx, "t1").Page(ctx, nil)
	if err != nil || len(other.Items) != 1 || other.Items[0].Why != "unchecked_domain" || other.Items[0].Domain != "de.globex.example" {
		t.Fatalf("other_ways = %+v %v", other, err)
	}
	one, err := s.Member(ctx, "t1", "u1")
	if err != nil || one == nil || !one.Covered || one.Standing != "other_account" {
		t.Fatalf("member = %+v %v", one, err)
	}
	if none, err := s.Member(ctx, "t1", "u9"); err != nil || none != nil {
		t.Fatalf("no item = %+v %v", none, err)
	}
	if len(queries) != 4 {
		t.Fatalf("queries = %v", queries)
	}
}

// SPEC18_refusal: typed, with its three fields; also after a replayed refresh outcome.
func TestSPEC18_refusal(t *testing.T) {
	raw := []byte(`{"error":{"code":"directory_sign_in_required","message":"this organization accepts only accounts of its own directory","tenant_id":"t1","provider":"microsoft","domain":"globex.example"}}`)
	re := mapErrorResponse(http.StatusForbidden, raw, "POST", "/auth/token")
	stored, _ := json.Marshal(storedErr{Code: string(re.Code), Message: re.Message, Status: re.HTTPStatus, Details: re.Details})
	var back storedErr
	_ = json.Unmarshal(stored, &back)
	for name, err := range map[string]error{"decoded": re, "replayed": back.realmError()} {
		if !errors.Is(err, ErrDirectorySignInRequired) {
			t.Fatalf("%s: not typed: %v", name, err)
		}
		got, ok := AsDirectorySignInRequired(err)
		if !ok || got.TenantID != "t1" || got.Provider != "microsoft" || got.Domain != "globex.example" {
			t.Fatalf("%s: %+v %v", name, got, ok)
		}
	}
	if _, ok := AsDirectorySignInRequired(errors.New("x")); ok {
		t.Fatal("any error matched")
	}
	for _, code := range []ErrorCode{ErrCodeDirectorySignInRequired, ErrCodeDirectoryNotAvailable, ErrCodeDirectoryChanged, ErrCodeDirectoryAlreadyNamed, ErrCodeAdminOrganization, ErrCodeDirectoryNotFound, ErrCodeDirectoryAddressRestricted} {
		if !isKnownCode(string(code)) {
			t.Errorf("%s not registered", code)
		}
	}
}

// SPEC18_marks: decoded from the sign-in answer and handed on to the browser.
func TestSPEC18_marks(t *testing.T) {
	const wire = `{"refresh_token":"r","expires_in":900,"user":{"id":"u1"},"tenants":[{"tenant_id":"t1","display_name":"Globex","role":"member","directory_sign_in_required":true,"directory":{"provider":"microsoft","domain":"globex.example"}},{"tenant_id":"t2","role":"member"}],"not_opened":[{"tenant_id":"t3","display_name":"Initech","code":"contact_admin_required"}]}`
	var s Session
	if err := json.Unmarshal([]byte(wire), &s); err != nil {
		t.Fatal(err)
	}
	if !s.Tenants[0].DirectorySignInRequired || s.Tenants[0].Directory == nil || s.Tenants[0].Directory.Domain != "globex.example" {
		t.Fatalf("mark = %+v", s.Tenants[0])
	}
	if s.Tenants[1].DirectorySignInRequired || s.Tenants[1].Directory != nil {
		t.Fatalf("unmarked = %+v", s.Tenants[1])
	}
	if len(s.NotOpened) != 1 || s.NotOpened[0].TenantID != "t3" || s.NotOpened[0].Code != "contact_admin_required" {
		t.Fatalf("not_opened = %+v", s.NotOpened)
	}
	resp := map[string]any{}
	passkeyResponseFields(resp, &s)
	notOpenedResponseField(resp, &s)
	if got, ok := resp["not_opened"].([]NotOpenedTenant); !ok || len(got) != 1 {
		t.Fatalf("relay = %v", resp)
	}
	empty := map[string]any{}
	notOpenedResponseField(empty, &Session{})
	if _, ok := empty["not_opened"]; ok {
		t.Fatal("not_opened sent when nothing was refused")
	}
}

func TestSPEC18_refusalTypedErrorNeverPrintsOrSerialisesAToken(t *testing.T) {
	lme := &LoginMintError{Session: &Session{AccessToken: "ACCESS-SECRET", RefreshToken: "REFRESH-SECRET"}, TenantID: "t1", Err: ErrDirectorySignInRequired}
	b, err := json.Marshal(lme)
	if err != nil {
		t.Fatal(err)
	}
	for _, printed := range []string{string(b), lme.Error(), fmt.Sprint(lme), fmt.Sprintf("%+v", lme), fmt.Sprintf("%#v", lme), fmt.Sprintf("%+v", errors.Unwrap(lme))} {
		if strings.Contains(printed, "SECRET") {
			t.Errorf("a token was printed: %s", printed)
		}
	}
}
