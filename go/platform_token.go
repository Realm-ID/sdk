package realmid

import (
	ctxpkg "context"
	"encoding/base64"
	"encoding/json"
	"log/slog"
	"strings"
	"sync"
	"time"
)

// sessionManager implements ADR-051's two-endpoint auth surface for the
// SDK's platform identity.
//
// On every call that needs platform-bearer auth, the manager either
// returns a cached access token or mints/refreshes one. The lifecycle is:
//
//  1. POST /auth/token {grant_type:"platform_api_key", api_key} (or the
//     token-exchange grant) → {access_token, expires_in}.
//  2. When the cached access token is within 30s of expiry, by WALL clock
//     (the stored expiry carries no monotonic reading, so a paused VM or a
//     clock step counts): do exactly the same thing again.
//  3. When a call that carried the platform token is refused with a generic
//     401, httpClient.do asks remintAfterRefusal for a fresh one and retries
//     the call once (SPEC §4.0 step 4). A token minted under 5s ago is not
//     re-minted (a fresh token refused is not a stale one), and concurrent
//     refusals of the same token share one re-mint.
//
// There is no refresh step. ADR-089 (issuer v0.68.0) withdrew the refresh
// token from every credential-bootstrapped session: the caller is holding the
// api key / can mint a fresh workload assertion at the moment it needs a token,
// so a refresh token was a strictly weaker duplicate of a credential it already
// had — and one that outlived revocation of its source. Re-minting costs the
// same single round trip the refresh did.
//
// The bootstrap credential therefore travels on every acquisition (roughly once
// per access-token lifetime, 5 min by default), not just the first.
type sessionManager struct {
	cred    CredentialSource
	realmID string
	http    *httpClient
	logger  *slog.Logger
	now     func() time.Time
	// sleep waits out a replay backoff, returning ctx.Err() if ctx ends first.
	// A field so tests fake it; nil means the real, context-aware wait.
	sleep func(ctx ctxpkg.Context, d time.Duration) error

	mu              sync.RWMutex
	accessToken     string
	accessExpiresAt time.Time
	// mintedAt is when accessToken was stored; retired is the last token this
	// manager discarded after a refusal, so a peer refused with the same token
	// joins the re-mint instead of causing a second one.
	mintedAt time.Time
	retired  string
	// inflight dedups concurrent acquisitions. When set, a login is already
	// running; other callers wait on it rather than each firing their own,
	// which would stampede /auth/token on every token expiry.
	inflight *tokenCall
}

// tokenCall is a single in-flight token acquisition shared by all callers
// that arrive while it runs. The leader closes done after storing the
// result; followers read token/err once done is closed.
type tokenCall struct {
	done  chan struct{}
	token string
	err   error
}

func newSessionManager(cred CredentialSource, realmID string, http *httpClient, logger *slog.Logger, now func() time.Time) *sessionManager {
	if now == nil {
		now = time.Now
	}
	return &sessionManager{
		cred:    cred,
		realmID: realmID,
		http:    http,
		logger:  logger,
		now:     now,
	}
}

// loginResponse is the wire shape returned by POST /auth/token (R49, R71: never /auth/login) for the
// platform_api_key and token-exchange grants. ADR-089: it carries no
// refresh_token, and /auth/token is not part of this identity's lifecycle.
type loginResponse struct {
	Status      string `json:"status"`
	SubjectType string `json:"subject_type"`
	AccessToken string `json:"access_token"`
	ExpiresIn   int    `json:"expires_in"`
	// No RefreshToken: ADR-089 stopped issuing one for this grant.
}

// get returns a fresh access token, minting/refreshing one as needed.
// Same surface the previous platformTokenManager exposed — every call
// site (config.go, roles.go, origins.go, ...) uses this as their Bearer.
func (m *sessionManager) get(ctx ctxpkg.Context) (string, error) {
	m.mu.RLock()
	access := m.accessToken
	exp := m.accessExpiresAt
	m.mu.RUnlock()
	if access != "" && exp.Sub(m.now()) >= 30*time.Second {
		return access, nil
	}
	return m.acquire(ctx)
}

