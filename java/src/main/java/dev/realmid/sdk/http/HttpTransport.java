package dev.realmid.sdk.http;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.realmid.sdk.ActorRequiredException;
import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.Logging;
import dev.realmid.sdk.RealmException;
import dev.realmid.sdk.platformtoken.PlatformTokenManager;

import java.io.IOException;
import java.lang.System.Logger;
import java.lang.System.Logger.Level;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Internal HTTP wrapper. Auto-attaches Authorization (the platform token), Content-Type, Origin (when supplied). Maps
 * non-2xx responses to {@link RealmException} (SPEC §3 + §8).
 */
public final class HttpTransport {

    private final String baseUrl;
    private final HttpClient client;
    private final ObjectMapper mapper;
    private final Logger logger;
    private final PlatformTokenManager tokens; // may be null
    private final String userToken; // may be null

    public HttpTransport(String baseUrl, HttpClient client, ObjectMapper mapper,
                         Logger logger, PlatformTokenManager tokens) {
        this(baseUrl, client, mapper, logger, tokens, null);
    }

    private HttpTransport(String baseUrl, HttpClient client, ObjectMapper mapper,
                          Logger logger, PlatformTokenManager tokens, String userToken) {
        this.baseUrl = stripTrailingSlash(baseUrl);
        this.client = client;
        this.mapper = mapper;
        this.logger = logger == null ? Logging.NOOP : logger;
        this.tokens = tokens;
        this.userToken = userToken;
    }

    /** Whether this transport carries a verified user token to forward as
     *  {@code X-User-Token}. Callers that assert an on-behalf-of USER ID need
     *  it: since issuer v0.66.0 the id alone is refused with
     *  {@code 401 x_user_token_required}. */
    public boolean hasUserToken() {
        return userToken != null && !userToken.isEmpty();
    }

    /**
     * Returns a COPY of this transport that forwards {@code accessJWT} as
     * {@code X-User-Token} on every request (SPEC §4 verified on-behalf-of; ADR-056). The
     * platform-token manager is SHARED, so the derived transport reuses the
     * cached platform token rather than minting one per user. Reached via
     * {@code Realm.withUserToken} — there is deliberately no setter, so a
     * request-scoped identity can never be pinned onto a long-lived transport.
     */
    public HttpTransport withUserToken(String accessJWT) {
        return new HttpTransport(baseUrl, client, mapper, logger, tokens, accessJWT);
    }

    public String baseUrl() { return baseUrl; }
    public ObjectMapper mapper() { return mapper; }
    public HttpClient client() { return client; }

    /** What came back from one issuer call, undecoded: status, the Retry-After header, the body bytes. */
    public record Raw(int status, String retryAfter, String contentType, byte[] body) {}

    /**
     * One call with the platform token, answered as received: no error mapping, so a relay (the
     * integration handler, SPEC 14.8) can pass the issuer's status, body and Retry-After through.
     * Transport failures still throw {@link RealmException}.
     */
    public Raw requestRaw(Request r) {
        HttpResponse<byte[]> resp = exchange(r);
        return new Raw(resp.statusCode(), resp.headers().firstValue("Retry-After").orElse(null),
                resp.headers().firstValue("Content-Type").orElse(null), resp.body() == null ? new byte[0] : resp.body());
    }

    /**
     * The local half of R61/R86: a call that needs an actor and carries none is refused here, with the
     * same typed error the issuer's {@code 403 actor_required} decodes to, before anything is sent.
     */
    public void requireActor(String call) {
        if (!hasUserToken()) throw ActorRequiredException.local(call);
    }

    /**
     * Resolves the ACTOR of an actor route onto {@code r} (R60/R61): a per-call {@code userToken} rides
     * in {@code X-User-Token}, else the token this transport carries ({@code Realm.withUserToken}) does;
     * with neither the call is refused locally as {@link ActorRequiredException}. {@code userId} and
     * {@code onBehalfOfIp} are attribution beside the verified token, never an identity of their own.
     */
    public Request applyActor(Request r, String call, String userId, String userToken, String onBehalfOfIp) {
        boolean perCall = userToken != null && !userToken.isEmpty();
        if (!perCall) requireActor(call);
        if (perCall) r.header("x-user-token", userToken);
        if (userId != null && !userId.isEmpty()) {
            r.header("x-on-behalf-of-user", userId);
            if (onBehalfOfIp != null && !onBehalfOfIp.isEmpty()) r.header("x-on-behalf-of-ip", onBehalfOfIp);
        }
        return r;
    }

