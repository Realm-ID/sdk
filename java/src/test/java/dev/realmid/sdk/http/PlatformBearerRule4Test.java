package dev.realmid.sdk.http;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.realmid.sdk.FakeServer;
import dev.realmid.sdk.RealmException;
import dev.realmid.sdk.platformtoken.Credential;
import dev.realmid.sdk.platformtoken.PlatformTokenManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * SPEC section 4.0 step 4, rules 4a and 4b (amended 2026-12-21). Every test counts requests at the
 * fake server: a test that only inspects the returned error proves nothing about a resend.
 * 4a: only {@code invalid_bearer} or a code-less 401 re-mints and retries, once; never another 401,
 * never by message text. 4b: the 18 one-use-secret routes are sent exactly once whatever the 401 says.
 */
class PlatformBearerRule4Test {
    private FakeServer fs;
    private final AtomicInteger mints = new AtomicInteger();
    private final Map<String, AtomicInteger> hits = new ConcurrentHashMap<>();
    private final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-12-21T00:00:00Z"));
    private HttpTransport transport;

    private final Clock clock = new Clock() {
        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId z) { return this; }
        @Override public Instant instant() { return now.get(); }
    };

    /** What POST /auth/token answers to a platform-token bearer (the 4b row), as opposed to the api-key mint. */
    private volatile Supplier<FakeServer.Reply> tokenRefusal = () -> FakeServer.Reply.json(200, Map.of());

    @BeforeEach
    void setUp() throws IOException {
        fs = new FakeServer();
        fs.on("POST /auth/token", (ex, b) -> {
            // the platform mint is told apart by its body (grant_type platform_api_key); a 4b call sends {"a":1}
            if (new String(b, java.nio.charset.StandardCharsets.UTF_8).contains("\"api_key\"")) return mintReply();
            hits.computeIfAbsent("POST /auth/token", k -> new AtomicInteger()).incrementAndGet();
            return tokenRefusal.get();
        });
        fs.on("GET /warm", (ex, b) -> FakeServer.Reply.json(200, Map.of("data", List.of())));
    }

    /** A fresh token manager and transport per case: no cached token or clock leaks between cases. */
    private void freshTransport() {
        hits.clear();
        mints.set(0);
        now.set(Instant.parse("2026-12-21T00:00:00Z"));
        PlatformTokenManager tm = new PlatformTokenManager(() -> Credential.ofApiKey("rk"), fs.baseUrl,
                HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build(), new ObjectMapper(), null,
                clock, Duration.ofSeconds(30));
        transport = new HttpTransport(fs.baseUrl, HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build(),
                new ObjectMapper(), null, tm);
    }

    @AfterEach
    void tearDown() { fs.close(); }

    private int hits(String key) { AtomicInteger a = hits.get(key); return a == null ? 0 : a.get(); }

    /** Registers {@code method path}; a call with no bearer is the platform mint, any other is counted and refused unless {@code accept}. */
    private void serve(String method, String path, String acceptBearer, Supplier<FakeServer.Reply> refusal) {
        if ("POST".equals(method) && "/auth/token".equals(path)) { tokenRefusal = refusal; return; }
        fs.on(method + " " + path, (ex, b) -> {
            // FakeServer's R71 shim serves a platform mint posted to /auth/token from a registered
            // "POST /auth/login" handler, so this handler must tell a mint from a 4b call by its body.
            if (new String(b, java.nio.charset.StandardCharsets.UTF_8).contains("\"api_key\"")) return mintReply();
            String auth = ex.getRequestHeaders().getFirst("authorization");
            hits.computeIfAbsent(method + " " + path, k -> new AtomicInteger()).incrementAndGet();
            return ("Bearer " + acceptBearer).equals(auth) ? FakeServer.Reply.json(200, Map.of("data", List.of())) : refusal.get();
        });
    }

    private FakeServer.Reply mintReply() {
        return FakeServer.Reply.json(200,
                Map.of("access_token", "pt" + mints.incrementAndGet(), "expires_in", 300, "subject_type", "platform"));
    }

    /** Code {@code null} is the code-less GoFr shape; a message may ride along. */
    private static FakeServer.Reply refusal(String code, String message) {
        if (code == null) {
            return FakeServer.Reply.json(401, Map.of("error", Map.of("message", "your session has expired, please log in again")));
        }
        return FakeServer.Reply.json(401, Map.of("error", message, "code", code));
    }

    private void mintAndAge() {
        transport.request(HttpTransport.Request.of("GET", "/warm"));
        now.set(now.get().plusSeconds(6));
    }

    private static final String[][] RULE_4B = {
        {"POST", "/auth/login"}, {"POST", "/auth/token"}, {"POST", "/auth/token/partial"}, {"POST", "/auth/refresh"},
        {"POST", "/auth/mfa/verify"}, {"POST", "/auth/mfa/recovery"}, {"POST", "/auth/otp/verify"},
        {"POST", "/auth/password/reset"}, {"POST", "/auth/invitations/accept"},
        {"POST", "/auth/passkeys/register/finish"}, {"POST", "/auth/device-authorizations/approve"},
        {"PUT", "/me/password"}, {"POST", "/me/contacts/c1/proof/confirm"}, {"DELETE", "/auth/mfa"},
        {"POST", "/tenants/t1/users/u1/mfa/confirm"}, {"POST", "/auth/device-authorizations/deny"},
        {"POST", "/platforms/p1/signing-keys/split/k1/handshake/complete"},
        {"POST", "/platforms/p1/signing-keys/split/downgrade"},
    };

    @Test
    void ruleFourBListHasEighteenRows() { assertEquals(18, RULE_4B.length); }

    @Test
    void listedRoutesAreSentExactlyOnceWhateverThe401Says() {
        String[][] codes = {{"invalid_bearer", "platform token refused"}, {"unauthorized", "invalid code"},
                {null, null}, {"bff_bearer_expired", "platform_token expired"}};
        int examined = 0;
        for (String[] rt : RULE_4B) {
            for (String[] c : codes) {
                freshTransport();
                serve(rt[0], rt[1], "never", () -> refusal(c[0], c[1]));
                try {
                    mintAndAge();
                } catch (RealmException e) {
                    throw new AssertionError("setup (mint) failed for " + rt[0] + " " + rt[1] + " " + c[0] + ": " + e.getMessage(), e);
                }
                int mintsBefore = mints.get();
                assertThrows(RealmException.class, () -> transport.request(HttpTransport.Request.of(rt[0], rt[1])
                        .query(Map.of("x", "1")).body(Map.of("a", 1))), rt[0] + " " + rt[1] + " " + c[0]);
                assertEquals(1, hits(rt[0] + " " + rt[1]), rt[0] + " " + rt[1] + " " + c[0] + ": requests reaching the server");
                assertEquals(mintsBefore, mints.get(), rt[0] + " " + rt[1] + " " + c[0] + ": no re-mint on a 4b route");
                examined++;
            }
        }
        assertEquals(18 * 4, examined);
    }

    @Test
    void wrongMfaCodeReachesTheServerOnceAndComesBackUnchanged() {
        for (String path : new String[] {"/auth/mfa/verify", "/auth/mfa/recovery"}) {
            freshTransport();
            serve("POST", path, "never", () -> refusal("unauthorized", "invalid code"));
            mintAndAge();
            RealmException e = assertThrows(RealmException.class,
                    () -> transport.request(HttpTransport.Request.of("POST", path).body(Map.of("code", "000000"))));
            assertTrue(String.valueOf(e.getMessage()).contains("invalid code"), path + ": " + e.getMessage());
            assertEquals(1, hits("POST " + path), path);
        }
    }

    @Test
    void unauthorizedIsNeverRetriedWhateverTheMessage() {
        for (String msg : new String[] {"invalid bearer", "platform_token expired", "anything"}) {
            freshTransport();
            serve("GET", "/platforms/p1/roles", "never", () -> refusal("unauthorized", msg));
            mintAndAge();
            int before = mints.get();
            assertThrows(RealmException.class, () -> transport.request(HttpTransport.Request.of("GET", "/platforms/p1/roles")));
            assertEquals(1, hits("GET /platforms/p1/roles"), "'" + msg + "': requests reaching the server");
            assertEquals(before, mints.get(), "'" + msg + "': the cached platform token must not be discarded");
        }
    }

    @Test
    void invalidBearerAndCodelessRetryOnceOnUnlistedRoutes() {
        String[][] routes = {{"GET", "/platforms/p1/roles"}, {"GET", "/auth/sessions"}, {"POST", "/auth/logout"},
                {"POST", "/auth/mfa/challenge"}, {"POST", "/auth/otp/issue"}, {"POST", "/auth/mfa/enroll"}};
        for (String[] rt : routes) {
            for (String code : new String[] {"invalid_bearer", null}) {
                freshTransport();
                serve(rt[0], rt[1], "pt2", () -> refusal(code, "refused"));
                mintAndAge();
                transport.request(HttpTransport.Request.of(rt[0], rt[1]));
                assertEquals(2, hits(rt[0] + " " + rt[1]), rt[0] + " " + rt[1] + " " + code + ": requests (one retry)");
                assertEquals(2, mints.get(), rt[0] + " " + rt[1] + " " + code + ": mints");
            }
        }
    }

    /**
     * java's {@code Request.noRetry()} must gate the 401 re-mint too (SPEC 4b: today it gates only the
     * EOF resend). A code-less 401, which today re-mints, must reach the server once when noRetry is set.
     */
    @Test
    void noRetryIsHonouredOnThe401Path() {
        freshTransport();
        serve("GET", "/platforms/p1/roles", "pt2", () -> refusal(null, null));
        mintAndAge();
        assertThrows(RealmException.class,
                () -> transport.request(HttpTransport.Request.of("GET", "/platforms/p1/roles").noRetry()));
        assertEquals(1, hits("GET /platforms/p1/roles"), "noRetry: requests reaching the server");
        assertEquals(1, mints.get(), "noRetry: no re-mint");
    }
}
