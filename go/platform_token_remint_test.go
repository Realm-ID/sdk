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

// platform_token_remint_test.go — SPEC §4.0 steps 3 and 4: a wall-clock
// pre-expiry window, and a re-mint-and-retry-once on a generic 401.

type remintFixture struct {
	srv   *httptest.Server
	r     *Realm
	mints atomic.Int32
	probe atomic.Int32 // /probe hits
	mu    sync.Mutex
	now   time.Time
	// refuse decides whether /probe answers 401 for this bearer, and with which body.
	refuse func(bearer string) (map[string]any, bool)
}

func (f *remintFixture) advance(d time.Duration) {
	f.mu.Lock()
	f.now = f.now.Add(d)
	f.mu.Unlock()
}

func unauthorizedBody(code string) map[string]any {
	return map[string]any{"error": map[string]any{"code": code, "message": "invalid bearer"}}
}

func newRemintFixture(t *testing.T) *remintFixture {
	t.Helper()
	f := &remintFixture{now: time.Unix(1_800_000_000, 0)}
	mux := http.NewServeMux()
	mux.HandleFunc("/auth/token", func(w http.ResponseWriter, _ *http.Request) {
		n := f.mints.Add(1)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status": "ok", "subject_type": "platform",
			"access_token": "tok-" + string(rune('0'+n)), "expires_in": 300,
		})
	})
	mux.HandleFunc("/probe", func(w http.ResponseWriter, req *http.Request) {
		f.probe.Add(1)
		bearer := strings.TrimPrefix(req.Header.Get("Authorization"), "Bearer ")
		if body, refused := f.refuse(bearer); refused {
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(body)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"bearer": bearer})
	})
	mux.HandleFunc("/echo", func(w http.ResponseWriter, req *http.Request) {
		f.probe.Add(1)
		bearer := strings.TrimPrefix(req.Header.Get("Authorization"), "Bearer ")
		if body, refused := f.refuse(bearer); refused {
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(body)
			return
		}
		raw, _ := io.ReadAll(req.Body)
		_ = json.NewEncoder(w).Encode(map[string]any{"bearer": bearer, "body": string(raw)})
	})
	f.srv = httptest.NewServer(mux)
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

// call is one platform-bearer call the way every call site makes it.
func (f *remintFixture) call(ctx context.Context) (string, error) {
	tok, err := f.r.platformToken.get(ctx)
	if err != nil {
		return "", err
	}
	var out struct {
		Bearer string `json:"bearer"`
	}
	err = f.r.http.do(ctx, requestOptions{Method: "GET", Path: "/probe", Bearer: tok}, &out)
	return out.Bearer, err
}

func TestRemint_Generic401RemintsAndRetriesOnce(t *testing.T) {
	f := newRemintFixture(t)
	f.refuse = func(b string) (map[string]any, bool) { return unauthorizedBody("invalid_bearer"), b == "tok-1" }
	ctx := context.Background()
	if _, err := f.r.platformToken.get(ctx); err != nil {
		t.Fatal(err)
	}
	f.advance(10 * time.Second) // past the 5s guard, inside the token's life
	got, err := f.call(ctx)
	if err != nil {
		t.Fatalf("call: %v", err)
	}
	if got != "tok-2" {
		t.Errorf("retry bearer = %q, want tok-2", got)
	}
	if m := f.mints.Load(); m != 2 {
		t.Errorf("mints = %d, want 2", m)
	}
	if p := f.probe.Load(); p != 2 {
		t.Errorf("probe hits = %d, want 2 (one retry)", p)
	}
}

// GoFr's auth middleware refuses an expired bearer CODE-LESS; SPEC §4.0 step 4 counts that as generic.
func TestRemint_CodelessGoFr401IsGeneric(t *testing.T) {
	f := newRemintFixture(t)
	codeless := map[string]any{"error": map[string]any{"message": "your session has expired, please log in again"}}
	f.refuse = func(b string) (map[string]any, bool) { return codeless, b == "tok-1" }
	ctx := context.Background()
	if _, err := f.r.platformToken.get(ctx); err != nil {
		t.Fatal(err)
	}
	f.advance(10 * time.Second)
	got, err := f.call(ctx)
	if err != nil {
		t.Fatalf("call: %v", err)
	}
	if got != "tok-2" || f.mints.Load() != 2 {
		t.Errorf("retry bearer = %q mints = %d, want tok-2 and 2", got, f.mints.Load())
	}
}