    public JsonNode request(Request r) {
        long start = System.nanoTime();
        String method = r.method == null ? "GET" : r.method;
        HttpResponse<byte[]> resp = exchange(r);
        long latencyMs = (System.nanoTime() - start) / 1_000_000;
        return decode(r, method, resp, latencyMs);
    }

    private HttpResponse<byte[]> exchange(Request r) {
        return exchange(r, null, false);
    }

    /**
     * One call, plus the SPEC §4.0 step 4 re-mint: when the cached platform token was the bearer and
     * the issuer answers {@code 401 unauthorized}, the token manager discards and re-mints it and the
     * call is sent ONCE more with the replacement ({@code retried} bars a second round).
     */
    private HttpResponse<byte[]> exchange(Request r, String bearerOverride, boolean retried) {
        URI uri = URI.create(baseUrl + (r.path.startsWith("/") ? r.path : "/" + r.path) + buildQuery(r.query));
        HttpRequest.Builder b = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(30));
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("accept", "application/json");

        // Authorization: the realm's platform token, always (R60). A user's token is never the bearer.
        String bearer = null;
        if (!r.skipPlatformToken && tokens != null) {
            bearer = bearerOverride != null ? bearerOverride : platformToken(r);
        }
        if (bearer != null) headers.put("authorization", "Bearer " + bearer);
        // The transport-scoped user token is ADDITIVE — the platform token stays
        // the wire bearer (ADR-056). Set before the per-call merge so an explicit
        // header still wins. Per-call names are lower-cased on the way in:
        // HttpRequest.Builder.header() APPENDS, so a differently-cased duplicate
        // would be sent as two values rather than overriding.
        if (hasUserToken()) headers.put("x-user-token", userToken);
        if (r.headers != null) {
            for (Map.Entry<String, String> e : r.headers.entrySet()) {
                headers.put(e.getKey().toLowerCase(java.util.Locale.ROOT), e.getValue());
            }
        }

        byte[] body = null;
        if (r.body != null) {
            try {
                body = mapper.writeValueAsBytes(r.body);
            } catch (Exception e) {
                throw new RealmException(ErrorCode.BAD_REQUEST, "could not serialize body: " + e.getMessage(), e);
            }
            headers.put("content-type", "application/json");
        }

        String method = r.method == null ? "GET" : r.method;
        if (body == null) {
            b.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            b.method(method, HttpRequest.BodyPublishers.ofByteArray(body));
        }
        for (Map.Entry<String, String> e : headers.entrySet()) {
            b.header(e.getKey(), e.getValue());
        }

        if (logger.isLoggable(Level.DEBUG)) {
            logger.log(Level.DEBUG, "realmid: outbound request method={0} path={1} bearer={2}",
                    method, r.path, bearer == null ? "<none>" : Logging.redact(bearer));
        }

        HttpRequest built = b.build();
        HttpResponse<byte[]> resp;
        try {
            // Only a GET is replay-safe. Every write is sent exactly once, as in sdk/go (no retry
            // loop): a replay of a committed password change presents a dead password and loses
            // the first reply's revoked_sids.
            resp = (r.noRetry || !"GET".equalsIgnoreCase(method)) ? client.send(built, HttpResponse.BodyHandlers.ofByteArray()) : sendWithRetry(built);
        } catch (IOException e) {
            if (logger.isLoggable(Level.ERROR)) {
                logger.log(Level.ERROR, "realmid: network error method={0} path={1} message={2}",
                        method, r.path, e.getMessage());
            }
            throw new RealmException(ErrorCode.NETWORK,
                    "network error calling " + method + " " + r.path + ": " + e.getMessage(), e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new RealmException(ErrorCode.NETWORK,
                    "interrupted calling " + method + " " + r.path, e);
        }
        // A per-call "authorization" header replaces the platform bearer; only a call that really
        // sent the cached platform token is re-minted for.
        boolean platformSent = bearer != null && ("Bearer " + bearer).equals(headers.get("authorization"));
        if (!retried && platformSent && resp.statusCode() == 401
                && refusesPlatformBearer(resp.body()) && !neverResent(method, r.path)) {
            String next = tokens.remintAfterRefusal(bearer);
            if (next != null) {
                if (logger.isLoggable(Level.WARNING)) {
                    logger.log(Level.WARNING,
                            "realmid: platform token refused (401 invalid_bearer or code-less); re-minted, retrying once method={0} path={1}",
                            method, r.path);
                }
                return exchange(r, next, true);
            }
        }
        return resp;
    }

