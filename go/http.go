package realmid

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// parseRetryAfter reads a Retry-After value: delta-seconds, else an HTTP-date
// (the wait from now). Anything else, a non-positive value, or a date already
// past is zero, which callers read as "no hint".
func parseRetryAfter(v string, now time.Time) time.Duration {
	v = strings.TrimSpace(v)
	if v == "" {
		return 0
	}
	if secs, err := strconv.ParseInt(v, 10, 32); err == nil {
		if secs <= 0 {
			return 0
		}
		return time.Duration(secs) * time.Second
	}
	if t, err := http.ParseTime(v); err == nil {
		if d := t.Sub(now); d > 0 {
			return d
		}
	}
	return 0
}

// httpClient is the SDK's internal wrapper around net/http. It attaches
// auth + content-type headers, parses error envelopes per SPEC §3.2, and
// emits a debug log line per request/response.
type httpClient struct {
	baseURL string
	hc      *http.Client
	logger  *slog.Logger
	// onPlatformUnauthorized, when set, is asked what to do after a generic 401
	// on a call that carried bearer `sent` (SPEC §4.0 step 4). It returns a
	// fresh platform token and true when `sent` was the platform token and a
	// retry with the fresh one is worthwhile; false otherwise.
	onPlatformUnauthorized func(ctx context.Context, sent string) (string, bool)
}

func newHTTPClient(baseURL string, hc *http.Client, logger *slog.Logger) *httpClient {
	if hc == nil {
		hc = &http.Client{Timeout: 30 * time.Second}
	}
	return &httpClient{
		baseURL: strings.TrimRight(baseURL, "/"),
		hc:      hc,
		logger:  logger,
	}
}

// requestOptions carries everything we need to issue one call.
type requestOptions struct {
	Method  string
	Path    string
	Query   map[string]string
	Body    any
	Bearer  string            // overrides any default
	Headers map[string]string // extra headers (e.g. Origin)
}

// do executes the request and JSON-decodes the response into out (if
// non-nil). On non-2xx, returns *RealmError. On network error, returns
// *RealmError{Code: network}.
//
// A 401 that states the code `invalid_bearer`, or states no code at all, on a
// platform-bearer call re-mints the platform token and retries ONCE (SPEC §4.0
// step 4, rule 4a). Any other 401 (`unauthorized` included) is never retried and
// the message text is never read. A route on the rule 4b list is sent exactly once.
func (c *httpClient) do(ctx context.Context, opts requestOptions, out any) error {
	err := c.doOnce(ctx, opts, out)
	if err == nil || c.onPlatformUnauthorized == nil || opts.Bearer == "" {
		return err
	}
	re, ok := err.(*RealmError)
	if !ok || re.HTTPStatus != http.StatusUnauthorized || !refusesPlatformBearer(re.statedCode) {
		return err
	}
	if neverResent(opts.Method, opts.Path) {
		return err
	}
	fresh, ok := c.onPlatformUnauthorized(ctx, opts.Bearer)
	if !ok || fresh == "" {
		return err
	}
	opts.Bearer = fresh
	return c.doOnce(ctx, opts, out)
}

// refusesPlatformBearer is SPEC §4.0 rule 4a: a 401 means "re-mint and retry once"
// only when it states `invalid_bearer` or states no code at all.
func refusesPlatformBearer(stated string) bool {
	return stated == "" || stated == "invalid_bearer"
}

// neverResentRoutes is SPEC §4.0 rule 4b (SPEC.md:1019), the CLOSED list of issuer
// routes that carry a one-use secret and are sent exactly once whatever the 401
// says. Matched on method and path, query ignored; `{…}` is one path segment.
var neverResentRoutes = []struct{ method, path string }{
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
	{"POST", "/me/contacts/{contact_id}/proof/confirm"},
	{"DELETE", "/auth/mfa"},
	{"POST", "/tenants/{tenantId}/users/{uid}/mfa/confirm"},
	{"POST", "/auth/device-authorizations/deny"},
	{"POST", "/platforms/{id}/signing-keys/split/{kid}/handshake/complete"},
	{"POST", "/platforms/{id}/signing-keys/split/downgrade"},
}

// neverResent reports whether method + path is on the rule 4b list.
func neverResent(method, path string) bool {
	if method == "" {
		method = http.MethodGet
	}
	if i := strings.IndexByte(path, '?'); i >= 0 {
		path = path[:i]
	}
	got := strings.Split(strings.Trim(path, "/"), "/")
	for _, rt := range neverResentRoutes {
		if !strings.EqualFold(rt.method, method) {
			continue
		}
		want := strings.Split(strings.Trim(rt.path, "/"), "/")
		if len(want) != len(got) {
			continue
		}
		match := true
		for i, seg := range want {
			if strings.HasPrefix(seg, "{") && strings.HasSuffix(seg, "}") {
				if got[i] == "" {
					match = false
					break
				}
				continue
			}
			if seg != got[i] {
				match = false
				break
			}
		}
		if match {
			return true
		}
	}
	return false
}