// acquire mints the access token, deduping concurrent callers so only one
// /auth/token request is in flight at a time. Without this, every goroutine
// that observed the stale token would mint its own session row.
func (m *sessionManager) acquire(ctx ctxpkg.Context) (string, error) {
	m.mu.Lock()
	// Re-check under the write lock: a peer may have refreshed while we
	// waited for the lock, in which case the cached token is now fresh.
	if m.accessToken != "" && m.accessExpiresAt.Sub(m.now()) >= 30*time.Second {
		tok := m.accessToken
		m.mu.Unlock()
		return tok, nil
	}
	// Join an in-flight acquisition rather than starting a second one.
	if call := m.inflight; call != nil {
		m.mu.Unlock()
		<-call.done
		return call.token, call.err
	}
	call := &tokenCall{done: make(chan struct{})}
	m.inflight = call
	m.mu.Unlock()

	tok, err := m.login(ctx)

	m.mu.Lock()
	m.inflight = nil
	m.mu.Unlock()
	call.token, call.err = tok, err
	close(call.done)
	return tok, err
}

// replayAttempts and replayBackoff are SPEC §4.0.1's replayed-assertion retry:
// three attempts in all, waiting 1 s then 2 s between them.
const replayAttempts = 3

var replayBackoff = [replayAttempts - 1]time.Duration{time.Second, 2 * time.Second}

// login runs one platform login, retrying a workload credential the issuer
// answers `409 assertion_replayed` (SPEC §4.0.1). Each retry re-fetches the
// credential after the backoff, since a fetch >= 1 s later is a different
// token. A static API key, any other status and any other code are never
// retried; when the attempts run out the last error is returned unchanged.
func (m *sessionManager) login(ctx ctxpkg.Context) (string, error) {
	for attempt := 0; ; attempt++ {
		tok, workload, err := m.loginAttempt(ctx)
		if err == nil || !workload || attempt >= replayAttempts-1 || !isAssertionReplayed(err) {
			return tok, err
		}
		m.logger.Warn("realmid session: workload assertion replayed; retrying with a fresh credential",
			slog.String("realm_id", m.realmID),
			slog.Int("attempt", attempt+1),
			slog.Duration("backoff", replayBackoff[attempt]),
		)
		if werr := m.wait(ctx, replayBackoff[attempt]); werr != nil {
			return "", werr
		}
	}
}

func isAssertionReplayed(err error) bool {
	re, ok := err.(*RealmError)
	return ok && re.HTTPStatus == 409 && re.Code == ErrCodeAssertionReplayed
}