    private String platformToken(Request r) {
        try {
            return tokens.getToken();
        } catch (RealmException e) {
            if (!r.tagPlatformTokenFailure || e.getCode() != ErrorCode.UNAUTHORIZED
                    || e.getDetails().containsKey("server_code")) {
                throw e;
            }
            Map<String, Object> details = new LinkedHashMap<>(e.getDetails());
            details.put("server_code", "platform_token_unavailable");
            throw new RealmException(e.getCode(), e.getMessage(), e.getHttpStatus(), details, e);
        }
    }

    /**
     * SPEC §4.0 rule 4b (SPEC.md:1019): the CLOSED list of issuer routes that carry a one-use secret
     * and are sent exactly once whatever the 401 says. Matched on method and path, query ignored;
     * {@code {...}} is one path segment. A path check of its own: {@code Request.noRetry()} gates
     * only the EOF resend, not the 401 re-mint.
     */
    private static final String[][] NEVER_RESENT = {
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
    };

    static boolean neverResent(String method, String path) {
        if (path == null) return false;
        int q = path.indexOf('?');
        String p = q >= 0 ? path.substring(0, q) : path;
        String[] got = p.replaceAll("^/+|/+$", "").split("/", -1);
        for (String[] row : NEVER_RESENT) {
            if (!row[0].equalsIgnoreCase(method)) continue;
            String[] want = row[1].substring(1).split("/", -1);
            if (want.length != got.length) continue;
            boolean match = true;
            for (int i = 0; i < want.length && match; i++) {
                boolean ph = want[i].startsWith("{") && want[i].endsWith("}");
                match = ph ? !got[i].isEmpty() : want[i].equals(got[i]);
            }
            if (match) return true;
        }
        return false;
    }

    /**
     * SPEC §4.0 rule 4a: true for a 401 body that states the code {@code invalid_bearer}, or states no
     * code at all. Any other stated code ({@code unauthorized} included) is false; the message text
     * is never read.
     */
    private boolean refusesPlatformBearer(byte[] body) {
        if (body == null || body.length == 0) return true;
        try {
            JsonNode n = mapper.readTree(body);
            if (n == null || !n.isObject()) return true;
            JsonNode env = n.get("error");
            JsonNode c = env != null && env.isObject() ? env.get("code") : n.get("code");
            return c == null || !c.isTextual() || c.asText().isEmpty() || "invalid_bearer".equals(c.asText());
        } catch (IOException e) {
            return true;
        }
    }

    private JsonNode decode(Request r, String method, HttpResponse<byte[]> resp, long latencyMs) {
        int status = resp.statusCode();
        byte[] respBytes = resp.body();
        JsonNode parsed = null;
        if (respBytes != null && respBytes.length > 0) {
            try {
                parsed = mapper.readTree(respBytes);
            } catch (IOException e) {
                // non-JSON body
            }
        }

        if (status >= 200 && status < 300) {
            if (logger.isLoggable(Level.DEBUG)) {
                logger.log(Level.DEBUG, "realmid: response method={0} path={1} status={2} latencyMs={3}",
                        method, r.path, status, latencyMs);
            }
            return parsed;
        }

        RealmException ex = mapErrorResponse(status, parsed, method, r.path,
                RealmException.parseRetryAfter(resp.headers().firstValue("Retry-After").orElse(null), Instant.now())
                        .orElse(null));
        if (logger.isLoggable(Level.ERROR)) {
            logger.log(Level.ERROR, "realmid: request failed method={0} path={1} status={2} code={3}",
                    method, r.path, status, ex.getCode().wire());
        }
        throw ex;
    }

