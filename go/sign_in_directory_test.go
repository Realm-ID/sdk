package realmid

import (
	ctxpkg "context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const signInState = `{"available":["company","google","microsoft"],"domains":[{"domain":"globex.example","checked":true,"accounts":"microsoft","directory_id":"7f3c","since":"2027-01-03T10:00:00Z","people":15,"ready":-1,"with_password":3,"to_clear":1,"people_only_here":15},{"domain":"de.globex.example","checked":true,"ended":{"at":"2027-01-05T09:00:00Z","side":"platform","from":"google"}},{"domain":"fr.globex.example","checked":false}],"members":{"ready":9,"other_account":3,"not_known":-1,"outside_address":22,"no_address":1,"exceptions":1}}`

func signInRealm(t *testing.T, h map[string]http.HandlerFunc) *Realm {
	t.Helper()
	srv := authTestServer(t, h)
	t.Cleanup(srv.Close)
	return newPWRealm(t, srv.URL)
}

// record notes "METHOD path?query body" of every request and answers *status with *answer.
func record(seen *[]string, status *int, answer *string) http.HandlerFunc {
	return func(w http.ResponseWriter, req *http.Request) {
		b, _ := io.ReadAll(req.Body)
		line := req.Method + " " + req.URL.EscapedPath()
		if req.URL.RawQuery != "" {
			line += "?" + req.URL.RawQuery
		}
		if len(b) > 0 {
			line += " " + strings.TrimSpace(string(b))
		}
		*seen = append(*seen, line)
		w.WriteHeader(*status)
		_, _ = w.Write([]byte(*answer))
	}
}

// SPEC18_calls: the four calls, their paths and bodies, -1 kept, absent numbers absent.
func TestSPEC18_calls_domains(t *testing.T) {
	var seen []string
	status, answer := 200, signInState
	h := record(&seen, &status, &answer)
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/domains":                h,
		"/tenants/t1/sign-in/domains/globex.example": h,
	})
	ctx := ctxpkg.Background()
	s := r.Tenants.SignIn
	got, err := s.Domains(ctx, "t1")
	if err != nil {
		t.Fatal(err)
	}
	d := got.Domains
	if len(got.Available) != 3 || len(d) != 3 || d[0].Accounts != "microsoft" || d[0].DirectoryID != "7f3c" ||
		d[0].Ready == nil || *d[0].Ready != -1 || *d[0].People != 15 || d[0].Ended != nil {
		t.Fatalf("state = %+v", got)
	}
	if !d[0].Checked || d[0].Domain != "globex.example" || d[0].Since != "2027-01-03T10:00:00Z" || *d[0].WithPassword != 3 ||
		*d[0].ToClear != 1 || *d[0].PeopleOnlyHere != 15 {
		t.Fatalf("domain = %+v", d[0])
	}
	if *got.Members != (SignInMemberCounts{Ready: 9, OtherAccount: 3, NotKnown: -1, OutsideAddress: 22, NoAddress: 1, Exceptions: 1}) {
		t.Fatalf("members = %+v", *got.Members)
	}
	if d[1].Accounts != "" || d[1].People != nil || d[1].Ended == nil || *d[1].Ended != (SignInEnded{At: "2027-01-05T09:00:00Z", Side: "platform", From: "google"}) {
		t.Fatalf("ended = %+v", d[1])
	}
	if d[2].Checked || got.Members == nil || got.Members.NotKnown != -1 || got.OwnerNotified != nil {
		t.Fatalf("state = %+v", got)
	}
	if _, err := s.SetDomain(ctx, "t1", "globex.example", SignInChoice{Accounts: "google"}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SetDomain(ctx, "t1", "globex.example", SignInChoice{Accounts: "microsoft", DirectoryID: "7f3c"}); err != nil {
		t.Fatal(err)
	}
	answer = `{"available":[],"domains":[],"owner_notified":false}`
	removed, err := s.RemoveChoice(ctx, "t1", "globex.example")
	if err != nil || removed.Members != nil || removed.OwnerNotified == nil || *removed.OwnerNotified {
		t.Fatalf("removed = %+v %v", removed, err)
	}
	want := []string{
		"GET /tenants/t1/sign-in/domains",
		`PUT /tenants/t1/sign-in/domains/globex.example {"accounts":"google"}`,
		`PUT /tenants/t1/sign-in/domains/globex.example {"accounts":"microsoft","directory_id":"7f3c"}`,
		"DELETE /tenants/t1/sign-in/domains/globex.example",
	}
	if fmt.Sprint(seen) != fmt.Sprint(want) {
		t.Fatalf("seen = %v", seen)
	}
	status, answer = 409, `{"error":{"code":"directory_not_available","message":"m","reason":"directory_moved"}}`
	_, err = s.SetDomain(ctx, "t1", "globex.example", SignInChoice{Accounts: "microsoft", DirectoryID: "old"})
	var re *RealmError
	if !errors.As(err, &re) || re.Code != ErrCodeDirectoryNotAvailable || re.Details["reason"] != "directory_moved" {
		t.Fatalf("refusal = %v", err)
	}
}

