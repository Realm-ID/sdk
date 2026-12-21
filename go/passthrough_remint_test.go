package realmid

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

// Realm.Do is the BFF's /api/* passthrough and builds its own request: it must re-mint and
// retry exactly like the typed path, RE-SENDING the body (SPEC §4.0 step 4).
func TestRemint_PassthroughDoRetriesWithBody(t *testing.T) {
	f := newRemintFixture(t)
	f.refuse = func(b string) (map[string]any, bool) { return unauthorizedBody("invalid_bearer"), b == "tok-1" }
	ctx := context.Background()
	if _, err := f.r.platformToken.get(ctx); err != nil {
		t.Fatal(err)
	}
	f.advance(10 * time.Second)
	resp, err := f.r.Do(ctx, "POST", "/echo", strings.NewReader(`{"a":1}`), nil)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()
	var got struct{ Bearer, Body string }
	_ = json.NewDecoder(resp.Body).Decode(&got)
	if resp.StatusCode != http.StatusOK || got.Bearer != "tok-2" || got.Body != `{"a":1}` {
		t.Fatalf("status=%d bearer=%q body=%q, want 200 tok-2 {\"a\":1}", resp.StatusCode, got.Bearer, got.Body)
	}
	if f.mints.Load() != 2 || f.probe.Load() != 2 {
		t.Errorf("mints=%d hits=%d, want 2 and 2", f.mints.Load(), f.probe.Load())
	}
}

// A passthrough refusal that is NOT retried still reaches the caller with its body readable.
func TestRemint_PassthroughDoSpecificCodeKeepsBody(t *testing.T) {
	f := newRemintFixture(t)
	f.refuse = func(string) (map[string]any, bool) { return unauthorizedBody("x_user_token_invalid"), true }
	ctx := context.Background()
	if _, err := f.r.platformToken.get(ctx); err != nil {
		t.Fatal(err)
	}
	f.advance(10 * time.Second)
	resp, err := f.r.Do(ctx, "GET", "/echo", nil, nil)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusUnauthorized || !strings.Contains(string(raw), "x_user_token_invalid") {
		t.Fatalf("status=%d body=%s, want the 401 and its body", resp.StatusCode, raw)
	}
	if f.mints.Load() != 1 || f.probe.Load() != 1 {
		t.Errorf("mints=%d hits=%d, want 1 and 1", f.mints.Load(), f.probe.Load())
	}
}