func TestRemint_RetryIsOnlyOnce(t *testing.T) {
	f := newRemintFixture(t)
	f.refuse = func(string) (map[string]any, bool) { return unauthorizedBody("invalid_bearer"), true }
	ctx := context.Background()
	_, _ = f.r.platformToken.get(ctx)
	f.advance(10 * time.Second)
	if _, err := f.call(ctx); err == nil {
		t.Fatal("want the second 401 returned")
	}
	if p := f.probe.Load(); p != 2 {
		t.Errorf("probe hits = %d, want exactly 2", p)
	}
	if m := f.mints.Load(); m != 2 {
		t.Errorf("mints = %d, want 2", m)
	}
}

func TestRemint_SpecificCodesNeverRetry(t *testing.T) {
	for _, code := range []string{"x_user_token_invalid", "platform_bearer_required"} {
		t.Run(code, func(t *testing.T) {
			f := newRemintFixture(t)
			f.refuse = func(string) (map[string]any, bool) { return unauthorizedBody(code), true }
			ctx := context.Background()
			_, _ = f.r.platformToken.get(ctx)
			f.advance(10 * time.Second)
			if _, err := f.call(ctx); err == nil {
				t.Fatal("want the 401 returned")
			}
			if m := f.mints.Load(); m != 1 {
				t.Errorf("mints = %d, want 1 (no re-mint)", m)
			}
			if p := f.probe.Load(); p != 1 {
				t.Errorf("probe hits = %d, want 1 (no retry)", p)
			}
		})
	}
}

func TestRemint_FreshlyMintedTokenIsNotRemintedWithin5s(t *testing.T) {
	f := newRemintFixture(t)
	f.refuse = func(string) (map[string]any, bool) { return unauthorizedBody("invalid_bearer"), true }
	ctx := context.Background()
	_, _ = f.r.platformToken.get(ctx)
	f.advance(4 * time.Second)
	if _, err := f.call(ctx); err == nil {
		t.Fatal("want the 401 returned")
	}
	if m := f.mints.Load(); m != 1 {
		t.Errorf("mints = %d, want 1 (token younger than 5s)", m)
	}
	if p := f.probe.Load(); p != 1 {
		t.Errorf("probe hits = %d, want 1", p)
	}
}

func TestRemint_ConcurrentRefusalsMintOnce(t *testing.T) {
	f := newRemintFixture(t)
	var arrived sync.WaitGroup
	arrived.Add(2)
	release := make(chan struct{})
	var once sync.Once
	f.refuse = func(b string) (map[string]any, bool) {
		if b == "tok-1" {
			arrived.Done()
			<-release
			return unauthorizedBody("invalid_bearer"), true
		}
		return nil, false
	}
	ctx := context.Background()
	_, _ = f.r.platformToken.get(ctx)
	f.advance(10 * time.Second)

	var wg sync.WaitGroup
	errs := make(chan error, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := f.call(ctx)
			errs <- err
		}()
	}
	go func() { arrived.Wait(); once.Do(func() { close(release) }) }()
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Errorf("call: %v", err)
		}
	}
	if m := f.mints.Load(); m != 2 {
		t.Errorf("mints = %d, want 2 (initial + exactly one re-mint)", m)
	}
}

func TestRemint_UserBearerRefusedDoesNotRemint(t *testing.T) {
	f := newRemintFixture(t)
	f.refuse = func(string) (map[string]any, bool) { return unauthorizedBody("invalid_bearer"), true }
	ctx := context.Background()
	_, _ = f.r.platformToken.get(ctx)
	f.advance(10 * time.Second)
	err := f.r.http.do(ctx, requestOptions{Method: "GET", Path: "/probe", Bearer: "user-jwt"}, nil)
	if err == nil {
		t.Fatal("want the 401 returned")
	}
	if m := f.mints.Load(); m != 1 {
		t.Errorf("mints = %d, want 1", m)
	}
	if p := f.probe.Load(); p != 1 {
		t.Errorf("probe hits = %d, want 1", p)
	}
}

// The expiry comparison must be wall-clock: a time.Time carrying a monotonic
// reading subtracts by the monotonic clock, which a paused VM does not advance.
// A deterministic wall jump cannot be injected, so this pins the cause: the
// stored expiry carries no monotonic reading.
func TestSession_StoredExpiryIsWallClockOnly(t *testing.T) {
	for _, expiresIn := range []int{300, 0} {
		m := newSessionManager(nil, testRealmID, nil, noopLogger(), time.Now)
		m.store(loginResponse{AccessToken: "t", ExpiresIn: expiresIn})
		if s := m.accessExpiresAt.String(); strings.Contains(s, "m=") {
			t.Errorf("expires_in=%d: accessExpiresAt carries a monotonic reading: %s", expiresIn, s)
		}
		if m.accessExpiresAt != m.accessExpiresAt.Round(0) {
			t.Errorf("expires_in=%d: accessExpiresAt != Round(0)", expiresIn)
		}
	}
}