// SPEC18_calls: an answer that is wrapped, or lacks a list that is always there, is an error and
// never "nothing is chosen".
func TestSPEC18_calls_answers_are_bare(t *testing.T) {
	for _, wire := range []string{`{"data":` + signInState + `}`, `{"domains":[]}`, `{"available":[]}`} {
		var seen []string
		status, answer := 200, wire
		h := record(&seen, &status, &answer)
		r := signInRealm(t, map[string]http.HandlerFunc{
			"/tenants/t1/sign-in/domains":                        h,
			"/tenants/t1/sign-in/domains/globex.example/preview": h,
		})
		got, err := r.Tenants.SignIn.Domains(ctxpkg.Background(), "t1")
		var re *RealmError
		if !errors.As(err, &re) || re.Code != ErrCodeServerError || got != nil {
			t.Fatalf("%s: got = %+v err = %v", wire, got, err)
		}
		p, err := r.Tenants.SignIn.Preview(ctxpkg.Background(), "t1", "globex.example", "google")
		if !errors.As(err, &re) || re.Code != ErrCodeServerError || p != nil {
			t.Fatalf("%s: preview = %+v err = %v", wire, p, err)
		}
	}
}

// SPEC18_calls: the preview, with a choice and with none.
func TestSPEC18_calls_preview(t *testing.T) {
	var seen []string
	status := 200
	answer := `{"domain":"globex.example","accounts":"microsoft","directory_id":"91ab","people":15,"ready":3,"with_password":12,"to_clear":-1,"shut_out_elsewhere":-1,"locks_you_out":true,"reason":"locks_you_out"}`
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/domains/globex.example/preview": record(&seen, &status, &answer),
	})
	ctx := ctxpkg.Background()
	p, err := r.Tenants.SignIn.Preview(ctx, "t1", "globex.example", "microsoft")
	if err != nil {
		t.Fatal(err)
	}
	if p.Accounts != "microsoft" || p.DirectoryID != "91ab" || p.People != 15 || *p.Ready != 3 || *p.WithPassword != 12 ||
		*p.ToClear != -1 || p.ShutOutElsewhere != -1 || !p.LocksYouOut || p.Reason != "locks_you_out" {
		t.Fatalf("preview = %+v", p)
	}
	answer = `{"domain":"globex.example","people":15,"shut_out_elsewhere":15}`
	p, err = r.Tenants.SignIn.Preview(ctx, "t1", "globex.example", "none")
	if err != nil || p.Ready != nil || p.WithPassword != nil || p.ToClear != nil || p.LocksYouOut || p.ShutOutElsewhere != 15 {
		t.Fatalf("none = %+v %v", p, err)
	}
	want := []string{
		"GET /tenants/t1/sign-in/domains/globex.example/preview?accounts=microsoft",
		"GET /tenants/t1/sign-in/domains/globex.example/preview?accounts=none",
	}
	if fmt.Sprint(seen) != fmt.Sprint(want) {
		t.Fatalf("seen = %v", seen)
	}
}

