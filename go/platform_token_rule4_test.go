package realmid

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// platform_token_rule4_test.go — SPEC §4.0 step 4 as amended 2026-12-21: rule 4a (only
// `invalid_bearer` or a code-less 401 re-mints and retries; never another 401, never by message text)
// and rule 4b (the closed list of one-use-secret routes is sent exactly once). Every test counts
// requests at the fake server: a test that only inspects the returned error proves nothing about a resend.

type rule4Fixture struct {
	srv   *httptest.Server
	r     *Realm
	mints atomic.Int32
	mu    sync.Mutex
	now   time.Time
	hits  map[string]int // "METHOD /path" -> count, for everything but the mint
	// refuse says what a platform-bearer call gets for this bearer (nil body + false = 200).
	refuse func(bearer string) (map[string]any, bool)
}

func (f *rule4Fixture) hitCount(key string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.hits[key]
}

func (f *rule4Fixture) advance(d time.Duration) {
	f.mu.Lock()
	f.now = f.now.Add(d)
	f.mu.Unlock()
}

func newRule4Fixture(t *testing.T) *rule4Fixture {
	t.Helper()
	f := &rule4Fixture{now: time.Unix(1_800_000_000, 0), hits: map[string]int{}}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		bearer := strings.TrimPrefix(req.Header.Get("Authorization"), "Bearer ")
		if req.Method == http.MethodPost && req.URL.Path == "/auth/token" && bearer == "" {
			n := f.mints.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"status": "ok", "subject_type": "platform",
				"access_token": "tok-" + string(rune('0'+n)), "expires_in": 300,
			})
			return
		}
		_, _ = io.Copy(io.Discard, req.Body)
		f.mu.Lock()
		f.hits[req.Method+" "+req.URL.Path]++
		f.mu.Unlock()
		if body, refused := f.refuse(bearer); refused {
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(body)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"bearer": bearer})
	}))
	t.Cleanup(f.srv.Close)
	r, err := NewRealm(Config{
		SessionStore: NewMemorySessionStore(), RealmID: testRealmID, APIKey: "rk", BaseURL: f.srv.URL,
		Clock: func() time.Time { f.mu.Lock(); defer f.mu.Unlock(); return f.now },
	})
	if err != nil {
		t.Fatalf("NewRealm: %v", err)
	}
	f.r = r
	return f
}

// armed mints tok-1 and moves past the 5 s floor, so a refusal may re-mint.
func (f *rule4Fixture) armed(t *testing.T) context.Context {
	t.Helper()
	ctx := context.Background()
	if _, err := f.r.platformToken.get(ctx); err != nil {
		t.Fatal(err)
	}
	f.advance(10 * time.Second)
	return ctx
}

// typed sends one call through the typed client; passthrough sends it through Realm.Do.
func (f *rule4Fixture) typed(ctx context.Context, method, path string) error {
	tok, err := f.r.platformToken.get(ctx)
	if err != nil {
		return err
	}
	var body any
	if method != http.MethodGet && method != http.MethodDelete {
		body = map[string]any{"a": 1}
	}
	return f.r.http.do(ctx, requestOptions{Method: method, Path: path, Bearer: tok, Body: body}, nil)
}

func (f *rule4Fixture) passthrough(ctx context.Context, method, path string) (int, error) {
	var body io.Reader
	if method != http.MethodGet && method != http.MethodDelete {
		body = strings.NewReader(`{"a":1}`)
	}
	resp, err := f.r.Do(ctx, method, path, body, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = resp.Body.Close() }()
	_, _ = io.Copy(io.Discard, resp.Body)
	return resp.StatusCode, nil
}

func codeBody(code, msg string) map[string]any {
	return map[string]any{"error": map[string]any{"code": code, "message": msg}}
}

func codelessBody() map[string]any {
	return map[string]any{"error": map[string]any{"message": "your session has expired, please log in again"}}
}

