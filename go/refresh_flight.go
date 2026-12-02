package realmid

// Per-session refresh single-flight (SPEC §10.1 step 4a) and the MFA-verify
// lock (step 5). Refresh tokens are one-time-use and reuse revokes the
// session, so two requests presenting one refresh token must not both reach
// the issuer.

import (
	ctxpkg "context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"
)

const (
	// refreshLockTTL is the mint bound (10 s) plus 5 s: the bound starts after the
	// acquire and the stored-outcome read, so an equal TTL lets a full-length mint
	// outlive its lock (SPEC §10.1 step 4a).
	refreshLockTTL       = 15 * time.Second
	storeOutcomeTimeout  = 2 * time.Second
	refreshOutcomeTTL    = 5 * time.Second
	refreshWaitInterval  = 50 * time.Millisecond
	refreshWaitTries     = 60
	defaultMintTimeout   = 10 * time.Second
	mfaVerifyFingerprint = "mfa-verify"
)

// refreshOutcome is what a winner stores under refreshOutcomeKey for losers
// and late presenters. It holds live credentials: the store must treat it as
// a secret.
type refreshOutcome struct {
	Fingerprint string      `json:"fp"`
	Mint        *MintResult `json:"mint,omitempty"`
	Err         *storedErr  `json:"err,omitempty"`
}

type storedErr struct {
	Code    string         `json:"code"`
	Message string         `json:"message"`
	Status  int            `json:"status"`
	Details map[string]any `json:"details,omitempty"`
	// RetryAfterSeconds is the issuer's Retry-After, relayed to every caller that adopts the outcome.
	RetryAfterSeconds int `json:"retry_after,omitempty"`
}

func (s *storedErr) realmError() *RealmError {
	// A stored outcome is a replay of the issuer's answer, so the typed passkey sentinel (SPEC §3.1)
	// is re-derived from the code, or errors.Is would fail for a loser of the refresh race.
	return &RealmError{Code: ErrorCode(s.Code), Message: s.Message, HTTPStatus: s.Status, Details: s.Details,
		RetryAfter: time.Duration(s.RetryAfterSeconds) * time.Second, Cause: passkeyCause(ErrorCode(s.Code))}
}

// refreshFingerprint is tenant_id alone (SPEC10_1_4a_fingerprint): a request
// can no longer carry custom_claims, and the handler's output is a function of
// (tenantId, userId), the user being fixed by the refresh token.
func refreshFingerprint(tenantID string) string {
	return tenantID
}

func (r *Realm) sleepFor(d time.Duration) {
	if r.refreshSleep != nil {
		r.refreshSleep(d)
		return
	}
	time.Sleep(d)
}

func (r *Realm) mintTimeout() time.Duration {
	if r.refreshMintTimeout > 0 {
		return r.refreshMintTimeout
	}
	return defaultMintTimeout
}

// loadOutcome reads the stored outcome for key. (nil, nil) is "none stored";
// an error is "could not find out" and MUST NOT be read as "none": a caller that
// mints on it re-presents a spent token (a reuse, which revokes the session).
// The read runs on a fresh bounded context so a caller that went away after
// taking the lock cannot turn a stored outcome into a miss.
func (r *Realm) loadOutcome(ctx ctxpkg.Context, key string) (*refreshOutcome, error) {
	fctx, cancel := freshCtx(ctx)
	defer cancel()
	raw, ok, err := r.cfg.SessionStore.GetRefreshResult(fctx, refreshOutcomeKey(key))
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, nil
	}
	var oc refreshOutcome
	if err := json.Unmarshal(raw, &oc); err != nil {
		return nil, err
	}
	return &oc, nil
}

// freshCtx is a bounded context detached from ctx's cancellation AND deadline:
// the outcome store, the rotation record and the lock release must complete
// even when the mint's own bound or the client's connection is already gone.
func freshCtx(ctx ctxpkg.Context) (ctxpkg.Context, ctxpkg.CancelFunc) {
	return ctxpkg.WithTimeout(ctxpkg.WithoutCancel(ctx), storeOutcomeTimeout)
}