// SPEC18_calls: a count that did not come is "could not count" (-1), never 0.
func TestSPEC18_calls_missing_count_is_unknown(t *testing.T) {
	var seen []string
	status, answer := 200, `{"available":[],"domains":[],"members":{"ready":2,"exceptions":null}}`
	h := record(&seen, &status, &answer)
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/domains":                        h,
		"/tenants/t1/sign-in/domains/globex.example/preview": h,
	})
	got, err := r.Tenants.SignIn.Domains(ctxpkg.Background(), "t1")
	if err != nil {
		t.Fatal(err)
	}
	if *got.Members != (SignInMemberCounts{Ready: 2, OtherAccount: -1, NotKnown: -1, OutsideAddress: -1, NoAddress: -1, Exceptions: -1}) {
		t.Fatalf("members = %+v", *got.Members)
	}
	answer = `{"domain":"globex.example"}`
	p, err := r.Tenants.SignIn.Preview(ctxpkg.Background(), "t1", "globex.example", "none")
	if err != nil || p.People != -1 || p.ShutOutElsewhere != -1 {
		t.Fatalf("preview = %+v %v", p, err)
	}
}

// SPEC18_calls: the platform clears the owner's old link.
func TestSPEC18_calls_owner_link_clear(t *testing.T) {
	var seen []string
	status, answer := 200, `{"status":"cleared","providers":["microsoft"],"owner_notified":false}`
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/owner-link/clear": record(&seen, &status, &answer),
	})
	ctx := ctxpkg.Background()
	got, err := r.Tenants.SignIn.ClearOwnerLink(ctx, "t1")
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != "cleared" || fmt.Sprint(got.Providers) != "[microsoft]" || got.OwnerNotified == nil || *got.OwnerNotified {
		t.Fatalf("cleared = %+v", got)
	}
	answer = `{"status":"nothing_to_clear"}`
	got, err = r.Tenants.SignIn.ClearOwnerLink(ctx, "t1")
	if err != nil || got.Status != "nothing_to_clear" || got.Providers != nil || got.OwnerNotified != nil {
		t.Fatalf("nothing = %+v %v", got, err)
	}
	status, answer = 409, `{"error":{"code":"owner_link_not_clearable","message":"m","reason":"rule_is_on"}}`
	_, err = r.Tenants.SignIn.ClearOwnerLink(ctx, "t1")
	var re *RealmError
	if !errors.As(err, &re) || re.Code != ErrCodeOwnerLinkNotClearable || re.Details["reason"] != "rule_is_on" {
		t.Fatalf("refusal = %v", err)
	}
	if len(seen) != 3 || seen[0] != "POST /tenants/t1/sign-in/owner-link/clear" {
		t.Fatalf("seen = %v", seen)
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
			_, _ = w.Write([]byte(`{"items":[{"user_id":"u1","name":"Dana","added_at":"2027-01-02T09:00:00Z","added_by":{"id":"u2","name":"Priya"},"other_ways":["password"]},{"user_id":"u3","other_ways":null}],"next_cursor":null}`))
		},
		"/tenants/t1/sign-in/exceptions/u2": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(`{"status":"removed"}`))
		},
		"/tenants/t1/sign-in/directory-members": func(w http.ResponseWriter, req *http.Request) {
			q := req.URL.Query()
			q.Del("limit")
			queries = append(queries, q.Encode())
			item := ""
			switch {
			case q.Get("show") == "to_clear":
				item = `{"user_id":"u1","name":"Dana","contact_id":"c1","address":"dana@globex.example","method":"google","account":"not_known"}`
			case q.Get("show") == "other_ways":
				item = `{"user_id":"u4","name":"Dana","why":"no_choice","domain":"de.globex.example"}`
			case q.Get("show") == "shut_out":
				item = `{"user_id":"u5","name":"Dana","address":"dana@de.globex.example"}`
			case q.Get("user_id") == "u1":
				item = `{"user_id":"u1","name":"Dana","standing":"other_account","covered":true}`
			}
			_, _ = w.Write([]byte(`{"items":[` + item + `],"next_cursor":null}`))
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
	first := page.Items[0]
	if first.UserID != "u1" || first.Name != "Dana" || first.AddedAt != "2027-01-02T09:00:00Z" || first.AddedBy == nil ||
		*first.AddedBy != (SignInActor{ID: "u2", Name: "Priya"}) || first.OtherWays[0] != "password" {
		t.Fatalf("exception = %+v", first)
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
	clear, err := s.MembersToClear(ctx, "t1", "").Page(ctx, nil)
	if err != nil || len(clear.Items) != 1 || clear.Items[0].ContactID != "c1" || clear.Items[0] != (SignInMemberToClear{UserID: "u1", Name: "Dana", ContactID: "c1", Address: "dana@globex.example", Method: "google", Account: "not_known"}) {
		t.Fatalf("to_clear = %+v %v", clear, err)
	}
	if _, err := s.MembersToClear(ctx, "t1", "de.globex.example").Page(ctx, nil); err != nil {
		t.Fatal(err)
	}
	other, err := s.MembersWithOtherWays(ctx, "t1", "").Page(ctx, nil)
	if err != nil || len(other.Items) != 1 || other.Items[0].Why != "no_choice" || other.Items[0].Domain != "de.globex.example" {
		t.Fatalf("other_ways = %+v %v", other, err)
	}
	if _, err := s.MembersWithOtherWays(ctx, "t1", "de.globex.example").Page(ctx, nil); err != nil {
		t.Fatal(err)
	}
	shut, err := s.MembersShutOut(ctx, "t1", "globex.example", "none").Page(ctx, nil)
	if err != nil || len(shut.Items) != 1 || shut.Items[0].Address != "dana@de.globex.example" {
		t.Fatalf("shut_out = %+v %v", shut, err)
	}
	one, err := s.Member(ctx, "t1", "u1")
	if err != nil || one == nil || !one.Covered || one.Standing != "other_account" {
		t.Fatalf("member = %+v %v", one, err)
	}
	if none, err := s.Member(ctx, "t1", "u9"); err != nil || none != nil {
		t.Fatalf("no item = %+v %v", none, err)
	}
	want := []string{"show=to_clear", "domain=de.globex.example&show=to_clear", "show=other_ways", "domain=de.globex.example&show=other_ways",
		"accounts=none&domain=globex.example&show=shut_out", "user_id=u1", "user_id=u9"}
	if fmt.Sprint(queries) != fmt.Sprint(want) {
		t.Fatalf("queries = %v", queries)
	}
}

// SPEC18_calls: an invitation of a role that waits (SPEC §18.5).
func TestSPEC18_calls_invitation_joins_by_domain(t *testing.T) {
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/invitations": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(`{"id":"u1","identifier":"dana@globex.example","status":"pending","expires_at":0,"joins_by_domain":true,"domain":"globex.example"}`))
		},
	})
	got, err := r.Tenants.Invitations.Create(ctxpkg.Background(), "t1", InvitationCreate{Identifier: "dana@globex.example"})
	if err != nil || !got.JoinsByDomain || got.Domain != "globex.example" || got.ExpiresAt != 0 {
		t.Fatalf("invitation = %+v %v", got, err)
	}
}

