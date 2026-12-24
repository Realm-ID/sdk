package realmid

import (
	ctxpkg "context"
	"net/http"
	"testing"
)

// SPEC18_calls: firebase_sign_in is read, and is false when the server leaves it out.
func TestSPEC18_calls_firebaseSignIn(t *testing.T) {
	var seen []string
	status, answer := 200, `{"available":["company"],"firebase_sign_in":true,"domains":[]}`
	r := signInRealm(t, map[string]http.HandlerFunc{"/tenants/t1/sign-in/domains": record(&seen, &status, &answer)})
	got, err := r.Tenants.SignIn.Domains(ctxpkg.Background(), "t1")
	if err != nil || !got.FirebaseSignIn {
		t.Fatalf("state = %+v %v", got, err)
	}
	answer = `{"available":["company"],"domains":[]}`
	got, err = r.Tenants.SignIn.Domains(ctxpkg.Background(), "t1")
	if err != nil || got.FirebaseSignIn {
		t.Fatalf("state = %+v %v", got, err)
	}
}
