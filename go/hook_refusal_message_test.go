package realmid

import (
	"errors"
	"fmt"
	"strings"
	"testing"
)

// A partner hook's refusal text must never reach the SPA in the error body:
// asRealmError flattens it to server_error, and the Message is the only free
// text the envelope carries.
func TestAsRealmErrorDoesNotLeakHookWording(t *testing.T) {
	hook := errors.New("OnIdentityResolved refused the minting: tenant acme is on the deny list")
	wrapped := &IdentityResolvedError{Err: fmt.Errorf("hook: %w", hook)}
	for name, in := range map[string]error{"plain": hook, "wrapped": wrapped} {
		got := asRealmError(in)
		if got.Code != ErrCodeServerError {
			t.Fatalf("%s: code = %q, want server_error", name, got.Code)
		}
		if strings.Contains(got.Message, "deny list") || strings.Contains(got.Message, "OnIdentityResolved") {
			t.Fatalf("%s: hook wording leaked into the response message: %q", name, got.Message)
		}
		if got.Cause == nil {
			t.Fatalf("%s: the cause must stay attached for server-side diagnosis", name)
		}
	}
}