// SPEC18_refusal: a status write on a role that waits, and a transfer beside another change (SPEC §18.5).
func TestSPEC18_refusal_waiting_role_and_owner_changed(t *testing.T) {
	conflict := func(code string) http.HandlerFunc {
		return func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(409)
			_, _ = w.Write([]byte(`{"error":{"code":"` + code + `","message":"m"}}`))
		}
	}
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/users/u1/status": conflict("not_signed_in_yet"),
		"/tenants/t1/owner":           conflict("owner_changed"),
	})
	ctx := ctxpkg.Background()
	_, statusErr := r.Tenants.Users.UpdateStatus(ctx, "t1", "u1", UserStatusSuspended)
	_, transferErr := r.Tenants.TransferOwner(ctx, "t1", "u2", nil)
	for want, err := range map[ErrorCode]error{ErrCodeNotSignedInYet: statusErr, ErrCodeOwnerChanged: transferErr} {
		var re *RealmError
		if !errors.As(err, &re) || re.Code != want {
			t.Errorf("%s: got %v", want, err)
		}
	}
}

// SPEC18_refusal: the codes of §18.3 are registered, the ones of the dropped calls are not.
func TestSPEC18_refusal_codes(t *testing.T) {
	for _, code := range []string{"directory_sign_in_required", "directory_not_available", "directory_lookup_failed",
		"invalid_accounts", "sign_in_choice_set", "admin_organization", "invalid_show", "request_changed",
		"directory_address_restricted", "owner_link_not_clearable", "joins_by_domain", "not_signed_in_yet", "owner_changed"} {
		if !isKnownCode(code) {
			t.Errorf("%s not registered", code)
		}
	}
	for _, code := range []string{"directory_changed", "directory_already_named", "directory_not_found", "domain_not_includable", "domain_required"} {
		if isKnownCode(code) {
			t.Errorf("%s is still registered", code)
		}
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
			_, _ = w.Write([]byte(`{"error":{"code":"directory_sign_in_required","message":"m","tenant_id":"t1","domain":"globex.example"}}`))
		},
	})
	_, err := r.Auth.Login(ctxpkg.Background(), LoginRequest{Method: "google", ProviderToken: "x"})
	got, ok := AsDirectorySignInRequired(err)
	var lme *LoginMintError
	if !errors.Is(err, ErrDirectorySignInRequired) || !ok || got.TenantID != "t1" || got.Provider != "" || !errors.As(err, &lme) || lme.Session.RefreshToken != "r" {
		t.Fatalf("err = %v got = %+v", err, got)
	}
}