func (r *Realm) storeOutcome(ctx ctxpkg.Context, key string, oc *refreshOutcome) {
	raw, err := json.Marshal(oc)
	if err != nil {
		return
	}
	ctx, cancel := freshCtx(ctx)
	defer cancel()
	if err := r.cfg.SessionStore.PutRefreshResult(ctx, refreshOutcomeKey(key), raw, refreshOutcomeTTL); err != nil {
		r.logger.Warn("realmid: storing refresh outcome failed", slog.Any("error", err))
	}
}

// waitOutcome polls the store for the winner's outcome: every 50 ms, at most
// 60 tries (3 s). nil means none arrived.
func (r *Realm) waitOutcome(ctx ctxpkg.Context, key string) *refreshOutcome {
	for i := 0; i < refreshWaitTries; i++ {
		// A read error here keeps polling: a loser never mints, so waiting is safe.
		if oc, err := r.loadOutcome(ctx, key); err == nil && oc != nil {
			return oc
		}
		if ctx.Err() != nil {
			return nil
		}
		r.sleepCtx(ctx, refreshWaitInterval)
	}
	return nil
}

// releaseLock frees the refresh lock on a fresh bounded context (the request's
// may already be cancelled) and reports a failure.
func (r *Realm) releaseLock(req *http.Request, release func(ctxpkg.Context) error) {
	ctx, cancel := freshCtx(req.Context())
	defer cancel()
	if err := release(ctx); err != nil {
		r.logger.Warn("realmid: refresh lock release failed", slog.Any("error", err))
	}
}

func writeServerError(w http.ResponseWriter, message string, retry bool) {
	body := map[string]any{"error": map[string]any{"code": "server_error", "message": message}}
	if retry {
		body["retry"] = true
	}
	writeJSON(w, http.StatusServiceUnavailable, body)
}

// mintRefresh runs the candidate loop and the derived-claims enrichment on a
// context DETACHED from the request and bounded at 10 s, so a client
// disconnect cannot abort a rotation the issuer already performed. It stores
// the outcome (errors too: a loser retrying a consumed refresh would be reuse).
func (r *Realm) mintRefresh(req *http.Request, candidates []string, tenantID string, fp string) *refreshOutcome {
	ctx, cancel := ctxpkg.WithTimeout(ctxpkg.WithoutCancel(req.Context()), r.mintTimeout())
	defer cancel()
	var (
		out      *MintResult
		firstErr error
		minter   string
	)
	// With the ordinary single cookie this is exactly the old behaviour; with a
	// shadowed jar it is the difference between a working session and a
	// permanent logout. The FIRST failure is the one reported.
	for _, refresh := range candidates {
		res, err := r.Auth.token(ctx, TokenRequest{RefreshToken: refresh, TenantID: tenantID})
		if err == nil {
			out, minter = res, refresh
			break
		}
		if firstErr == nil {
			firstErr = err
		}
	}
	oc := &refreshOutcome{Fingerprint: fp}
	switch {
	case out == nil:
		oc.Err = toStoredErr(asRealmError(firstErr))
	default:
		if err := r.enrichRefreshMint(ctx, out, tenantID); err != nil {
			oc.Err = toStoredErr(asRealmError(err))
			var ho *RefreshHandedOverError
			if errors.As(err, &ho) {
				// SPEC4_2_rotate_handover rule 5: the stored outcome carries the
				// rotated token, so the response and any retry hand it over.
				oc.Mint = &MintResult{AccessToken: ho.accessToken, RefreshToken: ho.refreshToken}
			}
			break
		}
		oc.Mint = out
		// Step 4b: record only a refresh that ROTATED the refresh token.
		if out.RefreshToken != "" && out.RefreshToken != minter {
			rctx, rcancel := freshCtx(ctx)
			r.Tokens.RecordRefresh(rctx, out.AccessToken)
			rcancel()
		}
	}
	r.storeOutcome(ctx, candidates[0], oc)
	return oc
}

