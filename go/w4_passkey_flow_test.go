package realmid

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
)

// Owner ruling 2026-12-02: a passkey sign-in reports its OWN flow to the
// identity-resolved hook; every other lane keeps its value.
func TestPasskeyLoginReportsFlowPasskey(t *testing.T) {
	var got map[string]any
	var calls int32
	srv := laneThenTokenServer(t, "/auth/login", &got, &calls)
	defer srv.Close()
	var fired []IdentityResolvedEvent
	r, _ := NewRealm(Config{SessionStore: NewMemorySessionStore(),
		RealmID: testRealmID, APIKey: "rk", BaseURL: srv.URL,
		OnIdentityResolved: func(_ context.Context, ev *IdentityResolvedEvent) error {
			fired = append(fired, *ev)
			return nil
		},
	})
	if _, err := r.Auth.PasskeyLogin(context.Background(), PasskeyLoginRequest{
		CeremonyID: "c1", Credential: json.RawMessage(`{"id":"x"}`),
	}); err != nil {
		t.Fatalf("passkey login: %v", err)
	}
	if len(fired) != 1 || fired[0].Flow != FlowPasskey {
		t.Fatalf("fired = %+v, want exactly one event with Flow FlowPasskey", fired)
	}
	for n, f := range map[string]AuthFlow{"FlowLogin": FlowLogin, "FlowOTP": FlowOTP, "FlowPassword": FlowPassword,
		"FlowMFAVerify": FlowMFAVerify, "FlowTenantChoice": FlowTenantChoice, "FlowMFARecovery": FlowMFARecovery, "FlowRefresh": FlowRefresh} {
		if f == FlowPasskey {
			t.Errorf("FlowPasskey collides with %s", n)
		}
	}
}

// Pin: the other password-shaped lane (invitation accept) keeps FlowPassword.
func TestAcceptInvitationKeepsFlowPassword(t *testing.T) {
	var got map[string]any
	var calls int32
	srv := laneThenTokenServer(t, "/auth/invitations/accept", &got, &calls)
	defer srv.Close()
	var fired []IdentityResolvedEvent
	r, _ := NewRealm(Config{SessionStore: NewMemorySessionStore(),
		RealmID: testRealmID, APIKey: "rk", BaseURL: srv.URL,
		OnIdentityResolved: func(_ context.Context, ev *IdentityResolvedEvent) error {
			fired = append(fired, *ev)
			return nil
		},
	})
	if _, err := r.Auth.AcceptInvitation(context.Background(), AcceptInvitationRequest{Token: "t", Username: "abc", Password: "a-long-enough-password"}); err != nil {
		t.Fatalf("accept: %v", err)
	}
	if len(fired) != 1 || fired[0].Flow != FlowPassword {
		t.Fatalf("fired = %+v, want FlowPassword", fired)
	}
}

// LOW 7: a credential with a non-passkey method is refused locally.
func TestMFAVerifyRefusesCredentialWithNonPasskeyMethod(t *testing.T) {
	srv := authTestServer(t, map[string]http.HandlerFunc{
		"/auth/mfa/verify": func(w http.ResponseWriter, r *http.Request) { t.Error("request must not leave the SDK") },
	})
	defer srv.Close()
	r, _ := NewRealm(Config{SessionStore: NewMemorySessionStore(), RealmID: testRealmID, APIKey: "rk", BaseURL: srv.URL})
	for _, m := range []string{"totp", "otp"} {
		_, err := r.Auth.MFAVerify(context.Background(), MFAVerifyRequest{
			ChallengeToken: "c", Method: m, CeremonyID: "c1", Credential: json.RawMessage(`{"id":"x"}`),
		})
		if !IsCode(err, ErrCodeBadRequest) {
			t.Errorf("method %q with a credential: err = %v, want local bad_request", m, err)
		}
	}
}

func TestPasskeyBeginCodesRegistered(t *testing.T) {
	for _, c := range []string{"passkey_origins_unset", "passkey_not_offered"} {
		if !isKnownCode(c) {
			t.Errorf("%s is not in knownCodes", c)
		}
	}
}
