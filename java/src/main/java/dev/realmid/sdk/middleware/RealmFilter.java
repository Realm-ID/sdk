package dev.realmid.sdk.middleware;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.realmid.sdk.Claims;
import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.Logging;
import dev.realmid.sdk.Realm;
import dev.realmid.sdk.RealmException;
import dev.realmid.sdk.auth.AuthClient;
import dev.realmid.sdk.auth.LoginRequest;
import dev.realmid.sdk.auth.LogoutRequest;
import dev.realmid.sdk.auth.LoginMintException;
import dev.realmid.sdk.auth.MFAVerifyRequest;
import dev.realmid.sdk.auth.RedeemRecoveryCodeRequest;
import dev.realmid.sdk.auth.RefreshHandedOverException;
import dev.realmid.sdk.passkeys.MFAPasskeyOptionsRequest;
import dev.realmid.sdk.passkeys.PasskeyCeremony;
import dev.realmid.sdk.passkeys.PasskeyLoginOptionsRequest;
import dev.realmid.sdk.session.RefreshOutcome;
import dev.realmid.sdk.auth.Session;
import dev.realmid.sdk.auth.TokenRequest;
import dev.realmid.sdk.auth.TokenResponse;
import dev.realmid.sdk.session.Detached;
import dev.realmid.sdk.session.OrgSessionModes;
import dev.realmid.sdk.session.SessionKeys;
import dev.realmid.sdk.session.SessionLocks;
import dev.realmid.sdk.session.SessionStateStore;
import dev.realmid.sdk.tokens.TokenRevokedException;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import java.io.BufferedReader;
import java.io.IOException;
import java.lang.System.Logger.Level;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Servlet filter implementing SPEC §10. Auth ingress (login/logout/refresh/
 * mfa-verify) handled here; everything else falls through to bearer
 * verification, attaching {@link Claims} as request attribute
 * {@code realmid.claims}.
 */
public class RealmFilter implements Filter {

    public static final String CLAIMS_ATTR = "realmid.claims";

    /** Grace window on a {@code requireFresh} route — gives the client time to retry the original op after MFA verify. */
    static final Duration REQUIRE_FRESH_WINDOW = Duration.ofSeconds(30);

    private final MiddlewareConfig cfg;
    private final ObjectMapper mapper;
    /** Canonical JSON (sorted map keys) for the refresh fingerprint. */
    private final ObjectMapper canon = new ObjectMapper()
            .configure(com.fasterxml.jackson.databind.SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true);

    public RealmFilter(MiddlewareConfig cfg) {
        this.cfg = cfg;
        this.mapper = new ObjectMapper();
    }

    @Override
    public void doFilter(ServletRequest req, ServletResponse res, FilterChain chain)
            throws IOException, ServletException {
        if (!(req instanceof HttpServletRequest hreq) || !(res instanceof HttpServletResponse hres)) {
            chain.doFilter(req, res);
            return;
        }
        handle(hreq, hres, chain);
    }