func toStoredErr(e *RealmError) *storedErr {
	return &storedErr{Code: string(e.Code), Message: e.Message, Status: e.HTTPStatus, Details: e.Details,
		RetryAfterSeconds: int(e.RetryAfter / time.Second)}
}

func (r *Realm) handleRefresh(w http.ResponseWriter, req *http.Request, opts *MiddlewareOptions) {
	candidates := readRefreshTokens(req, opts)
	if len(candidates) == 0 {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": map[string]any{"code": "unauthorized", "message": "refresh token missing"}})
		return
	}
	body, _ := readJSON(req)
	// SPEC10_1_4_no_client_claims (audit e-01): refused, not ignored, before the
	// lock and before the issuer; the refresh token is not consumed.
	if bodyCarriesCustomClaims(body) {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": map[string]any{
			"code":    "custom_claims_not_accepted",
			"message": "custom claims are set by the server's customClaims handler, not by the client",
		}})
		return
	}
	tenantID, _ := body["tenant_id"].(string)
	if tenantID == "" {
		tenantID, _ = body["tenantId"].(string)
	}
	if tenantID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": map[string]any{"code": "tenant_required", "message": "tenant_id required"}})
		return
	}
	fp := refreshFingerprint(tenantID)
	key := candidates[0]

	acquired, release, err := r.cfg.SessionStore.AcquireRefreshLock(req.Context(), refreshLockKey(key), refreshLockTTL)
	if err != nil {
		r.logger.Warn("realmid: refresh lock failed", slog.Any("error", err))
		writeServerError(w, "session store unavailable", false)
		return
	}
	var oc *refreshOutcome
	if acquired {
		defer r.releaseLock(req, release)
		// A request that lost the previous winner's response (a reload) is
		// answered from the stored outcome, never by a second mint.
		var lerr error
		if oc, lerr = r.loadOutcome(req.Context(), key); lerr != nil {
			// Could not find out whether a previous winner already rotated: minting
			// now could re-present a spent token. Fail closed.
			r.logger.Warn("realmid: reading refresh outcome failed", slog.Any("error", lerr))
			writeServerError(w, "session store unavailable", false)
			return
		}
		if oc == nil {
			oc = r.mintRefresh(req, candidates, tenantID, fp)
		}
	} else if oc = r.waitOutcome(req.Context(), key); oc == nil {
		writeServerError(w, "refresh in progress", false)
		return
	}
	r.respondRefresh(w, req, opts, oc, fp)
}