// doOnce is one attempt. The body is marshalled per attempt, so a retry
// resends it intact.
func (c *httpClient) doOnce(ctx context.Context, opts requestOptions, out any) error {
	method := opts.Method
	if method == "" {
		method = http.MethodGet
	}
	full := c.buildURL(opts.Path, opts.Query)

	var body io.Reader
	if opts.Body != nil {
		buf, err := json.Marshal(opts.Body)
		if err != nil {
			return &RealmError{Code: ErrCodeBadRequest, Message: fmt.Sprintf("marshal body: %v", err), Cause: err}
		}
		body = bytes.NewReader(buf)
	}

	req, err := http.NewRequestWithContext(ctx, method, full, body)
	if err != nil {
		return &RealmError{Code: ErrCodeBadRequest, Message: fmt.Sprintf("build request: %v", err), Cause: err}
	}
	req.Header.Set("Accept", "application/json")
	if opts.Body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if opts.Bearer != "" {
		req.Header.Set("Authorization", "Bearer "+opts.Bearer)
	}
	// ADR-056: forward the on-behalf-of user token (X-User-Token) on the typed
	// client path too, not just Realm.Do. A token stashed via WithUserToken(ctx)
	// makes user-scoped typed calls (Tenants.*, Origins.*, Auth.*) authorize on
	// the user, not the platform principal. The platform token stays the wire
	// bearer — this is additive. (Completes ADR-056; closes a partner-reported on-behalf-of gap.)
	if ut := userTokenFrom(ctx); ut != "" {
		req.Header.Set("X-User-Token", ut)
	}
	for k, v := range opts.Headers {
		req.Header.Set(k, v)
	}

	start := time.Now()
	c.logger.Debug("realmid http request",
		slog.String("method", method),
		slog.String("path", opts.Path),
		slog.String("bearer", redactCredential(opts.Bearer)),
	)

	resp, err := c.hc.Do(req)
	if err != nil {
		c.logger.Error("realmid http network error",
			slog.String("method", method),
			slog.String("path", opts.Path),
			slog.String("err", err.Error()),
		)
		return &RealmError{
			Code:    ErrCodeNetwork,
			Message: fmt.Sprintf("network error calling %s %s: %v", method, opts.Path, err),
			Cause:   err,
		}
	}
	defer func() { _ = resp.Body.Close() }()

	c.logger.Debug("realmid http response",
		slog.String("method", method),
		slog.String("path", opts.Path),
		slog.Int("status", resp.StatusCode),
		slog.Duration("latency", time.Since(start)),
	)

	if resp.StatusCode == http.StatusNoContent {
		return nil
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return &RealmError{Code: ErrCodeNetwork, Message: fmt.Sprintf("read body: %v", err), Cause: err}
	}

	if resp.StatusCode >= 400 {
		re := mapErrorResponse(resp.StatusCode, raw, method, opts.Path)
		re.RetryAfter = parseRetryAfter(resp.Header.Get("Retry-After"), time.Now())
		return re
	}

	if out == nil || len(raw) == 0 {
		return nil
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return &RealmError{Code: ErrCodeServerError, Message: fmt.Sprintf("decode response: %v", err), Cause: err}
	}
	return nil
}

func (c *httpClient) buildURL(path string, query map[string]string) string {
	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	full := c.baseURL + path
	if len(query) == 0 {
		return full
	}
	v := url.Values{}
	for k, val := range query {
		if val == "" {
			continue
		}
		v.Set(k, val)
	}
	if enc := v.Encode(); enc != "" {
		full += "?" + enc
	}
	return full
}

func mapErrorResponse(status int, raw []byte, method, path string) *RealmError {
	return errorFromEnvelope(status, raw, fmt.Sprintf("%s %s failed with HTTP %d", method, path, status))
}

// errorFromEnvelope is the shared envelope reader behind both the typed client
// path (mapErrorResponse, which knows the method + path it called) and the
// exported ParseErrorEnvelope (which does not, and passes a status-derived
// message instead). defaultMessage is used when the body carries none.
// statedCodeIn returns the code a decoded error body LITERALLY states, in
// either envelope shape, narrowing nothing. A top-level `code` outranks one
// nested inside `error`: on the shape that carries both, the outer one is the
// specific refusal and the inner one is its canonical class.
func statedCodeIn(generic map[string]any) string {
	if c, ok := generic["code"].(string); ok && c != "" {
		return c
	}
	if env, ok := generic["error"].(map[string]any); ok {
		if c, ok := env["code"].(string); ok {
			return c
		}
	}
	return ""
}