func (m *sessionManager) wait(ctx ctxpkg.Context, d time.Duration) error {
	if m.sleep != nil {
		return m.sleep(ctx, d)
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// loginAttempt fetches the bootstrap credential (a static API key or an ambient
// workload OIDC token) and exchanges it for an access token via POST
// /auth/token (no fallback to /auth/login, R71). The credential never travels on subsequent traffic — only here.
// workload reports whether it was a token-exchange credential (the only kind
// login retries).
func (m *sessionManager) loginAttempt(ctx ctxpkg.Context) (string, bool, error) {
	cred, err := m.cred.Fetch(ctx)
	workload := cred.GrantType == grantTokenExchange
	if err != nil {
		return "", false, err
	}
	tok, err := m.exchange(ctx, cred)
	return tok, workload, err
}

func (m *sessionManager) exchange(ctx ctxpkg.Context, cred Credential) (string, error) {
	body := map[string]any{"grant_type": cred.GrantType}
	var redacted string
	switch cred.GrantType {
	case grantPlatformAPIKey:
		if cred.APIKey == "" {
			return "", &RealmError{Code: ErrCodeUnauthorized, Message: "credential source returned an empty API key"}
		}
		body["api_key"] = cred.APIKey
		redacted = redactCredential(cred.APIKey)
	case grantTokenExchange:
		if cred.SubjectToken == "" {
			return "", &RealmError{Code: ErrCodeUnauthorized, Message: "credential source returned an empty workload token"}
		}
		body["subject_token"] = cred.SubjectToken
		body["subject_token_type"] = subjectTokenTypeJWT
		platformID := cred.PlatformID
		if platformID == "" {
			platformID = m.realmID
		}
		if platformID != "" {
			body["platform_id"] = platformID
		}
		redacted = redactCredential(cred.SubjectToken)
	default:
		return "", &RealmError{Code: ErrCodeBadRequest, Message: "unsupported credential grant_type: " + cred.GrantType}
	}
	m.logger.Info("realmid session: platform mint",
		slog.String("realm_id", m.realmID),
		slog.String("grant_type", cred.GrantType),
		slog.String("credential", redacted),
	)

	var resp loginResponse
	err := m.http.do(ctx, requestOptions{
		Method: "POST",
		Path:   "/auth/token",
		Body:   body,
	}, &resp)
	if err != nil {
		return "", err
	}
	// ADR-089: a platform login returns NO refresh_token. Requiring one here
	// is what made an older SDK fail hard — not degrade — against an issuer on
	// v0.68.0 or later.
	if resp.AccessToken == "" {
		return "", &RealmError{Code: ErrCodeServerError, Message: "platform login returned an empty access token"}
	}
	if err := m.checkIssuer(resp.AccessToken); err != nil {
		return "", err
	}
	m.store(resp)
	m.logger.Info("realmid session: platform login complete",
		slog.String("realm_id", m.realmID),
		slog.Time("expires_at", m.accessExpiresAt),
		slog.String("access_token", redactCredential(resp.AccessToken)),
	)
	return resp.AccessToken, nil
}

// checkIssuer is the ADR-041 client-side realm pin: decode the JWT
// (no signature check — we just got it from RI over TLS) and confirm
// its iss claim references the configured realm. Catches confused-deputy
// bugs where the SDK was constructed with realm A but the API key
// actually belongs to realm B.
func (m *sessionManager) checkIssuer(jwt string) error {
	iss, perr := peekJWTIssuer(jwt)
	if perr != nil {
		return nil // malformed payload — let the verifier surface it later
	}
	if !strings.HasSuffix(iss, "/"+m.realmID) {
		return &RealmError{
			Code:    ErrCodeRealmMismatch,
			Message: "platform access token's iss does not match configured realm: got " + iss + ", configured realm " + m.realmID,
		}
	}
	return nil
}

func (m *sessionManager) store(resp loginResponse) {
	// Round(0) strips the monotonic reading: the comparison must be wall-clock,
	// or a paused VM leaves a token "fresh" that the issuer already expired.
	now := m.now()
	exp := now.Add(time.Duration(resp.ExpiresIn) * time.Second).Round(0)
	if resp.ExpiresIn == 0 {
		exp = now.Add(5 * time.Minute).Round(0) // SPEC §4.0 default
	}
	m.mu.Lock()
	m.accessToken = resp.AccessToken
	m.accessExpiresAt = exp
	m.mintedAt = now.Round(0)
	m.mu.Unlock()
}

// peekJWTIssuer decodes the JWT payload (no signature check) and returns
// its `iss` claim. Returns "" + error on malformed input. Used by the
// realm-pinning check; signature verification stays the verifier's job.
func peekJWTIssuer(jwt string) (string, error) {
	parts := strings.Split(jwt, ".")
	if len(parts) != 3 {
		return "", &RealmError{Code: ErrCodeBadRequest, Message: "jwt: expected 3 parts"}
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return "", &RealmError{Code: ErrCodeBadRequest, Message: "jwt: payload not base64url"}
	}
	// SPEC4_2_claim_fold rule 2: encoding/json binds by Unicode fold, so a
	// fold-colliding payload is refused as "no issuer".
	if ferr := checkClaimFold(raw); ferr != nil {
		return "", &RealmError{Code: ErrCodeBadRequest, Message: "jwt: payload refused: " + ferr.Error()}
	}
	var c struct {
		Iss string `json:"iss"`
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return "", &RealmError{Code: ErrCodeBadRequest, Message: "jwt: payload not json"}
	}
	return c.Iss, nil
}

// peekJWTUserFields decodes the JWT payload (no signature check) and
// returns its `sub`, `email`, and `name` claims. Used by Auth.Login to
// backfill UserSummary fields the wire response shape omits today.
// Signature verification stays the verifier's job.
func peekJWTUserFields(jwt string) (sub, email, name string, err error) {
	parts := strings.Split(jwt, ".")
	if len(parts) != 3 {
		return "", "", "", &RealmError{Code: ErrCodeBadRequest, Message: "jwt: expected 3 parts"}
	}
	raw, derr := base64.RawURLEncoding.DecodeString(parts[1])
	if derr != nil {
		return "", "", "", &RealmError{Code: ErrCodeBadRequest, Message: "jwt: payload not base64url"}
	}
	// SPEC4_2_claim_fold rule 2: a fold-colliding payload yields "no subject".
	if ferr := checkClaimFold(raw); ferr != nil {
		return "", "", "", &RealmError{Code: ErrCodeBadRequest, Message: "jwt: payload refused: " + ferr.Error()}
	}
	var c struct {
		Sub   string `json:"sub"`
		Email string `json:"email"`
		Name  string `json:"name"`
	}
	if jerr := json.Unmarshal(raw, &c); jerr != nil {
		return "", "", "", &RealmError{Code: ErrCodeBadRequest, Message: "jwt: payload not json"}
	}
	return c.Sub, c.Email, c.Name, nil
}

// minRemintAge is how old a token must be before a refusal re-mints it.
const minRemintAge = 5 * time.Second

// remintAfterRefusal is httpClient.onPlatformUnauthorized for the platform
// token. sent is the bearer a call carried when it was refused with a generic
// 401. It returns a token to retry with, or false when the refusal is not
// evidence of a stale platform token.
func (m *sessionManager) remintAfterRefusal(ctx ctxpkg.Context, sent string) (string, bool) {
	m.mu.Lock()
	switch {
	case sent == "":
		m.mu.Unlock()
		return "", false
	case sent == m.accessToken:
		if m.now().Sub(m.mintedAt) < minRemintAge {
			m.mu.Unlock()
			return "", false
		}
		m.retired = sent
		m.accessToken = ""
		m.accessExpiresAt = time.Time{}
		m.mu.Unlock()
		tok, err := m.acquire(ctx)
		return tok, err == nil
	case sent == m.retired:
		// A peer already discarded this token; use whatever it minted.
		m.mu.Unlock()
		tok, err := m.get(ctx)
		return tok, err == nil
	}
	m.mu.Unlock()
	return "", false
}

// invalidate clears the cached access token. Used after an auth failure to
// force a re-mint from the bootstrap credential on the next call (ADR-089:
// there is no refresh token to fall back to).
func (m *sessionManager) invalidate() {
	m.mu.Lock()
	m.accessToken = ""
	m.accessExpiresAt = time.Time{}
	m.mu.Unlock()
}

// ---- Shared revocation cache (ADR-041 follow-up) ----
//
// RealmID's refresh-token revocation is server-tracked and instant. But
// access tokens are stateless RS256 JWTs — once minted, they verify on
// signature + exp alone until they naturally expire (default 15min).
//
// Partners that want stop-the-bleed semantics on stolen access tokens
// between "user clicks logout" and "JWT naturally expires" can wire a
// shared RevocationCache. The verifier checks it after signature verify;
// cache hit on the JWT's jti → reject as revoked.
//
// Pluggable: in-process LRU shipped as default; partners running multi-
// instance backends supply Redis/memcached/etc. OPT-IN: nil by default;
// verify() and Logout() behave as before when not configured.

// RevocationCache is the partner-pluggable JTI denylist. Cheap reads
// matter — IsRevoked is on the hot path of every authenticated request.
type RevocationCache interface {
	// Revoke marks a key as revoked. The SDK writes the SESSION key
	// (Claims.SessionKey(): `sid`, falling back to `jti`) so every access token
	// of the session is refused. expiresAt is an entry TTL (the SDK passes
	// now+24h), not necessarily a JWT's exp — partners' implementations should
	// evict on expiry so the cache never grows unboundedly.
	Revoke(ctx ctxpkg.Context, jti string, expiresAt time.Time) error
	// IsRevoked returns true when the key has been revoked and the TTL has
	// not elapsed. verify() asks twice when a token's jti differs from its
	// session key — once per key — and refuses if either answers true. Errors propagate to the verifier which fails closed
	// (request rejected).
	IsRevoked(ctx ctxpkg.Context, jti string) (bool, error)
}

// MemRevocationCache is a single-process implementation suitable for a
// single partner-API replica or for tests. Multi-replica deployments
// should wire a shared backend (Redis, etc.) by implementing the
// RevocationCache interface directly. Lazily evicts expired entries.
type MemRevocationCache struct {
	mu      sync.RWMutex
	entries map[string]time.Time
	now     func() time.Time
}

// NewMemRevocationCache returns an empty MemRevocationCache. now is the
// clock; pass nil to default to time.Now.
func NewMemRevocationCache(now func() time.Time) *MemRevocationCache {
	if now == nil {
		now = time.Now
	}
	return &MemRevocationCache{entries: map[string]time.Time{}, now: now}
}

// Revoke implements RevocationCache.
func (m *MemRevocationCache) Revoke(_ ctxpkg.Context, jti string, expiresAt time.Time) error {
	if jti == "" {
		return nil
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.entries[jti] = expiresAt
	return nil
}

// IsRevoked implements RevocationCache.
func (m *MemRevocationCache) IsRevoked(_ ctxpkg.Context, jti string) (bool, error) {
	if jti == "" {
		return false, nil
	}
	m.mu.RLock()
	exp, ok := m.entries[jti]
	m.mu.RUnlock()
	if !ok {
		return false, nil
	}
	if !exp.IsZero() && m.now().After(exp) {
		m.mu.Lock()
		delete(m.entries, jti)
		m.mu.Unlock()
		return false, nil
	}
	return true, nil
}

// Len returns the current entry count. Useful for tests + instrumentation.
func (m *MemRevocationCache) Len() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.entries)
}