// SPEC18_refusal: typed, with its fields; also after a replayed refresh outcome, with and
// without a provider.
func TestSPEC18_refusal(t *testing.T) {
	for _, provider := range []string{"microsoft", ""} {
		field := ""
		if provider != "" {
			field = `"provider":"` + provider + `",`
		}
		raw := []byte(`{"error":{"code":"directory_sign_in_required","message":"m","tenant_id":"t1",` + field + `"domain":"globex.example"}}`)
		re := mapErrorResponse(http.StatusForbidden, raw, "POST", "/auth/token")
		stored, _ := json.Marshal(storedErr{Code: string(re.Code), Message: re.Message, Status: re.HTTPStatus, Details: re.Details})
		var back storedErr
		_ = json.Unmarshal(stored, &back)
		for name, err := range map[string]error{"decoded": re, "replayed": back.realmError()} {
			if !errors.Is(err, ErrDirectorySignInRequired) {
				t.Fatalf("%s: not typed: %v", name, err)
			}
			got, ok := AsDirectorySignInRequired(err)
			if !ok || got.TenantID != "t1" || got.Provider != provider || got.Domain != "globex.example" {
				t.Fatalf("%s: %+v %v", name, got, ok)
			}
		}
	}
	if _, ok := AsDirectorySignInRequired(errors.New("x")); ok {
		t.Fatal("any error matched")
	}
}