// preserveStatedCode keeps a body's literal `code` reachable when the canonical
// ErrorCode union could not carry it. Codes outside the union are contract too
// — `role_owner_only` (ADR-101 D6) is a 403 a console branches on — and Code
// would otherwise report only the status-derived `forbidden`.
//
// THE KEY IS `server_code`, IN ALL THREE SDKS (SPEC.md 3.3). It is not `code`:
// `code` is reserved for the VERBATIM sibling copy, so `Details["code"]` means
// "the body literally stated a top-level code" and `Details["server_code"]`
// means "the SDK preserved a code its union does not name". Go wrote the
// preserved code under `code` until 2026-08-30, while ts and java wrote
// `server_code` -- a partner porting a branch between SDKs read an absent key.
//
// putIfAbsent, never an overwrite: a body that literally states `server_code`
// keeps what it sent.
func preserveStatedCode(siblings map[string]any, stated string) {
	if stated == "" || isKnownCode(stated) {
		return
	}
	if _, taken := siblings["server_code"]; taken {
		return
	}
	siblings["server_code"] = stated
}

func errorFromEnvelope(status int, raw []byte, defaultMessage string) *RealmError {
	code := statusToCode(status)
	message := defaultMessage
	var details map[string]any
	var statedCode string

	var generic map[string]any
	if len(raw) > 0 && json.Unmarshal(raw, &generic) == nil && generic != nil {
		statedCode = statedCodeIn(generic)
		// Envelope: { error: { code, message }, ...siblings }
		if env, ok := generic["error"].(map[string]any); ok {
			stated := statedCodeIn(generic)
			if isKnownCode(stated) {
				code = ErrorCode(stated)
			}
			if m, ok := env["message"].(string); ok && m != "" {
				message = m
			} else if s, ok := env["error"].(string); ok && s != "" {
				// Legacy nested form `{"error":{"code":…,"error":"<msg>"}}`:
				// some refusals carry no `message` key at all, and reading only
				// `message` there rendered the bare status text ("Forbidden")
				// in the SPA's banner.
				message = s
			}
			siblings := map[string]any{}
			for k, v := range generic {
				if k == "error" {
					continue
				}
				siblings[k] = v
			}
			// Gate payloads (revocation_token, active_sessions,
			// mfa_challenge_token, …) are nested INSIDE the error object by
			// the issuer, not alongside it. Collect those too — otherwise
			// SessionLimitModal / MfaPrompt get an empty Details map.
			for k, v := range env {
				if k == "code" || k == "message" || k == "error" {
					continue
				}
				siblings[k] = v
			}
			// A stated code the canonical union cannot carry does NOT vanish:
			// it is preserved verbatim in Details["server_code"], which is where
			// detailCode and the sentinel mappers look. ADR-101's own 403,
			// `role_owner_only`, collapsed to a plain `forbidden` for every
			// consumer while this line was missing. A top-level `code` is the
			// more specific refusal and keeps precedence.
			preserveStatedCode(siblings, stated)
			if len(siblings) > 0 {
				details = siblings
			}
		} else {
			// Flat envelope { code, message | error: "<msg>", ...siblings }.
			// The issuer's apiErr.Response() emits { "error": "<msg>", "code":
			// "<code>" } — `error` is a STRING, not a nested object — so the
			// specific code lives at the top level alongside it. Read it here
			// (this is the shape most /auth error paths take, incl.
			// contact_admin_required, refresh_invalid, account_suspended).
			stated := statedCodeIn(generic)
			if isKnownCode(stated) {
				code = ErrorCode(stated)
			}
			if m, ok := generic["message"].(string); ok && m != "" {
				message = m
			} else if s, ok := generic["error"].(string); ok && s != "" {
				message = s
			}
			siblings := map[string]any{}
			for k, v := range generic {
				if k == "code" || k == "message" || k == "error" {
					continue
				}
				siblings[k] = v
			}
			preserveStatedCode(siblings, stated)
			if len(siblings) > 0 {
				details = siblings
			}
		}
	}

	re := &RealmError{
		Code:       code,
		Message:    message,
		HTTPStatus: status,
		Details:    details,
		statedCode: statedCode,
	}
	// R86: the server's code is the SAME typed error as the SDK's local refusal. The server's
	// wording is kept and the hint appended, unless the server already names the header.
	if code == ErrCodeDeviceApprovalNotAllowed {
		re.Cause = ErrDeviceApprovalNotAllowed
	}
	if c := passkeyCause(code); c != nil {
		re.Cause = c
	}
	if code == ErrCodeActorRequired {
		re.Cause = ErrActorRequired
		if !strings.Contains(message, "X-User-Token") {
			re.Message = strings.TrimSpace(message + " " + actorRequiredHint)
		}
	}
	return re
}