// the 18 rows of SPEC §4.0 rule 4b, {…} filled with one concrete segment.
var rule4bRoutes = []struct{ method, path string }{
	{"POST", "/auth/login"},
	{"POST", "/auth/token"},
	{"POST", "/auth/token/partial"},
	{"POST", "/auth/refresh"},
	{"POST", "/auth/mfa/verify"},
	{"POST", "/auth/mfa/recovery"},
	{"POST", "/auth/otp/verify"},
	{"POST", "/auth/password/reset"},
	{"POST", "/auth/invitations/accept"},
	{"POST", "/auth/passkeys/register/finish"},
	{"POST", "/auth/device-authorizations/approve"},
	{"PUT", "/me/password"},
	{"POST", "/me/contacts/c1/proof/confirm"},
	{"DELETE", "/auth/mfa"},
	{"POST", "/tenants/t1/users/u1/mfa/confirm"},
	{"POST", "/auth/device-authorizations/deny"},
	{"POST", "/platforms/p1/signing-keys/split/k1/handshake/complete"},
	{"POST", "/platforms/p1/signing-keys/split/downgrade"},
}

func TestRule4b_ListHasEighteenRoutes(t *testing.T) {
	if len(rule4bRoutes) != 18 {
		t.Fatalf("the SPEC 4b table has 18 rows, the test lists %d", len(rule4bRoutes))
	}
}

// 4b: each listed route is sent exactly once whatever the 401 says, invalid_bearer included.
func TestRule4b_ListedRouteIsSentOnceWhateverThe401Says(t *testing.T) {
	bodies := map[string]map[string]any{
		"invalid_bearer":     codeBody("invalid_bearer", "platform token refused"),
		"unauthorized":       codeBody("unauthorized", "invalid code"),
		"codeless":           codelessBody(),
		"bff_bearer_expired": codeBody("bff_bearer_expired", "platform_token expired"),
	}
	for _, rt := range rule4bRoutes {
		for name, body := range bodies {
			t.Run(rt.method+" "+rt.path+" "+name, func(t *testing.T) {
				f := newRule4Fixture(t)
				f.refuse = func(string) (map[string]any, bool) { return body, true }
				ctx := f.armed(t)
				if err := f.typed(ctx, rt.method, rt.path); err == nil {
					t.Fatal("want the 401 returned")
				}
				if h := f.hitCount(rt.method + " " + rt.path); h != 1 {
					t.Errorf("requests = %d, want exactly 1 (one-use secret, never resent)", h)
				}
				if m := f.mints.Load(); m != 1 {
					t.Errorf("mints = %d, want 1 (no re-mint for a 4b route)", m)
				}
			})
		}
	}
}

// 4b through the BFF passthrough, with a query string (ignored by the match).
func TestRule4b_PassthroughListedRouteIsSentOnce(t *testing.T) {
	for _, rt := range rule4bRoutes {
		for _, name := range []string{"invalid_bearer", "unauthorized", "codeless"} {
			t.Run(rt.method+" "+rt.path+" "+name, func(t *testing.T) {
				f := newRule4Fixture(t)
				body := codeBody("unauthorized", "invalid code")
				switch name {
				case "invalid_bearer":
					body = codeBody("invalid_bearer", "platform token refused")
				case "codeless":
					body = codelessBody()
				}
				f.refuse = func(string) (map[string]any, bool) { return body, true }
				ctx := f.armed(t)
				status, err := f.passthrough(ctx, rt.method, rt.path+"?x=1")
				if err != nil || status != http.StatusUnauthorized {
					t.Fatalf("status=%d err=%v, want the 401 handed back", status, err)
				}
				if h := f.hitCount(rt.method + " " + rt.path); h != 1 {
					t.Errorf("requests = %d, want exactly 1", h)
				}
				if m := f.mints.Load(); m != 1 {
					t.Errorf("mints = %d, want 1", m)
				}
			})
		}
	}
}

// 4a: a 401 about the caller's code is not a platform-token refusal, whatever the route's list status.
func TestRule4a_WrongMFACodeReachesTheServerOnce(t *testing.T) {
	for _, path := range []string{"/auth/mfa/verify", "/auth/mfa/recovery"} {
		f := newRule4Fixture(t)
		f.refuse = func(string) (map[string]any, bool) { return codeBody("unauthorized", "invalid code"), true }
		ctx := f.armed(t)
		err := f.typed(ctx, "POST", path)
		re, ok := err.(*RealmError)
		if !ok || re.HTTPStatus != http.StatusUnauthorized {
			t.Fatalf("%s: err = %v, want the 401", path, err)
		}
		if h := f.hitCount("POST " + path); h != 1 {
			t.Errorf("%s: requests = %d, want 1", path, h)
		}
	}
}

