package realmid

import (
	"bytes"
	ctxpkg "context"
	"fmt"
	"io"
	"net/http"
	"strings"
)

// PassthroughOptions configures a single Realm.Do call.
type PassthroughOptions struct {
	// OnBehalfOfUser, when non-empty, rides as `X-On-Behalf-Of-User`
	// alongside the platform-token bearer.
	//
	// Deprecated: the issuer REMOVED this as an identity assertion on
	// 2026-07-27 (issuer v0.66.0) — a bare user id carries no proof of
	// possession, so any platform-key holder could name any user in the realm.
	// A request carrying it is refused with `401 x_user_token_required`. Use
	// OnBehalfOfUserToken (the user's verified access JWT) instead.
	//
	// Kept on the struct because `POST /auth/otp/verify` still reads the header
	// as a DOMAIN parameter — the OTP subject — where it names a subject rather
	// than asserting who is calling.
	OnBehalfOfUser string

	// OnBehalfOfIP, when non-empty, rides as `X-On-Behalf-Of-IP`. Lets
	// the issuer's per-IP rate limits attribute to the SPA's IP rather
	// than the BFF's egress.
	OnBehalfOfIP string

	// OnBehalfOfUserToken, when non-empty, rides as `X-User-Token`
	// ALONGSIDE the platform-token bearer, which is ALWAYS the wire bearer
	// (R60: no mode puts a user token or a one-shot revocation token in the
	// bearer slot; those ride here). It is the user's verified access JWT, so the
	// issuer authorizes a *verified* principal instead of trusting the
	// bare OnBehalfOfUser id (ADR-056). When set, prefer omitting
	// OnBehalfOfUser: the issuer prefers the verified token and rejects a
	// present-but-invalid one rather than downgrading to the bare id. If
	// empty, Do falls back to any token stashed via WithUserToken(ctx,…).
	OnBehalfOfUserToken string

	// Header carries any additional request headers to forward
	// verbatim (e.g. `Idempotency-Key`). Authorization is always
	// overwritten; do not set it here.
	Header http.Header
}

// userTokenKey is the typed context key carrying the verified user access
// JWT into Do() / typed methods, so callers need not thread
// PassthroughOptions through every call site.
type userTokenKey struct{}

// WithUserToken returns a copy of ctx carrying the user's verified access
// JWT. The SDK forwards it as `X-User-Token` on passthrough requests (see
// PassthroughOptions.OnBehalfOfUserToken). The SDK stores nothing — ctx is
// request-scoped transport only; persistence + refresh stay the caller's
// responsibility (ADR-056).
func WithUserToken(ctx ctxpkg.Context, accessJWT string) ctxpkg.Context {
	return ctxpkg.WithValue(ctx, userTokenKey{}, accessJWT)
}

// userTokenFrom extracts a user token stashed by WithUserToken. "" if absent.
func userTokenFrom(ctx ctxpkg.Context) string {
	if v, ok := ctx.Value(userTokenKey{}).(string); ok {
		return v
	}
	return ""
}

// Do issues an authenticated request to the realm's API and returns
// the raw *http.Response. The platform token is minted (and cached)
// behind the scenes; callers must close resp.Body.
//
// This is the escape hatch for BFF / proxy consumers that need to
// forward arbitrary admin-API calls without re-implementing the
// dual-token dance. Typed methods (Tenants, Roles, Origins, …) remain
// the recommended surface for application code.
//
// `path` is joined to the realm's base URL (`/foo/bar?x=1`); a leading
// slash is added if missing. `body` may be nil. Non-2xx responses are
// returned with the status intact — the caller decides whether to map
// them through *RealmError.
func (r *Realm) Do(ctx ctxpkg.Context, method, path string, body io.Reader, opts *PassthroughOptions) (*http.Response, error) {
	tok, err := r.platformToken.get(ctx)
	if err != nil {
		return nil, err
	}

	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	// Buffered so a refused platform token can be re-minted and the call re-sent
	// (SPEC §4.0 step 4): an io.Reader can be read only once.
	var payload []byte
	if body != nil {
		if payload, err = io.ReadAll(body); err != nil {
			return nil, &RealmError{Code: ErrCodeBadRequest, Message: fmt.Sprintf("read body: %v", err), Cause: err}
		}
	}
	resp, err := r.doPassthrough(ctx, method, path, payload, body != nil, tok, opts)
	if err != nil || resp.StatusCode != http.StatusUnauthorized || r.http.onPlatformUnauthorized == nil {
		return resp, err
	}
	raw, rerr := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	_ = resp.Body.Close()
	if rerr != nil {
		return nil, &RealmError{Code: ErrCodeNetwork, Message: fmt.Sprintf("read body: %v", rerr), Cause: rerr}
	}
	re := mapErrorResponse(resp.StatusCode, raw, method, path)
	// SPEC §4.0 rule 4a (re-mint only for invalid_bearer or a code-less 401) and rule 4b (a
	// listed route is sent once), matched on the caller's path.
	if refusesPlatformBearer(re.statedCode) && !neverResent(method, path) {
		if fresh, ok := r.http.onPlatformUnauthorized(ctx, tok); ok && fresh != "" {
			return r.doPassthrough(ctx, method, path, payload, body != nil, fresh, opts)
		}
	}
	// Not retried: hand the caller the 401 with its body intact.
	resp.Body = io.NopCloser(bytes.NewReader(raw))
	return resp, nil
}

// doPassthrough sends one Realm.Do attempt with the given platform bearer.
func (r *Realm) doPassthrough(ctx ctxpkg.Context, method, path string, payload []byte, hasBody bool, tok string, opts *PassthroughOptions) (*http.Response, error) {
	full := r.baseURL + path
	var body io.Reader
	if hasBody {
		body = bytes.NewReader(payload)
	}

	req, err := http.NewRequestWithContext(ctx, method, full, body)
	if err != nil {
		return nil, &RealmError{Code: ErrCodeBadRequest, Message: fmt.Sprintf("build request: %v", err), Cause: err}
	}

	bearer := tok
	// X-User-Token resolves from the explicit option first, then any token
	// stashed on the ctx via WithUserToken (ADR-056). The platform token
	// stays the wire bearer — R60.
	userToken := userTokenFrom(ctx)
	if opts != nil {
		for k, vs := range opts.Header {
			for _, v := range vs {
				req.Header.Add(k, v)
			}
		}
		if opts.OnBehalfOfUser != "" {
			req.Header.Set("X-On-Behalf-Of-User", opts.OnBehalfOfUser)
		}
		if opts.OnBehalfOfIP != "" {
			req.Header.Set("X-On-Behalf-Of-IP", opts.OnBehalfOfIP)
		}
		if opts.OnBehalfOfUserToken != "" {
			userToken = opts.OnBehalfOfUserToken
		}
	}
	if userToken != "" {
		req.Header.Set("X-User-Token", userToken)
	}
	req.Header.Set("Authorization", "Bearer "+bearer)
	if req.Header.Get("Accept") == "" {
		req.Header.Set("Accept", "application/json")
	}

	resp, err := r.http.hc.Do(req)
	if err != nil {
		return nil, &RealmError{
			Code:    ErrCodeNetwork,
			Message: fmt.Sprintf("network error calling %s %s: %v", method, path, err),
			Cause:   err,
		}
	}
	return resp, nil
}