    /** Public entry point so non-servlet wrappers can reuse the routing logic. */
    public void handle(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws IOException, ServletException {
        // SPEC11_4_1_source (java, audit e-03): match the path the router routes on, and refuse a
        // non-canonical raw path BEFORE any exemption or rule is consulted.
        String path = GlobMatcher.requestPath(req);
        if (path == null) {
            sendError(res, 400, "invalid_path", "request path is not canonical", null);
            return;
        }
        String method = req.getMethod() == null ? "GET" : req.getMethod().toUpperCase();

        // 1. Exempt path?
        for (String pat : cfg.exemptPaths) {
            if (GlobMatcher.match(pat, path)) {
                if (chain != null) chain.doFilter(req, res);
                return;
            }
        }

        // 1a (SPEC 10.5): Origin guard on the login, refresh, MFA-verify and recovery routes. Logout is not guarded.
        if ("POST".equals(method) && (ingressMatch(req, path, "loginPath", cfg.loginPath)
                || ingressMatch(req, path, "refreshPath", cfg.refreshPath)
                || ingressMatch(req, path, "mfaVerifyPath", cfg.mfaVerifyPath)
                || (cfg.recoveryPath != null && !cfg.recoveryPath.isEmpty()
                    && ingressMatch(req, path, "recoveryPath", cfg.recoveryPath)))
                && refuseOrigin(req, res)) {
            return;
        }
        // The two opt-in passkey ceremony routes (SPEC 16.4) are Origin-guarded like the other anonymous ingress.
        boolean pkLogin = "POST".equals(method) && optIn(cfg.passkeyLoginOptionsPath) && ingressMatch(req, path, "passkeyLoginOptionsPath", cfg.passkeyLoginOptionsPath);
        boolean pkMfa = "POST".equals(method) && optIn(cfg.mfaPasskeyOptionsPath) && ingressMatch(req, path, "mfaPasskeyOptionsPath", cfg.mfaPasskeyOptionsPath);
        if ((pkLogin || pkMfa) && refuseOrigin(req, res)) return;
        if (pkLogin) { handlePasskeyLoginOptions(req, res); return; }
        if (pkMfa) { handleMfaPasskeyOptions(req, res); return; }

        // 2-5. Auth ingress.
        if ("POST".equals(method) && ingressMatch(req, path, "loginPath", cfg.loginPath)) { handleLogin(req, res); return; }
        if ("POST".equals(method) && ingressMatch(req, path, "logoutPath", cfg.logoutPath)) { handleLogout(req, res); return; }
        if ("POST".equals(method) && ingressMatch(req, path, "refreshPath", cfg.refreshPath)) { handleRefresh(req, res); return; }
        if ("POST".equals(method) && ingressMatch(req, path, "mfaVerifyPath", cfg.mfaVerifyPath)) { handleMfaVerify(req, res); return; }
        // Opt-in (SPEC 10.1 step 5a): an unset recoveryPath matches nothing, not the empty path.
        if ("POST".equals(method) && cfg.recoveryPath != null && !cfg.recoveryPath.isEmpty()
                && ingressMatch(req, path, "recoveryPath", cfg.recoveryPath)) { handleMfaRecovery(req, res); return; }

        // 6. Bearer fall-through.
        String auth = req.getHeader("Authorization");
        if (auth == null || !auth.toLowerCase().startsWith("bearer ")) {
            warnAuth(req, "missing bearer token");
            sendError(res, 401, ErrorCode.UNAUTHORIZED.wire(), "missing bearer token", null);
            return;
        }
        String token = auth.substring("bearer ".length()).trim();
        Claims claims;
        try {
            claims = cfg.realm.verify(token);
        } catch (RealmException e) {
            warnAuth(req, "verify failed: " + e.getCode().wire());
            // Verification's own key fetch is not a call made for this request: no Retry-After.
            sendError(res, 401, e.getCode().wire(), e.getMessage(), null);
            return;
        }
        // 6a (SPEC 10.1): the session check - revoked OR superseded - on the same
        // bearer, through the realm's OWN TokensClient, before the MFA check and
        // before the claims are attached. A hit is a 401, never the 412.
        try {
            cfg.realm.tokens().gateRequest(token);
        } catch (TokenRevokedException e) {
            warnAuth(req, "access token revoked");
            Map<String, Object> sib = new LinkedHashMap<>();
            sib.put("revoked", Boolean.TRUE);
            sendError(res, 401, ErrorCode.UNAUTHORIZED.wire(), "access token revoked", sib);
            return;
        }
        // MFA-protected? (SPEC §10.4)
        MFARule rule = findMfaRule(path);
        if (rule != null) {
            MfaVerdict verdict = evaluateMfaFreshness(claims, rule, cfg.mfaDefaultMaxAge);
            if (verdict != null) {
                respondMfaRequired(req, res, token, verdict);
                return;
            }
        }
        req.setAttribute(CLAIMS_ATTR, claims);
        if (chain != null) chain.doFilter(req, res);
    }

    private MFARule findMfaRule(String path) {
        for (MFARule r : cfg.mfaProtectedPaths) {
            if (GlobMatcher.matchPlaceholders(r.path(), path)) return r;
        }
        return null;
    }

    /** Source of the MFA proof — only {@code TIMESTAMP} can satisfy {@code requireFresh}. */
    private enum MfaProofSource { NONE, MARKER_FALLBACK, TIMESTAMP }

    private record MfaProof(long at, MfaProofSource source) {}

    private record MfaVerdict(MFAGateReason reason, long maxAgeSeconds) {}

    /**
     * Read MFA proof from claims, with a backward-compat fallback:
     *  - explicit {@code mfa_at} -> source {@code TIMESTAMP}.
     *  - legacy {@code amr ⊇ ["mfa"]} or {@code acr == "urn:realmid:mfa"}
     *    -> source {@code MARKER_FALLBACK}, treated as freshly minted so
     *    pre-{@code mfa_at} servers still pass {@code maxAge} gates.
     *    {@code requireFresh} still rejects it (no timestamp = no proof).
     *  - neither -> source {@code NONE}.
     */
    static MfaProof readMfaProof(Claims claims, long nowSec) {
        if (claims == null) return new MfaProof(0L, MfaProofSource.NONE);
        if (claims.mfaAt() > 0) return new MfaProof(claims.mfaAt(), MfaProofSource.TIMESTAMP);
        if (claims.hasMfa()) return new MfaProof(nowSec, MfaProofSource.MARKER_FALLBACK);
        return new MfaProof(0L, MfaProofSource.NONE);
    }

    /**
     * Evaluate whether {@code claims} carries fresh-enough MFA proof for
     * {@code rule}. Returns {@code null} when the gate passes; an
     * {@link MfaVerdict} describing the failure mode when it doesn't.
     */
    static MfaVerdict evaluateMfaFreshness(Claims claims, MFARule rule, Duration defaultMaxAge) {
        long nowSec = Instant.now().getEpochSecond();
        MfaProof proof = readMfaProof(claims, nowSec);
        long age = nowSec - proof.at();

        // requireFresh — must have an explicit mfa_at within the grace window.
        if (rule.requireFresh()) {
            if (proof.source() == MfaProofSource.TIMESTAMP && age <= REQUIRE_FRESH_WINDOW.getSeconds()) {
                return null;
            }
            return new MfaVerdict(MFAGateReason.FRESH_REQUIRED, 0L);
        }

        Duration maxAge = rule.maxAge();
        long maxAgeSec = maxAge == null ? 0L : maxAge.getSeconds();
        if (maxAgeSec <= 0) {
            // null/zero -> use the realm-default.
            maxAgeSec = defaultMaxAge == null ? 0L : defaultMaxAge.getSeconds();
        }

        // maxAge of 0 collapses to requireFresh semantics.
        if (maxAgeSec <= 0) {
            if (proof.source() == MfaProofSource.TIMESTAMP && age <= REQUIRE_FRESH_WINDOW.getSeconds()) {
                return null;
            }
            MFAGateReason reason = proof.source() == MfaProofSource.NONE
                    ? MFAGateReason.NO_MFA : MFAGateReason.STALE_MFA;
            return new MfaVerdict(reason, 0L);
        }

        if (proof.source() == MfaProofSource.NONE) {
            return new MfaVerdict(MFAGateReason.NO_MFA, maxAgeSec);
        }
        if (age > maxAgeSec) {
            return new MfaVerdict(MFAGateReason.STALE_MFA, maxAgeSec);
        }
        return null;
    }

    private void respondMfaRequired(HttpServletRequest req, HttpServletResponse res,
                                    String accessToken, MfaVerdict verdict) throws IOException {
        String challengeToken = "";
        List<String> methods = List.of("totp");
        ErrorCode code = ErrorCode.MFA_REQUIRED;
        try {
            AuthClient.MfaChallengeMint ch = cfg.realm.auth().mintMfaChallenge(accessToken);
            if (ch != null) {
                if (ch.challengeToken() != null) challengeToken = ch.challengeToken();
                if (ch.methods() != null && !ch.methods().isEmpty()) methods = ch.methods();
            }
        } catch (RuntimeException ex) {
            if (ex instanceof RealmException re && re.getCode() == ErrorCode.MFA_REGISTRATION_REQUIRED) {
                // ADR-096 D4 amendment: the caller has no confirmed factor, so the issuer refused to mint a
                // verify challenge. That refusal is the answer: relay it with its ENROLL token, never an
                // empty-token mfa_required (a code prompt nobody can pass).
                code = ErrorCode.MFA_REGISTRATION_REQUIRED;
                AuthClient.MfaChallengeMint c = re.getMfaChallenge();
                challengeToken = c.challengeToken();
                if (!c.methods().isEmpty()) methods = c.methods();
            } else if (ex instanceof RealmException re && re.getCode() == ErrorCode.MFA_REQUIRED
                    && re.getHttpStatus() == 412) {
                // A service principal: the issuer's deterministic "no challenge can be answered". Expected
                // on every request, so not a failure.
                var logger = cfg.realm.logger();
                if (logger != null && logger.isLoggable(Level.DEBUG)) {
                    logger.log(Level.DEBUG,
                            "realmid: mfa challenge mint refused (412 mfa_required); answering mfa_required without a token path={0}",
                            req.getRequestURI());
                }
            } else {
                var logger = cfg.realm.logger();
                if (logger != null && logger.isLoggable(Level.WARNING)) {
                    logger.log(Level.WARNING,
                            "realmid: mfa challenge mint failed; answering mfa_required without a token path={0} reason={1}",
                            req.getRequestURI(), ex.getMessage());
                }
            }
        }
        Map<String, Object> sib = new LinkedHashMap<>();
        sib.put("mfa_challenge_token", challengeToken);
        sib.put("methods", methods);
        sib.put("max_age_seconds", verdict.maxAgeSeconds());
        sib.put("reason", verdict.reason().wire());
        sendError(res, 412, code.wire(),
                code == ErrorCode.MFA_REGISTRATION_REQUIRED ? "mfa registration required" : "MFA required for this resource", sib);
    }

    private void handleLogin(HttpServletRequest req, HttpServletResponse res) throws IOException {
        Map<String, Object> body = readJson(req);
        if (refuseClientClaims(body, res)) return;
        String method = String.valueOf(body.getOrDefault("method", "firebase"));
        String providerToken = String.valueOf(body.getOrDefault("provider_token",
                body.getOrDefault("providerToken", "")));
        try {
            LoginRequest lr = new LoginRequest(method, providerToken, null);
            if ("passkey".equals(method)) {
                // SPEC 16.4: dispatches to passkeyLogin through the same login path.
                JsonNode cred = bodyNode(req, "credential");
                lr = LoginRequest.passkey(stringField(body, "ceremonyId", "ceremony_id"), cred)
                        .withTenantId(stringField(body, "tenantId", "tenant_id"));
            }
            Session s = cfg.realm.auth().login(lr);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("access_token", s.accessToken());
            out.put("expires_in", s.expiresIn());
            out.put("user", s.user());
            out.put("tenants", s.tenants());
            out.put("org_session_mode", orgSessionMode(s.accessToken()));
            passkeyResponseFields(out, s);
            notOpenedResponseField(out, s);
            deliverRefresh(res, out, s.refreshToken());
            sendJson(res, 200, out);
        } catch (RealmException e) {
            if (e.getCode() == ErrorCode.MFA_REQUIRED) {
                Map<String, Object> out = new LinkedHashMap<>();
                out.put("status", "mfa_required");
                out.put("mfa_challenge_token", e.getDetails().get("mfa_challenge_token"));
                Object methods = e.getDetails().get("methods");
                if (methods == null) methods = e.getDetails().get("mfa_methods");
                out.put("methods", methods);
                sendJson(res, 200, out);
                return;
            }
            relayRetryAfter(res, e);
            sendError(res, relayStatus(e),
                    e.getCode().wire(), e.getMessage(), e.getDetails());
        }
    }

    /**
     * The realm's org-session mode as the browser-facing body reports it
     * (SPEC 6.7.3): read through the discovery cache for the realm the token's
     * {@code iss} names; {@code concurrent} when it cannot be read.
     */
    private String orgSessionMode(String accessToken) {
        try {
            SessionKeys.Peek p = SessionKeys.peek(accessToken);
            String m = cfg.realm.orgSessionModes().mode(p == null ? null : p.iss());
            return OrgSessionModes.EXCLUSIVE.equals(m) ? OrgSessionModes.EXCLUSIVE : OrgSessionModes.CONCURRENT;
        } catch (RuntimeException e) {
            return OrgSessionModes.CONCURRENT;
        }
    }

    private void handleLogout(HttpServletRequest req, HttpServletResponse res) throws IOException {
        // SPEC 10.1 step 3a. The ISSUER names the session to revoke (the logout
        // response's sid / revoked_sids), keyed by the refresh-token holder; the
        // bearer is only a fallback and only if it verifies UNEXPIRED. Logout
        // never 401s.
        List<String> candidates = readRefreshCandidates(req);
        Map<String, Object> lb = readJson(req);
        // "Log out everywhere": only a JSON boolean true asks for it (SPEC 10.1 step 3).
        boolean all = Boolean.TRUE.equals(lb.get("all"));
        if (cfg.tokenDelivery == TokenDelivery.BODY) {
            Object br = lb.get("refresh_token");
            if (br == null) br = lb.get("refreshToken");
            if (br instanceof String s && !s.isEmpty()) candidates = List.of(s);
        }
        String bearer = bearerOrNull(req);
        // Revoke EVERY candidate, not just the first. During a cookieDomain
        // migration the browser holds two, and revoking only the one the old
        // first-match read returned left a live session behind a cookie the
        // user could neither see nor clear.
        for (String refresh : candidates) {
            try {
                cfg.realm.auth().logout(new LogoutRequest(refresh, null, bearer, all));
            } catch (RuntimeException ignored) { /* best effort; logout() already tried the bearer fallback */ }
        }
        if (candidates.isEmpty()) cfg.realm.auth().revokeByVerifiedBearer(bearer);
        if (cfg.tokenDelivery == TokenDelivery.COOKIE) clearRefreshCookie(res);
        sendJson(res, 200, Map.of("status", "ok"));
    }

    private static String bearerOrNull(HttpServletRequest req) {
        String auth = req.getHeader("Authorization");
        if (auth == null || !auth.toLowerCase().startsWith("bearer ")) return null;
        String t = auth.substring("bearer ".length()).trim();
        return t.isEmpty() ? null : t;
    }

    // ---- refresh single-flight (SPEC 10.1 step 4a / 4b) ----

    private static final Duration LOCK_TTL = Duration.ofSeconds(15); // mint bound (10 s) + 5 s: the bound starts after acquire + a reload read
    private static final Duration RESULT_TTL = Duration.ofSeconds(5);
    private static final long MINT_BOUND_SECONDS = 10;
    private static final String MFA_FINGERPRINT = "mfa-verify";

    /** SPEC 10.1 step 4a: the fingerprint is the tenant alone; a request carries no custom claims (step 4). */
    private String fingerprint(String tenantId) {
        return tenantId + "|";
    }

    /**
     * SPEC10_1_4_no_client_claims: login (step 2), refresh (4), MFA verify (5) and recovery (5a)
     * refuse a body naming custom claims, any value; answered before the issuer call and the lock.
     */
    private boolean refuseClientClaims(Map<String, Object> body, HttpServletResponse res) throws IOException {
        if (!body.containsKey("custom_claims") && !body.containsKey("customClaims")) return false;
        sendError(res, 400, "custom_claims_not_accepted",
                "custom claims are set by the server's customClaims handler, not by the client", null);
        return true;
    }

    private void handleRefresh(HttpServletRequest req, HttpServletResponse res) throws IOException {
        List<String> candidates = readRefreshCandidates(req);
        Map<String, Object> body = readJson(req);
        // SPEC 10.1 step 4 (audit e-01): a client never names custom claims, any value. Refused
        // before the lock and the issuer call, so the refresh token is not consumed.
        if (refuseClientClaims(body, res)) return;
        if (cfg.tokenDelivery == TokenDelivery.BODY) {
            Object br = body.get("refresh_token");
            if (br == null) br = body.get("refreshToken");
            if (br instanceof String s && !s.isEmpty()) candidates = List.of(s);
        }
        String refresh = candidates.isEmpty() ? null : candidates.get(0);
        if (refresh == null || refresh.isEmpty()) {
            sendError(res, 401, ErrorCode.UNAUTHORIZED.wire(), "refresh token missing", null);
            return;
        }
        Object tenantObj = body.get("tenant_id");
        if (tenantObj == null) tenantObj = body.get("tenantId");
        if (tenantObj == null || String.valueOf(tenantObj).isEmpty()) {
            sendError(res, 400, ErrorCode.TENANT_REQUIRED.wire(), "tenant_id required", null);
            return;
        }
        String tenantId = String.valueOf(tenantObj);
        String fp = fingerprint(tenantId);
        String lockKey = SessionKeys.lockKey(refresh);
        String outKey = SessionKeys.outcomeKey(refresh);
        SessionStateStore store = cfg.realm.sessionStore();

        SessionStateStore.RefreshLock lock;
        try {
            lock = SessionLocks.tryOnce(store, lockKey); // detached; its release is too
        } catch (RuntimeException e) {
            // Minting unlocked is the bug this step removes.
            sendError(res, 503, ErrorCode.SERVER_ERROR.wire(), "session store unavailable", null);
            return;
        }
        if (!lock.acquired()) {
            RefreshOutcome o = awaitOutcome(store, outKey);
            if (o == null) {
                sendError(res, 503, ErrorCode.SERVER_ERROR.wire(), "refresh in progress", null);
                return;
            }
            respondToOutcome(res, o, fp);
            return;
        }
        try {
            // A request that lost the previous winner's response (a reload) is
            // served the stored outcome, not a second mint of a spent token.
            RefreshOutcome prior;
            try {
                prior = readOutcomeOrThrow(store, outKey);
            } catch (IOException | RuntimeException e) {
                // Could not find out whether a previous winner already rotated: minting could
                // re-present a spent token (a reuse, which revokes the session). Fail closed.
                warnAuth(req, "refresh outcome unreadable: " + e.getMessage());
                sendError(res, 503, ErrorCode.SERVER_ERROR.wire(), "session store unavailable", null);
                return;
            }
            if (prior != null) {
                respondToOutcome(res, prior, fp);
                return;
            }
            RefreshOutcome o = mintBounded(candidates, tenantId, fp);
            try {
                // Detached from the request thread: a hang-up must not drop the outcome of a
                // rotation that already happened (Go: a fresh context).
                Detached.run(() -> store.putRefreshResult(outKey, o.encode(mapper), RESULT_TTL),
                        SessionLocks.STORE_TIMEOUT);
            } catch (RuntimeException | java.util.concurrent.TimeoutException e) {
                warnAuth(req, "refresh outcome not stored: " + e.getMessage());
            }
            // SPEC 4b: only a ROTATING refresh refuses the session's older tokens.
            if (o.rotated()) cfg.realm.tokens().recordRefresh(o.accessToken());
            respond(res, o);
        } finally {
            try {
                lock.release().run();
            } catch (RuntimeException ignored) { /* the TTL frees it */ }
        }
    }

    /**
     * Runs the candidate loop ON THE REQUEST THREAD under one 10 s budget: the partner's hooks
     * keep their thread-locals, MDC and request scope, while every issuer call inside is detached
     * (a hang-up must not abandon a rotation in flight). A hook cannot be cancelled, so the budget
     * is checked before each issuer call.
     */
    private RefreshOutcome mintBounded(List<String> candidates, String tenantId, String fp) {
        try {
            return Detached.bounded(Duration.ofSeconds(MINT_BOUND_SECONDS), () -> mint(candidates, tenantId, fp));
        } catch (RuntimeException e) {
            return RefreshOutcome.error(fp, 500, ErrorCode.SERVER_ERROR.wire(), String.valueOf(e.getMessage()), null);
        }
    }

    private RefreshOutcome mint(List<String> candidates, String tenantId, String fp) {
        // Try each candidate until one mints. With the ordinary single cookie
        // this is exactly the old behaviour, including which error surfaces;
        // with a shadowed jar it is the difference between a working session
        // and a permanent, unrecoverable logout. The FIRST failure is what we
        // report, so no partner's error handling changes shape.
        TokenResponse t = null;
        String minted = null;
        RealmException firstErr = null;
        for (String candidate : candidates) {
            try {
                t = cfg.realm.auth().tokenUnlocked(new TokenRequest(candidate, tenantId, null, null));
                minted = candidate;
                break;
            } catch (RealmException e) {
                if (firstErr == null) firstErr = e;
            }
        }
        if (t == null) {
            RealmException e = firstErr;
            return RefreshOutcome.error(fp, relayStatus(e),
                    e.getCode().wire(), e.getMessage(), e.getDetails()).withRetryAfter(retryAfterSeconds(e));
        }
        // The derived claims (ADR-102 product_roles, ADR-097 scope) are resolved
        // PER MINT, and a REFRESH IS A MINT. A handler failure REFUSES the
        // refresh: minting without the claim hands back a token every gate reads
        // as "denied".
        try {
            t = cfg.realm.auth().enrichRefreshMint(t, tenantId);
        } catch (RefreshHandedOverException e) {
            // SPEC4_2_rotate_handover rule 5: the first mint rotated the token, so the stored
            // outcome carries the rotated session and the response hands it to the browser.
            // A 401 cause is answered as 503 server_error (example: second mint 401 refresh_invalid).
            String carriedCode = e.getHttpStatus() == 401 ? ErrorCode.SERVER_ERROR.wire() : e.getCode().wire();
            return RefreshOutcome.errorCarrying(fp, carriedStatus(e), carriedCode, e.getMessage(),
                    e.getDetails(), e.accessToken(), e.refreshToken(), minted).withRetryAfter(retryAfterSeconds(e));
        } catch (RealmException e) {
            return RefreshOutcome.error(fp, relayStatus(e),
                    e.getCode().wire(), e.getMessage(), e.getDetails()).withRetryAfter(retryAfterSeconds(e));
        } catch (RuntimeException e) {
            // ProductRolesException / ScopesException are deliberately NOT
            // RealmExceptions, so they surface as a server_error.
            return RefreshOutcome.error(fp, 500, ErrorCode.SERVER_ERROR.wire(), e.getMessage(), null);
        }
        return RefreshOutcome.success(fp, t, minted);
    }

    /** A read that can fail: null is "none stored", an exception is "could not find out". */
    private RefreshOutcome readOutcomeOrThrow(SessionStateStore store, String outKey) throws IOException {
        java.util.Optional<byte[]> b;
        try {
            b = Detached.call(() -> store.getRefreshResult(outKey), SessionLocks.STORE_TIMEOUT);
        } catch (java.util.concurrent.TimeoutException e) {
            throw new IOException("session store read timed out", e);
        }
        return b.isPresent() ? RefreshOutcome.decode(mapper, b.get()) : null;
    }

    /** For a loser, which never mints: a read error just keeps polling. */
    private RefreshOutcome readOutcome(SessionStateStore store, String outKey) {
        try {
            return readOutcomeOrThrow(store, outKey);
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    /** Polls the winner's outcome every cfg.refreshPollMillis, at most cfg.refreshPollTries times. */
    private RefreshOutcome awaitOutcome(SessionStateStore store, String outKey) {
        for (int i = 0; i < cfg.refreshPollTries; i++) {
            RefreshOutcome o = readOutcome(store, outKey);
            if (o != null) return o;
            try {
                Thread.sleep(cfg.refreshPollMillis);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return null;
            }
        }
        return readOutcome(store, outKey);
    }

    /** Same fingerprint: the winner's response. Different: its error, or a 503 retry carrying its rotated token. */
    private void respondToOutcome(HttpServletResponse res, RefreshOutcome o, String myFp) throws IOException {
        if (!o.carriesSession() && (!o.ok() || myFp.equals(o.fp()))) {
            respond(res, o);
            return;
        }
        if (o.carriesSession() && myFp.equals(o.fp())) {
            respond(res, o);
            return;
        }
        // The loser does NOT mint: it hands over the winner's rotated token (the
        // SAME Set-Cookie / body token the winner's response carries, so response
        // order cannot matter) and asks the client to retry with it.
        Map<String, Object> sib = new LinkedHashMap<>();
        sib.put("retry", Boolean.TRUE);
        if (cfg.tokenDelivery == TokenDelivery.BODY) {
            if (o.refreshToken() != null) sib.put("refresh_token", o.refreshToken());
        } else if (o.refreshToken() != null && !o.refreshToken().isEmpty()) {
            setRefreshCookie(res, o.refreshToken());
        }
        sendError(res, 503, ErrorCode.SERVER_ERROR.wire(), "refresh superseded, retry", sib);
    }

    private void respond(HttpServletResponse res, RefreshOutcome o) throws IOException {
        if (!o.ok() && o.retryAfterSeconds() > 0) res.setHeader("Retry-After", Long.toString(o.retryAfterSeconds()));
        if (o.carriesSession()) {
            // SPEC4_2_rotate_handover rule 5: answer the error AND hand over the rotated token,
            // exactly as the step 4a 503 retry does (cookie, or refresh_token in the body).
            Map<String, Object> sib = new LinkedHashMap<>();
            if (o.details() != null) sib.putAll(o.details());
            // SPEC.md:1447-1449: the carried 503 body says retry: true.
            if (o.status() == 503) sib.put("retry", Boolean.TRUE);
            if (cfg.tokenDelivery == TokenDelivery.BODY) {
                sib.put("refresh_token", o.refreshToken());
            } else {
                setRefreshCookie(res, o.refreshToken());
            }
            sendError(res, o.status(), o.code(), o.message(), sib);
            return;
        }
        if (!o.ok()) {
            sendError(res, o.status(), o.code(), o.message(), o.details());
            return;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("access_token", o.accessToken());
        out.put("expires_in", o.expiresIn());
        out.put("tenant_id", o.tenantId());
        out.put("role", o.role());
        out.put("org_session_mode", orgSessionMode(o.accessToken()));
        deliverRefresh(res, out, o.refreshToken());
        sendJson(res, 200, out);
    }

    // ---- MFA verify / recovery redeem under the refresh lock (SPEC 10.1 steps 5, 5a) ----

    private void handleMfaVerify(HttpServletRequest req, HttpServletResponse res) throws IOException {
        handleMfaLocked(req, res, false);
    }

    /** Step 5a: the recovery-code twin of {@link #handleMfaVerify}; mounted only when recoveryPath is set. */
    private void handleMfaRecovery(HttpServletRequest req, HttpServletResponse res) throws IOException {
        handleMfaLocked(req, res, true);
    }

    /**
     * The issuer's MFA verify and recovery redeem both ROTATE the session's refresh token, so both
     * take the same per-session lock as refresh and store their outcome the same way (a redeem that
     * lost a race to a refresh would be a reuse, and reuse revokes the session).
     *
     * <p>The direct {@code AuthClient} call is made WITHOUT {@code refreshToken}: this handler
     * already holds the lock and the lock is not re-entrant (SPEC 4.3).
     */
    private void handleMfaLocked(HttpServletRequest req, HttpServletResponse res, boolean recovery) throws IOException {
        Map<String, Object> body = readJson(req);
        if (refuseClientClaims(body, res)) return;
        Object ct = body.get("challenge_token");
        if (ct == null && recovery) ct = body.get("mfa_challenge_token");
        if (ct == null) ct = body.get("challengeToken");
        String challenge = ct == null ? "" : String.valueOf(ct);
        String code = String.valueOf(body.getOrDefault("code", ""));
        // SPEC 16.4: forward ceremonyId + credential (opaque JSON); an empty code is dropped when a credential is present.
        final String ceremonyId = stringField(body, "ceremonyId", "ceremony_id");
        final JsonNode credential = recovery ? null : bodyNode(req, "credential");
        final String bodyMethod = body.get("method") instanceof String m && !m.isEmpty() && credential != null ? m : null;
        final boolean emailCodes = !recovery && Boolean.TRUE.equals(body.get("emailRecoveryCodes"));
        List<String> candidates = readRefreshCandidates(req);
        if (cfg.tokenDelivery == TokenDelivery.BODY) {
            Object br = body.get("refresh_token");
            if (br == null) br = body.get("refreshToken");
            if (br instanceof String s && !s.isEmpty()) candidates = List.of(s);
        }
        // The END USER's IP, so the issuer's per-IP limiter does not bucket every user as this server.
        final String ip = cfg.clientIp != null ? cfg.clientIp.apply(req) : req.getRemoteAddr();
        SessionStateStore store = cfg.realm.sessionStore();
        Runnable release = null;
        String first = candidates.isEmpty() ? null : candidates.get(0);
        if (first != null) {
            // It never adopts a refresh outcome (its challenge is single-use and not yet
            // consumed): it waits for the LOCK, then calls the issuer.
            try {
                release = SessionLocks.acquire(store, first, cfg.refreshPollMillis, cfg.refreshPollTries);
            } catch (RealmException e) {
                sendError(res, 503, ErrorCode.SERVER_ERROR.wire(), e.getMessage(), null);
                return;
            }
        }
        try {
            Session s;
            try {
                // The issuer call rotates the refresh token: it runs detached from the request
                // thread (a hang-up must not abandon it before the outcome is stored), under the
                // same 10 s budget as refresh. Partner hooks still run on this thread.
                s = Detached.bounded(Duration.ofSeconds(MINT_BOUND_SECONDS), () -> recovery
                        ? cfg.realm.auth().redeemRecoveryCode(RedeemRecoveryCodeRequest.of(challenge, code).withOnBehalfOfIp(ip))
                        : cfg.realm.auth().mfaVerify(MFAVerifyRequest.of(challenge, credential != null ? null : code)
                                .withMethod(bodyMethod).withCeremonyId(ceremonyId).withCredential(credential)
                                .withEmailRecoveryCodes(emailCodes).withOnBehalfOfIp(ip)));
            } catch (LoginMintException | dev.realmid.sdk.DirectorySignInRequiredException e) {
                // The issuer rotated, then the derived-claims mint failed: the rotation already
                // happened, so a waiting refresh must adopt the new token, and the client keeps it.
                Session minted = e instanceof LoginMintException m
                        ? m.session() : ((dev.realmid.sdk.DirectorySignInRequiredException) e).session();
                String rotated = minted == null ? null : minted.refreshToken();
                Map<String, Object> extra = null;
                if (first != null && rotated != null && !rotated.isEmpty()) {
                    storeMfaOutcome(req, store, first, rotated);
                    if (cfg.tokenDelivery == TokenDelivery.BODY) {
                        extra = new LinkedHashMap<>();
                        extra.put("refresh_token", rotated);
                    } else {
                        setRefreshCookie(res, rotated);
                    }
                }
                Throwable cause = e instanceof LoginMintException ? e.getCause() : e;
                if (cause instanceof RealmException re) {
                    relayRetryAfter(res, re);
                    // The refusal's three fields ride beside a rotated token (SPEC 18.3).
                    if (extra != null && re instanceof dev.realmid.sdk.DirectorySignInRequiredException) {
                        re.getDetails().forEach(extra::putIfAbsent);
                    }
                    sendError(res, relayStatus(re), re.getCode().wire(), re.getMessage(),
                            extra != null ? extra : re.getDetails());
                    return;
                }
                throw e;
            }
            if (first != null && s.refreshToken() != null && !s.refreshToken().isEmpty()) {
                // A refresh loser waiting on this key takes the different-fingerprint branch and
                // is handed the rotated token.
                storeMfaOutcome(req, store, first, s.refreshToken());
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("access_token", s.accessToken());
            out.put("expires_in", s.expiresIn());
            out.put("user", s.user());
            out.put("tenants", s.tenants());
            out.put("org_session_mode", orgSessionMode(s.accessToken()));
            if (recovery) out.put("reenroll_required", s.reenrollRequired());
            else passkeyResponseFields(out, s);
            notOpenedResponseField(out, s);
            deliverRefresh(res, out, s.refreshToken());
            sendJson(res, 200, out);
        } catch (RealmException e) {
            relayRetryAfter(res, e);
            sendError(res, relayStatus(e),
                    e.getCode().wire(), e.getMessage(), e.getDetails());
        } finally {
            if (release != null) release.run();
        }
    }

    private void storeMfaOutcome(HttpServletRequest req, SessionStateStore store, String current, String rotated) {
        if (!SessionLocks.storeMfaOutcome(store, mapper, current, rotated)) {
            warnAuth(req, "mfa outcome not stored");
        }
    }

    // ---- delivery helpers ----

    private void deliverRefresh(HttpServletResponse res, Map<String, Object> body, String refresh) {
        if (refresh == null) return;
        if (cfg.tokenDelivery == TokenDelivery.BODY) {
            body.put("refresh_token", refresh);
        } else {
            setRefreshCookie(res, refresh);
        }
    }

    private void setRefreshCookie(HttpServletResponse res, String value) {
        // Evict any twin at another scope before writing the live value.
        // Reading every candidate keeps a stranded browser working; this is
        // what actually cleans up, so the jar converges to one cookie.
        evictShadowRefreshCookies(res);
        StringBuilder sb = new StringBuilder();
        sb.append(cfg.cookieName).append('=').append(value);
        sb.append("; HttpOnly; Path=/");
        if (cfg.cookieSameSite != null) sb.append("; SameSite=").append(cfg.cookieSameSite);
        if (cfg.cookieSecure) sb.append("; Secure");
        if (cfg.cookieDomain != null) sb.append("; Domain=").append(cfg.cookieDomain);
        res.addHeader("Set-Cookie", sb.toString());
    }

    private void clearRefreshCookie(HttpServletResponse res) {
        // Logout must clear EVERY scope. Clearing only the configured one is
        // why signing out and back in did not recover a stranded browser: the
        // shadow cookie survived and went straight back to winning the read.
        evictShadowRefreshCookies(res);
        StringBuilder sb = new StringBuilder();
        sb.append(cfg.cookieName).append("=; HttpOnly; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT");
        if (cfg.cookieSameSite != null) sb.append("; SameSite=").append(cfg.cookieSameSite);
        if (cfg.cookieSecure) sb.append("; Secure");
        if (cfg.cookieDomain != null) sb.append("; Domain=").append(cfg.cookieDomain);
        res.addHeader("Set-Cookie", sb.toString());
    }

    /**
     * Expires the refresh cookie at every scope this deployment is NOT
     * currently writing to.
     *
     * <p>Setting cookieDomain always evicts the host-only twin: that is the
     * common migration (the default is host-only) and the one scope we can
     * name without being told. The reverse — tightening or removing a domain —
     * is not discoverable, because the wider cookie is invisible to a config
     * that no longer writes it; that is what cookieDomainMigrateFrom is for.
     */
    private void evictShadowRefreshCookies(HttpServletResponse res) {
        List<String> scopes = new ArrayList<>();
        if (cfg.cookieDomain != null) scopes.add(""); // the host-only twin
        scopes.addAll(cfg.cookieDomainMigrateFrom);
        for (String d : scopes) {
            // Compare with the leading dot trimmed: ".example.com" and
            // "example.com" are the SAME scope (the dot has been meaningless
            // since RFC 6265 superseded RFC 2109). A raw compare would let a
            // partner who spelled the two settings differently delete their own
            // live cookie on every write — the same self-inflicted logout this
            // change exists to fix.
            if (sameScope(d, cfg.cookieDomain)) continue;
            StringBuilder sb = new StringBuilder();
            sb.append(cfg.cookieName)
              .append("=; HttpOnly; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT");
            if (cfg.cookieSameSite != null) sb.append("; SameSite=").append(cfg.cookieSameSite);
            if (cfg.cookieSecure) sb.append("; Secure");
            if (!d.isEmpty()) sb.append("; Domain=").append(d);
            res.addHeader("Set-Cookie", sb.toString());
        }
    }

    private static boolean sameScope(String a, String b) {
        String x = a == null ? "" : (a.startsWith(".") ? a.substring(1) : a);
        String y = b == null ? "" : (b.startsWith(".") ? b.substring(1) : b);
        return x.equals(y);
    }

    /**
     * Caps how many same-named cookies we will try in one request. A browser
     * can legitimately hold two (host-only + domain-scoped) during a
     * cookieDomain migration; more than that is a stuffed jar, and an uncapped
     * loop would let anyone amplify one request into N issuer calls.
     */
    private static final int MAX_REFRESH_CANDIDATES = 3;

    /**
     * Returns EVERY candidate refresh token on the request, in the order the
     * browser sent them, deduplicated and capped.
     *
     * <p>Why a list and not a value: two cookies of the same name at different
     * scopes are distinct jar entries, and RFC 6265 §5.4 orders the Cookie
     * header by path length then by CREATION time — so with both at Path=/ the
     * OLDER one arrives first. Returning that first match (as this method used
     * to) permanently pins the filter to the stale token: rotation only ever
     * updates one of the two, and the frozen one keeps winning the read.
     *
     * <p>Trying each candidate is safe against this issuer: an unrecognised
     * refresh hash resolves to nothing and comes back 401 refresh_invalid —
     * there is no reuse detection that revokes the session family on replay
     * (verified 2026-07-28). If that ever changes this becomes actively
     * dangerous and must be revisited.
     */
    private List<String> readRefreshCandidates(HttpServletRequest req) {
        if (cfg.tokenDelivery != TokenDelivery.COOKIE) {
            return List.of(); // body delivery handled in handleRefresh
        }
        Cookie[] cookies = req.getCookies();
        if (cookies == null) return List.of();
        List<String> out = new ArrayList<>(MAX_REFRESH_CANDIDATES);
        for (Cookie c : cookies) {
            if (!cfg.cookieName.equals(c.getName())) continue;
            String v = c.getValue();
            if (v == null || v.isEmpty() || out.contains(v)) continue;
            out.add(v);
            if (out.size() == MAX_REFRESH_CANDIDATES) break;
        }
        return out;
    }

    private String readRefresh(HttpServletRequest req) {
        List<String> all = readRefreshCandidates(req);
        return all.isEmpty() ? null : all.get(0);
    }

    /** Opt-in: an unset path matches nothing, not the empty path. */
    private static boolean optIn(String path) { return path != null && !path.isEmpty(); }

    private static final String BODY_TREE_ATTR = "dev.realmid.sdk.middleware.bodyTree";

    /** One top-level key of the body {@link #readJson} parsed, as JSON; null when absent or JSON null. */
    private static JsonNode bodyNode(HttpServletRequest req, String key) {
        Object t = req.getAttribute(BODY_TREE_ATTR);
        if (!(t instanceof JsonNode tree)) return null;
        JsonNode v = tree.get(key);
        return v == null || v.isNull() ? null : v;
    }

    private static String stringField(Map<String, Object> body, String... keys) {
        for (String k : keys) {
            if (body.get(k) instanceof String s && !s.isEmpty()) return s;
        }
        return "";
    }

    /** SPEC 16.4: the passkey-specific answers on a login or MFA-verify body, only when present. */
    private static void passkeyResponseFields(Map<String, Object> out, Session s) {
        if (s.recoveryCodes() != null && !s.recoveryCodes().isEmpty()) out.put("recovery_codes", s.recoveryCodes());
        if (s.recoveryCodesEmailed() != null) out.put("recovery_codes_emailed", s.recoveryCodesEmailed());
        if (s.passkeyReenrolSuggested()) out.put("passkey_reenrol_suggested", true);
    }

    /** SPEC 18.4: not_opened is handed on to the browser; nothing when nothing was refused. */
    private static void notOpenedResponseField(Map<String, Object> out, Session s) {
        if (!s.notOpened().isEmpty()) out.put("not_opened", s.notOpened());
    }

    /** The BFF-to-browser camelCase shape of a passkey ceremony (SPEC 16.4); publicKey is not re-cased. */
    private static Map<String, Object> ceremonyBody(PasskeyCeremony c) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ceremonyId", c.ceremonyId());
        out.put("publicKey", c.publicKey());
        out.put("expiresAt", c.expiresAt() == null ? null : c.expiresAt().toString());
        if (c.mfaChallengeToken() != null && !c.mfaChallengeToken().isEmpty()) out.put("mfaChallengeToken", c.mfaChallengeToken());
        return out;
    }

    private String endUserIp(HttpServletRequest req) {
        return cfg.clientIp != null ? cfg.clientIp.apply(req) : req.getRemoteAddr();
    }

    /** Serves passkeyLoginOptionsPath: anonymous, forwards the end user's IP. */
    private void handlePasskeyLoginOptions(HttpServletRequest req, HttpServletResponse res) throws IOException {
        Map<String, Object> body = readJson(req);
        try {
            PasskeyCeremony c = cfg.realm.auth().passkeyLoginOptions(PasskeyLoginOptionsRequest.of()
                    .withTenantId(stringField(body, "tenantId", "tenant_id")).withOnBehalfOfIp(endUserIp(req)));
            sendJson(res, 200, ceremonyBody(c));
        } catch (RealmException e) {
            relayRetryAfter(res, e);
            sendError(res, relayStatus(e), e.getCode().wire(), e.getMessage(), e.getDetails());
        }
    }

    /** Serves mfaPasskeyOptionsPath: authorised by the challenge token in the body. */
    private void handleMfaPasskeyOptions(HttpServletRequest req, HttpServletResponse res) throws IOException {
        Map<String, Object> body = readJson(req);
        try {
            PasskeyCeremony c = cfg.realm.auth().mfaPasskeyOptions(MFAPasskeyOptionsRequest
                    .of(stringField(body, "challengeToken", "challenge_token", "mfa_challenge_token"))
                    .withOnBehalfOfIp(endUserIp(req)));
            sendJson(res, 200, ceremonyBody(c));
        } catch (RealmException e) {
            relayRetryAfter(res, e);
            sendError(res, relayStatus(e), e.getCode().wire(), e.getMessage(), e.getDetails());
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> readJson(HttpServletRequest req) throws IOException {
        BufferedReader r = req.getReader();
        if (r == null) return new LinkedHashMap<>();
        StringBuilder sb = new StringBuilder();
        char[] buf = new char[1024];
        int n;
        while ((n = r.read(buf)) >= 0) sb.append(buf, 0, n);
        if (sb.length() == 0) return new LinkedHashMap<>();
        try {
            JsonNode node = mapper.readTree(sb.toString());
            if (node == null || !node.isObject()) return new LinkedHashMap<>();
            // Kept so an opaque WebAuthn `credential` reaches the issuer as parsed JSON, not re-typed through a Map.
            req.setAttribute(BODY_TREE_ATTR, node);
            return mapper.convertValue(node, Map.class);
        } catch (IOException e) {
            return new LinkedHashMap<>();
        }
    }

    private void sendJson(HttpServletResponse res, int status, Object body) throws IOException {
        res.setStatus(status);
        res.setContentType("application/json; charset=utf-8");
        byte[] out = mapper.writeValueAsBytes(body);
        res.setContentLength(out.length);
        res.getOutputStream().write(out);
    }

    /**
     * The status shown to the SPA for an issuer refusal: the issuer's own (500
     * when none), except {@code escort_suspended} (403 upstream = the BFF's own
     * escort account is disabled), which becomes 503 so the SPA reads a service
     * problem rather than its own user being refused (ADR-104 R-d). Mirrors
     * sdk/go {@code relayStatus}. {@code user_suspended} is relayed as-is and
     * never tears the session down.
     */
    /** SPEC4_2_carry_all rule 2: a carried failure never answers 401; no issuer status means 503. */
    private static int carriedStatus(RealmException e) {
        if (e.getCode() == ErrorCode.ESCORT_SUSPENDED) return 503;
        int st = e.getHttpStatus();
        return st <= 0 || st == 401 ? 503 : st;
    }

    private static int relayStatus(RealmException e) {
        if (e.getCode() == ErrorCode.ESCORT_SUSPENDED) return 503;
        return e.getHttpStatus() > 0 ? e.getHttpStatus() : 500;
    }

    private static long retryAfterSeconds(RealmException e) {
        return e.getRetryAfter().map(java.time.Duration::toSeconds).orElse(0L);
    }

    /** The issuer's {@code Retry-After} (whole seconds) goes to the browser; an error with none produces no header. */
    private static void relayRetryAfter(HttpServletResponse res, RealmException e) {
        e.getRetryAfter().ifPresent(d -> res.setHeader("Retry-After", Long.toString(d.toSeconds())));
    }

    private void sendError(HttpServletResponse res, int status, String code, String msg, Map<String, Object> sib) throws IOException {
        Map<String, Object> body = new LinkedHashMap<>();
        Map<String, Object> err = new LinkedHashMap<>();
        err.put("code", code);
        err.put("message", msg);
        body.put("error", err);
        if (sib != null) {
            for (Map.Entry<String, Object> e : sib.entrySet()) {
                if ("error".equals(e.getKey())) continue;
                body.put(e.getKey(), e.getValue());
            }
        }
        sendJson(res, status, body);
    }

    /** SPEC 10.5 Origin guard: writes the refusal and returns true when the request must not proceed. */
    private boolean refuseOrigin(HttpServletRequest req, HttpServletResponse res) throws IOException {
        OriginEnforcement mode = cfg.originEnforcement;
        if (mode == OriginEnforcement.OFF) return false;
        var logger = cfg.realm.logger();
        if (mode == OriginEnforcement.AUTO) {
            try {
                if (!"required".equals(cfg.realm.info().originEnforcement())) return false;
            } catch (RuntimeException e) {
                // AUTO fails open on a discovery error rather than bricking login on an outage.
                if (logger != null && logger.isLoggable(Level.WARNING)) {
                    logger.log(Level.WARNING, "origin policy unreadable; not enforcing: " + e.getMessage());
                }
                return false;
            }
        }
        String origin = req.getHeader("Origin");
        if (origin == null || origin.trim().isEmpty()) {
            sendError(res, 403, "missing_origin", "Origin header required", null);
            return true;
        }
        boolean ok;
        try {
            ok = cfg.realm.origins().validate(cfg.realm.realmId(), origin.trim());
        } catch (RuntimeException e) {
            if (logger != null && logger.isLoggable(Level.WARNING)) {
                logger.log(Level.WARNING, "origin allowlist unreadable: " + e.getMessage());
            }
            sendError(res, 502, "server_error", "origin allowlist unavailable", null);
            return true;
        }
        if (ok) return false;
        sendError(res, 403, "realm_origin_mismatch", "Origin not allowed for this realm", null);
        return true;
    }

    /** SPEC11_4_1_ingress: an ingress route matches the context-relative servlet path only. */
    private boolean ingressMatch(HttpServletRequest req, String path, String name, String configured) {
        return configured != null && path.equals(configured);
    }

    private void warnAuth(HttpServletRequest req, String msg) {
        var logger = cfg.realm.logger();
        if (logger != null && logger.isLoggable(Level.WARNING)) {
            logger.log(Level.WARNING, "realmid: middleware auth fail path={0} reason={1}",
                    req.getRequestURI(), msg);
        }
    }

    static byte[] toBytes(String s) {
        return s == null ? new byte[0] : s.getBytes(StandardCharsets.UTF_8);
    }

    /** Force-pull Logging so the import isn't dead in some builds. */
    @SuppressWarnings("unused")
    private static final Object KEEP_LOGGING_REF = Logging.NOOP;
}