// respondRefresh answers from an outcome: the winner's own, or one a loser or
// late presenter adopted. OnAuthSuccess runs on every successful response.
func (r *Realm) respondRefresh(w http.ResponseWriter, req *http.Request, opts *MiddlewareOptions, oc *refreshOutcome, fp string) {
	if oc.Err != nil {
		carries := oc.Mint != nil && oc.Mint.RefreshToken != ""
		if !carries {
			r.respondAuthFail(w, req, opts, stageRefresh, oc.Err.realmError())
			return
		}
		if oc.Fingerprint == fp {
			// SPEC4_2_rotate_handover rule 5: answer the error AND hand the rotated
			// token to the browser, as the step 4a 503 retry hand-over does. The
			// status is the issuer's own when the cause is an issuer refusal, else
			// 503; never 401 while a token is carried (SPEC4_2_carry_all).
			re := oc.Err.realmError()
			if re.HTTPStatus == 0 || re.HTTPStatus == http.StatusUnauthorized {
				if re.HTTPStatus == http.StatusUnauthorized {
					re.Code = ErrCodeServerError
				}
				re.HTTPStatus = http.StatusServiceUnavailable
			}
			// SPEC.md:1447-1449: the carried body says `retry: true`.
			if opts.TokenDelivery == "body" {
				r.respondAuthFail(w, req, opts, stageRefresh, re, map[string]any{"refresh_token": oc.Mint.RefreshToken, "retry": true})
			} else {
				setRefreshCookie(w, opts, oc.Mint.RefreshToken)
				r.respondAuthFail(w, req, opts, stageRefresh, re, map[string]any{"retry": true})
			}
			return
		}
		// Another tenant's failed enrichment: fall through to the superseded
		// hand-over below (it hands the rotated token over).
	}
	out := oc.Mint
	if out == nil {
		writeServerError(w, "refresh outcome unreadable", false)
		return
	}
	if oc.Fingerprint != fp {
		// Another tenant or an MFA-verify winner: this
		// request does not mint. It hands over the winner's ROTATED token so the
		// client's retry is an ordinary winner on that token.
		resp := map[string]any{
			"error": map[string]any{"code": "server_error", "message": "refresh superseded, retry"},
			"retry": true,
		}
		if opts.TokenDelivery == "body" {
			resp["refresh_token"] = out.RefreshToken
		} else {
			setRefreshCookie(w, opts, out.RefreshToken)
		}
		writeJSON(w, http.StatusServiceUnavailable, resp)
		return
	}

	if opts.OnAuthSuccess != nil {
		ev := &AuthSuccessEvent{
			Flow:        FlowRefresh,
			TenantID:    out.TenantID,
			Role:        out.Role,
			AccessToken: out.AccessToken,
			Request:     req,
		}
		if claims, verr := r.Verify(req.Context(), out.AccessToken, nil); verr == nil && claims != nil {
			ev.UserID = claims.Subject
			ev.Claims = claims
		}
		if herr := opts.OnAuthSuccess(req.Context(), ev); herr != nil {
			r.respondAuthFail(w, req, opts, stageOnSuccess, hookError(herr))
			return
		}
	}

	resp := map[string]any{
		"access_token":     out.AccessToken,
		"expires_in":       out.ExpiresIn,
		"tenant_id":        out.TenantID,
		"role":             out.Role,
		"org_session_mode": r.orgSessionModeOf(req.Context(), out.AccessToken),
	}
	if opts.TokenDelivery == "body" {
		resp["refresh_token"] = out.RefreshToken
	} else {
		setRefreshCookie(w, opts, out.RefreshToken)
	}
	writeJSON(w, http.StatusOK, resp)
}

// lockForMFAVerify takes the refresh lock for an MFA-verify request that
// carries a refresh-token candidate (the issuer's MFA verify ROTATES the
// session's refresh token). It never adopts a refresh outcome — its challenge
// is single-use and not yet consumed — so it WAITS for the lock itself. ok is
// false when a response was already written. key is "" when no lock is taken.
func (r *Realm) lockForMFAVerify(w http.ResponseWriter, req *http.Request, opts *MiddlewareOptions) (key string, release func(), ok bool) {
	candidates := readRefreshTokens(req, opts)
	if len(candidates) == 0 {
		return "", func() {}, true // first-login MFA: no session yet
	}
	key = candidates[0]
	release, lerr := r.acquireSessionLock(req.Context(), key)
	if lerr != nil {
		msg := "request canceled" // the caller's context ended while waiting
		var re *RealmError
		if errors.As(lerr, &re) {
			msg = re.Message
		}
		writeServerError(w, msg, false)
		return "", nil, false
	}
	return key, release, true
}

// sleepCtx is sleepFor that returns as soon as ctx is done.
func (r *Realm) sleepCtx(ctx ctxpkg.Context, d time.Duration) {
	if r.refreshSleep != nil {
		r.refreshSleep(d)
		return
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
	case <-ctx.Done():
	}
}