// 4a: "invalid bearer" under the code unauthorized is NOT a retry signal; the message is never read.
func TestRule4a_UnauthorizedIsNeverRetriedWhateverTheMessage(t *testing.T) {
	for _, msg := range []string{"invalid bearer", "platform_token expired", "anything"} {
		for _, path := range []string{"/probe", "/auth/sessions", "/platforms/p1/roles"} {
			t.Run(msg+" "+path, func(t *testing.T) {
				f := newRule4Fixture(t)
				f.refuse = func(string) (map[string]any, bool) { return codeBody("unauthorized", msg), true }
				ctx := f.armed(t)
				if err := f.typed(ctx, "GET", path); err == nil {
					t.Fatal("want the 401 returned")
				}
				if h := f.hitCount("GET " + path); h != 1 {
					t.Errorf("requests = %d, want 1 (401 unauthorized is never retried)", h)
				}
				if m := f.mints.Load(); m != 1 {
					t.Errorf("mints = %d, want 1 (and the cached token is not discarded)", m)
				}
			})
		}
	}
}

// 4a: invalid_bearer and a code-less 401 on a non-listed route re-mint and retry exactly once.
func TestRule4a_InvalidBearerAndCodelessRetryOnceOnUnlistedRoute(t *testing.T) {
	routes := []struct{ method, path string }{
		{"GET", "/platforms/p1/roles"},
		{"GET", "/auth/sessions"},
		{"POST", "/auth/logout"},
		{"POST", "/auth/mfa/challenge"},
		{"POST", "/auth/otp/issue"},
		{"POST", "/auth/mfa/enroll"}, // checked and NOT listed (4b)
	}
	for _, rt := range routes {
		for name, body := range map[string]map[string]any{
			"invalid_bearer": codeBody("invalid_bearer", "platform token refused"),
			"codeless":       codelessBody(),
		} {
			t.Run(rt.method+" "+rt.path+" "+name+" typed", func(t *testing.T) {
				f := newRule4Fixture(t)
				f.refuse = func(b string) (map[string]any, bool) { return body, b == "tok-1" }
				ctx := f.armed(t)
				if err := f.typed(ctx, rt.method, rt.path); err != nil {
					t.Fatalf("call: %v", err)
				}
				if h := f.hitCount(rt.method + " " + rt.path); h != 2 {
					t.Errorf("requests = %d, want 2 (one retry)", h)
				}
				if m := f.mints.Load(); m != 2 {
					t.Errorf("mints = %d, want 2", m)
				}
			})
			t.Run(rt.method+" "+rt.path+" "+name+" passthrough", func(t *testing.T) {
				f := newRule4Fixture(t)
				f.refuse = func(b string) (map[string]any, bool) { return body, b == "tok-1" }
				ctx := f.armed(t)
				status, err := f.passthrough(ctx, rt.method, rt.path)
				if err != nil || status != http.StatusOK {
					t.Fatalf("status=%d err=%v, want 200 after the retry", status, err)
				}
				if h := f.hitCount(rt.method + " " + rt.path); h != 2 {
					t.Errorf("requests = %d, want 2 (one retry)", h)
				}
				if m := f.mints.Load(); m != 2 {
					t.Errorf("mints = %d, want 2", m)
				}
			})
		}
	}
}

// 4a, passthrough: unauthorized (message "invalid bearer") is handed back with its body, never retried.
func TestRule4a_PassthroughUnauthorizedNotRetriedBodyIntact(t *testing.T) {
	f := newRule4Fixture(t)
	f.refuse = func(string) (map[string]any, bool) { return codeBody("unauthorized", "invalid bearer"), true }
	ctx := f.armed(t)
	resp, err := f.r.Do(ctx, "GET", "/platforms/p1/roles", nil, nil)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusUnauthorized || !strings.Contains(string(raw), "invalid bearer") {
		t.Fatalf("status=%d body=%s, want the 401 and its body", resp.StatusCode, raw)
	}
	if h := f.hitCount("GET /platforms/p1/roles"); h != 1 {
		t.Errorf("requests = %d, want 1", h)
	}
	if m := f.mints.Load(); m != 1 {
		t.Errorf("mints = %d, want 1", m)
	}
}