// SPEC18_marks: decoded from the sign-in answer and handed on to the browser; an absent provider
// stays absent.
func TestSPEC18_marks(t *testing.T) {
	const wire = `{"refresh_token":"r","expires_in":900,"user":{"id":"u1"},"tenants":[{"tenant_id":"t1","display_name":"Globex","role":"member","directory_sign_in_required":true,"directory":{"provider":"microsoft","domain":"globex.example"}},{"tenant_id":"t2","role":"member"},{"tenant_id":"t4","role":"member","directory_sign_in_required":true,"directory":{"domain":"globex.example"}}],"not_opened":[{"tenant_id":"t3","display_name":"Initech","code":"directory_sign_in_required","domain":"initech.example"}]}`
	var s Session
	if err := json.Unmarshal([]byte(wire), &s); err != nil {
		t.Fatal(err)
	}
	if !s.Tenants[0].DirectorySignInRequired || s.Tenants[0].Directory == nil || s.Tenants[0].Directory.Provider != "microsoft" {
		t.Fatalf("mark = %+v", s.Tenants[0])
	}
	if s.Tenants[1].DirectorySignInRequired || s.Tenants[1].Directory != nil {
		t.Fatalf("unmarked = %+v", s.Tenants[1])
	}
	if s.Tenants[2].Directory == nil || s.Tenants[2].Directory.Provider != "" {
		t.Fatalf("any company account = %+v", s.Tenants[2])
	}
	b, err := json.Marshal(s.Tenants[2].Directory)
	if err != nil || string(b) != `{"domain":"globex.example"}` {
		t.Fatalf("relayed mark = %s %v", b, err)
	}
	if len(s.NotOpened) != 1 || s.NotOpened[0].TenantID != "t3" || s.NotOpened[0].Provider != "" || s.NotOpened[0].Domain != "initech.example" {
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

// SPEC18_marks: the middleware's login answer relays not_opened and the marks.
func TestSPEC18_marks_middleware_relays(t *testing.T) {
	srv := mwTestServer(t, nil, testAud, map[string]http.HandlerFunc{
		"/auth/login": func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"refresh_token":"r","expires_in":900,"user":{"id":"u1"},"tenants":[{"tenant_id":"t1","role":"member","directory_sign_in_required":true,"directory":{"domain":"globex.example"}},{"tenant_id":"t2","role":"member"}],"not_opened":[{"tenant_id":"t3","code":"contact_admin_required"}]}`))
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
	if d, _ := body.Tenants[0]["directory"].(map[string]any); len(d) != 1 || d["domain"] != "globex.example" {
		t.Fatalf("an absent provider did not stay absent: %s", rec.Body.String())
	}
	if _, sent := body.Tenants[1]["directory_sign_in_required"]; sent {
		t.Fatalf("an unmarked organization carries the mark: %s", rec.Body.String())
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

// SPEC18_calls: the preview's number of other ways in, and the names after a choice not made yet.
func TestSPEC18_calls_names_after_a_choice(t *testing.T) {
	var seen []string
	answer := `{"domain":"globex.example","accounts":"google","people":15,"shut_out_elsewhere":0,"other_ways":9}`
	r := signInRealm(t, map[string]http.HandlerFunc{
		"/tenants/t1/sign-in/domains/globex.example/preview": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(answer))
		},
		"/tenants/t1/sign-in/directory-members": func(w http.ResponseWriter, req *http.Request) {
			q := req.URL.Query()
			q.Del("limit")
			seen = append(seen, q.Encode())
			item := ""
			if q.Get("show") == "not_ready" {
				item = `{"user_id":"u1","name":"Hans","address":"hans@globex.example","with_password":true,"exception":true}`
			}
			_, _ = w.Write([]byte(`{"items":[` + item + `],"next_cursor":null}`))
		},
	})
	ctx := ctxpkg.Background()
	s := r.Tenants.SignIn
	p, err := s.Preview(ctx, "t1", "globex.example", "google")
	if err != nil || p.OtherWays == nil || *p.OtherWays != 9 {
		t.Fatalf("preview = %+v %v", p, err)
	}
	answer = `{"domain":"globex.example","people":15,"shut_out_elsewhere":0}`
	if p, err = s.Preview(ctx, "t1", "globex.example", "none"); err != nil || p.OtherWays != nil {
		t.Fatalf("none = %+v %v", p, err)
	}
	page, err := s.MembersNotReady(ctx, "t1", "globex.example").Page(ctx, nil)
	if err != nil || len(page.Items) != 1 ||
		page.Items[0] != (SignInMemberNotReady{UserID: "u1", Name: "Hans", Address: "hans@globex.example", WithPassword: true, Exception: true}) {
		t.Fatalf("not_ready = %+v %v", page, err)
	}
	for _, pager := range []func() error{
		func() error {
			_, e := s.MembersNotReady(ctx, "t1", "globex.example", "google").Page(ctx, nil)
			return e
		},
		func() error { _, e := s.MembersToClear(ctx, "t1", "globex.example", "google").Page(ctx, nil); return e },
		func() error {
			_, e := s.MembersWithOtherWays(ctx, "t1", "globex.example", "google").Page(ctx, nil)
			return e
		},
	} {
		if err := pager(); err != nil {
			t.Fatal(err)
		}
	}
	want := []string{"domain=globex.example&show=not_ready", "accounts=google&domain=globex.example&show=not_ready",
		"accounts=google&domain=globex.example&show=to_clear", "accounts=google&domain=globex.example&show=other_ways"}
	if fmt.Sprint(seen) != fmt.Sprint(want) {
		t.Fatalf("seen = %v", seen)
	}
}