// acquireSessionLock takes the per-session refresh lock keyed on refreshToken,
// WAITING for it (refreshWaitTries x refreshWaitInterval) when it is held. It
// is the one wait-and-acquire loop shared by the middleware's MFA routes and a
// direct AuthClient call that was given a RefreshToken. The returned release
// frees the lock on a fresh bounded context. It fails CLOSED. When ctx ends it
// returns ctx's own error; otherwise a retryable server_error (HTTP 503):
// "session store unavailable" when the store errored, "refresh in progress"
// when the lock was never acquired.
func (r *Realm) acquireSessionLock(ctx ctxpkg.Context, refreshToken string) (release func(), err error) {
	for i := 0; i < refreshWaitTries; i++ {
		if cerr := ctx.Err(); cerr != nil {
			return nil, cerr
		}
		acquired, rel, serr := r.cfg.SessionStore.AcquireRefreshLock(ctx, refreshLockKey(refreshToken), refreshLockTTL)
		if serr != nil {
			if cerr := ctx.Err(); cerr != nil {
				return nil, cerr
			}
			r.logger.Warn("realmid: refresh lock failed", slog.Any("error", serr))
			return nil, &RealmError{Code: ErrCodeServerError, Message: "session store unavailable", HTTPStatus: http.StatusServiceUnavailable, Cause: serr}
		}
		if acquired {
			return func() {
				fctx, cancel := freshCtx(ctx)
				defer cancel()
				if err := rel(fctx); err != nil {
					r.logger.Warn("realmid: refresh lock release failed", slog.Any("error", err))
				}
			}, nil
		}
		r.sleepCtx(ctx, refreshWaitInterval)
	}
	if cerr := ctx.Err(); cerr != nil {
		return nil, cerr
	}
	return nil, &RealmError{Code: ErrCodeServerError, Message: "refresh in progress", HTTPStatus: http.StatusServiceUnavailable}
}

// lockedWorkCtx is the context the issuer call under the per-session lock runs
// on: detached from ctx's cancellation (a cancelled caller must not abandon a
// rotation the issuer already performed) and bounded at the mint timeout, which
// is below refreshLockTTL, so the lock cannot expire under the work. Same shape
// as mintRefresh.
func (r *Realm) lockedWorkCtx(ctx ctxpkg.Context) (ctxpkg.Context, ctxpkg.CancelFunc) {
	return ctxpkg.WithTimeout(ctxpkg.WithoutCancel(ctx), r.mintTimeout())
}

// rotatedRefreshToken is the refresh token the issuer rotated to, if it did. A
// post-verify MINT failure (*LoginMintError) still carries the session the
// issuer created, so its token counts: the rotation happened either way.
func rotatedRefreshToken(out *Session, err error) string {
	if err == nil {
		if out != nil {
			return out.RefreshToken
		}
		return ""
	}
	var lme *LoginMintError
	if errors.As(err, &lme) && lme.Session != nil {
		return lme.Session.RefreshToken
	}
	return ""
}

// withSessionLock runs fn under the per-session lock when refreshToken is set
// (a direct MFAVerify / RedeemRecoveryCode call, SPEC §4.3). fn gets the bounded
// detached context (lockedWorkCtx) and returns the refresh token the issuer
// rotated to ("" if none), even alongside an error; a non-empty one is stored
// as the same `mfa-verify` outcome the middleware stores, BEFORE the lock is
// released, so a refresh waiting on the lock is handed the rotated token. Empty
// refreshToken = no lock, fn runs bare. It returns only an error, never a
// *Session: the session lanes stay the callers, where the derived-claims guard
// can see them.
func (r *Realm) withSessionLock(ctx ctxpkg.Context, refreshToken string, fn func(ctxpkg.Context) (string, error)) error {
	if refreshToken == "" {
		_, err := fn(ctx)
		return err
	}
	release, err := r.acquireSessionLock(ctx, refreshToken)
	if err != nil {
		return err
	}
	defer release()
	wctx, cancel := r.lockedWorkCtx(ctx)
	defer cancel()
	rotated, ferr := fn(wctx)
	if rotated != "" {
		r.storeOutcome(ctx, refreshToken, &refreshOutcome{
			Fingerprint: mfaVerifyFingerprint,
			Mint:        &MintResult{RefreshToken: rotated},
		})
	}
	return ferr
}