    /**
     * Send with one retry on EOF — a known JDK HttpClient quirk where a
     * pooled keep-alive socket is closed by the server between requests and
     * the next send sees "header parser received no bytes" before any reply.
     * Used for GET only; every write is single-shot (see {@code request}).
     */
    private HttpResponse<byte[]> sendWithRetry(HttpRequest req) throws IOException, InterruptedException {
        IOException last = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            try {
                return client.send(req, HttpResponse.BodyHandlers.ofByteArray());
            } catch (IOException e) {
                if (!isRetriableEof(e)) throw e;
                last = e;
            }
        }
        throw last;
    }

    /**
     * True for the JDK HttpClient keep-alive race: a pooled socket closed by
     * the server between requests surfaces as an EOF / "no bytes" / reset
     * before any reply was read. Safe to retry (idempotent for our usage).
     */
    private static boolean isRetriableEof(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof java.io.EOFException) return true;
            String msg = t.getMessage();
            if (msg != null && (msg.contains("header parser received no bytes")
                    || msg.contains("EOF reached")
                    || msg.contains("Connection reset")
                    || msg.contains("GOAWAY"))) {
                return true;
            }
        }
        return false;
    }

    private static RealmException mapErrorResponse(int status, JsonNode body, String method, String path,
                                                   Duration retryAfter) {
        ErrorCode code = ErrorCode.fromHttpStatus(status);
        String message = method + " " + path + " failed with HTTP " + status;
        Map<String, Object> details = null;

        if (body != null && body.isObject()) {
            JsonNode env = body.get("error");
            String stated = null;
            Map<String, Object> sib = new LinkedHashMap<>();

            if (env != null && env.isObject()) {
                // Nested envelope { "error": { "code", "message" | "error" }, ...siblings }
                // — what GoFr renders around the issuer's apiErr.
                JsonNode sc = env.get("code");
                if (sc != null && sc.isTextual()) stated = sc.asText();
                JsonNode sm = env.get("message");
                if (sm != null && sm.isTextual() && !sm.asText().isEmpty()) {
                    message = sm.asText();
                } else {
                    // Legacy nested form with no `message` key at all. Reading
                    // only `message` left the caller with the synthetic
                    // "GET <path> failed with HTTP 403"; the flat branch below
                    // has always had this fallback and the asymmetry was a bug.
                    JsonNode em = env.get("error");
                    if (em != null && em.isTextual() && !em.asText().isEmpty()) message = em.asText();
                }
                Iterator<Map.Entry<String, JsonNode>> it = body.fields();
                while (it.hasNext()) {
                    Map.Entry<String, JsonNode> e = it.next();
                    if (!"error".equals(e.getKey())) sib.put(e.getKey(), unwrap(e.getValue()));
                }
                // Gate payloads are nested INSIDE the error object, not beside
                // it. GoFr's createErrorResponse merges every key an error's
                // Response() map adds into ONE object and renders it under the
                // top-level `error` field, so mfa_challenge_token, methods,
                // revocation_token and active_sessions all arrive in there.
                // Sweeping only the siblings BESIDE `error` handed a caller an
                // empty details map — a step-up challenge with no token to
                // answer it. The RealmID BFF's own step-up envelope puts the
                // challenge beside `error` instead, so BOTH levels are read and
                // a client that handles one handles the other. Runs second, so
                // a nested key wins a name collision: the same precedence
                // sdk/go and sdk/ts apply.
                Iterator<Map.Entry<String, JsonNode>> ni = env.fields();
                while (ni.hasNext()) {
                    Map.Entry<String, JsonNode> e = ni.next();
                    String k = e.getKey();
                    if (!"code".equals(k) && !"message".equals(k) && !"error".equals(k)) {
                        sib.put(k, unwrap(e.getValue()));
                    }
                }
            } else {
                // Flat envelope { "error": "<msg>", "code": "<code>", ...siblings }
                // — the issuer's apiErr.Response() shape, where `error` is a
                // STRING (not a nested object) and the specific code lives at
                // the top level alongside it (most /auth error paths, incl. the
                // ADR-080 contact_admin_required login 409). Runs even when
                // there is NO code: GoFr's own middleware rejects a malformed
                // Authorization bearer before any handler, and that 401 carries
                // a message and nothing else. Gating this branch on `code`
                // dropped that message. Mirrors the Go SDK's flat branch
                // (sdk/go/http.go).
                JsonNode c = body.get("code");
                if (c != null && c.isTextual()) stated = c.asText();
                JsonNode m = body.get("message");
                if (m != null && m.isTextual() && !m.asText().isEmpty()) {
                    message = m.asText();
                } else {
                    JsonNode em = body.get("error");
                    if (em != null && em.isTextual() && !em.asText().isEmpty()) message = em.asText();
                }
                Iterator<Map.Entry<String, JsonNode>> it = body.fields();
                while (it.hasNext()) {
                    Map.Entry<String, JsonNode> e = it.next();
                    String k = e.getKey();
                    if (!"code".equals(k) && !"message".equals(k) && !"error".equals(k)) {
                        sib.put(k, unwrap(e.getValue()));
                    }
                }
            }

            if (stated != null && !stated.isEmpty()) {
                ErrorCode mapped = ErrorCode.fromWire(stated);
                if (mapped != null) {
                    // The union carries it; `code` alone is the caller's signal.
                    code = mapped;
                } else {
                    // A code the union does not name is still contract —
                    // role_owner_only (ADR-101 D6) is a 403 a console branches
                    // on, and dropping it left the caller an undifferentiated
                    // FORBIDDEN. Preserved under the same `server_code` key
                    // sdk/ts uses. A verbatim sibling of that name wins.
                    sib.putIfAbsent("server_code", stated);
                }
            }
            if (!sib.isEmpty()) details = sib;
        }

        if (code == ErrorCode.ACTOR_REQUIRED) {
            return ActorRequiredException.fromServer(message, status, details);
        }
        if (code == ErrorCode.DEVICE_APPROVAL_NOT_ALLOWED) {
            return new dev.realmid.sdk.DeviceApprovalNotAllowedException(message, status, details);
        }
        RealmException dir = RealmException.directoryTyped(code, message, status, details);
        if (dir != null) return dir;
        RealmException pk = RealmException.passkeyTyped(code, message, status, details);
        if (pk != null) return pk;
        return new RealmException(code, message, status, details, null, retryAfter);
    }

    private static Object unwrap(JsonNode v) {
        if (v == null || v.isNull()) return null;
        if (v.isTextual()) return v.asText();
        if (v.isInt() || v.isLong()) return v.asLong();
        if (v.isDouble() || v.isFloat()) return v.asDouble();
        if (v.isBoolean()) return v.asBoolean();
        if (v.isArray()) {
            java.util.List<Object> list = new java.util.ArrayList<>(v.size());
            for (JsonNode x : v) list.add(unwrap(x));
            return list;
        }
        if (v.isObject()) {
            Map<String, Object> m = new LinkedHashMap<>();
            Iterator<Map.Entry<String, JsonNode>> it = v.fields();
            while (it.hasNext()) {
                Map.Entry<String, JsonNode> e = it.next();
                m.put(e.getKey(), unwrap(e.getValue()));
            }
            return m;
        }
        return null;
    }

    private static String buildQuery(Map<String, Object> query) {
        if (query == null || query.isEmpty()) return "";
        StringBuilder sb = new StringBuilder("?");
        boolean first = true;
        for (Map.Entry<String, Object> e : query.entrySet()) {
            if (e.getValue() == null) continue;
            String s = String.valueOf(e.getValue());
            if (s.isEmpty()) continue;
            if (!first) sb.append('&');
            sb.append(URLEncoder.encode(e.getKey(), StandardCharsets.UTF_8))
              .append('=')
              .append(URLEncoder.encode(s, StandardCharsets.UTF_8));
            first = false;
        }
        if (first) return "";
        return sb.toString();
    }

    private static String stripTrailingSlash(String s) {
        int end = s.length();
        while (end > 0 && s.charAt(end - 1) == '/') end--;
        return s.substring(0, end);
    }

    /** Builder-style request descriptor. */
    public static final class Request {
        public String method = "GET";
        public String path;
        public Map<String, Object> query;
        public Object body;
        public Map<String, String> headers;
        public boolean skipPlatformToken;
        /** Send exactly once: no EOF retry. For a call that is not safe to replay (ADR-111 consume). */
        public boolean noRetry;
        /** Marks a failed platform-token mint apart from a refusal of this call (SPEC 17.4 rule 7). */
        public boolean tagPlatformTokenFailure;

        public Request method(String m) { this.method = m; return this; }
        public Request path(String p) { this.path = p; return this; }
        public Request query(Map<String, Object> q) { this.query = q; return this; }
        public Request body(Object b) { this.body = b; return this; }
        public Request header(String k, String v) {
            if (headers == null) headers = new HashMap<>();
            headers.put(k, v);
            return this;
        }
        public Request headers(Map<String, String> h) { this.headers = h; return this; }
        public Request skipPlatformToken(boolean v) { this.skipPlatformToken = v; return this; }
        public Request noRetry() { this.noRetry = true; return this; }
        /**
         * For a call whose body carries someone else's credential (SPEC 17.4 rule 7): a platform-token
         * mint that fails {@code unauthorized} with no {@code server_code} gets
         * {@code platform_token_unavailable}.
         */
        public Request tagPlatformTokenFailure() { this.tagPlatformTokenFailure = true; return this; }

        public static Request of(String method, String path) {
            Request r = new Request();
            r.method = method;
            r.path = path;
            return r;
        }
    }
}
