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
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * SPEC section 4.0 step 4: a call that sent the cached platform token and got 401 with the
 * code {@code invalid_bearer} (or none) re-mints and retries ONCE (rule 4a, amended 2026-12-21; the
 * 2026-12-14 tests that expected a retry on {@code unauthorized} are rewritten to {@code invalid_bearer}).
 */
class PlatformBearerRemintTest {
    private static final String PATH = "/platforms/p1/roles";

    private FakeServer fs;
    private final AtomicInteger mints = new AtomicInteger();
    private final List<String> bearers = new ArrayList<>();
    private final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-12-14T00:00:00Z"));
    private HttpTransport transport;

    private final Clock clock = new Clock() {
        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId z) { return this; }
        @Override public Instant instant() { return now.get(); }
    };

    @BeforeEach
    void setUp() throws IOException {
        fs = new FakeServer();
        fs.on("GET /warm", (ex, b) -> FakeServer.Reply.json(200, Map.of("data", List.of())));
        fs.on("POST /auth/token", (ex, body) -> FakeServer.Reply.json(200,
                Map.of("access_token", "pt" + mints.incrementAndGet(), "expires_in", 300, "subject_type", "platform")));
        PlatformTokenManager tm = new PlatformTokenManager(() -> Credential.ofApiKey("rk"), fs.baseUrl,
                HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build(), new ObjectMapper(), null,
                clock, Duration.ofSeconds(30));
        transport = new HttpTransport(fs.baseUrl, HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build(),
                new ObjectMapper(), null, tm);
    }

    @AfterEach
    void tearDown() { fs.close(); }

    private static FakeServer.Reply refuse(String code) {
        return FakeServer.Reply.json(401, Map.of("error", "refused", "code", code));
    }

    /** Refuses every bearer except {@code accept}. */
    private void serve(String accept, String code) {
        fs.on("GET " + PATH, (ex, b) -> {
            String auth = ex.getRequestHeaders().getFirst("authorization");
            synchronized (bearers) { bearers.add(auth); }
            return ("Bearer " + accept).equals(auth) ? FakeServer.Reply.json(200, Map.of("data", List.of())) : refuse(code);
        });
    }

    private void call() { transport.request(HttpTransport.Request.of("GET", PATH)); }

    /** Mints the first platform token (pt1) through a path that always answers 200. */
    private void warm() { transport.request(HttpTransport.Request.of("GET", "/warm")); }

    @Test
    void refusedAfterFiveSecondsRemintsAndRetriesExactlyOnce() {
        serve("pt2", "invalid_bearer");
        warm(); // mint pt1 (404 is fine)
        now.set(now.get().plusSeconds(6));
        call();
        assertEquals(2, mints.get());
        assertEquals(List.of("Bearer pt1", "Bearer pt2"), bearers);
    }

    @Test
    void codelessGoFrExpiredBearerRefusalRemintsAndRetriesOnce() {
        // GoFr's auth middleware refuses an expired bearer with no stated code.
        fs.on("GET " + PATH, (ex, b) -> {
            String auth = ex.getRequestHeaders().getFirst("authorization");
            synchronized (bearers) { bearers.add(auth); }
            return "Bearer pt2".equals(auth) ? FakeServer.Reply.json(200, Map.of("data", List.of()))
                    : FakeServer.Reply.json(401, Map.of("error",
                            Map.of("message", "your session has expired, please log in again")));
        });
        warm();
        now.set(now.get().plusSeconds(6));
        call();
        assertEquals(2, mints.get());
        assertEquals(List.of("Bearer pt1", "Bearer pt2"), bearers);
    }

    @Test
    void secondRefusalIsNotRetriedAgain() {
        serve("never", "invalid_bearer");
        warm();
        now.set(now.get().plusSeconds(6));
        assertThrows(RealmException.class, this::call);
        assertEquals(2, mints.get());
        assertEquals(2, bearers.size());
    }

    @Test
    void userTokenInvalidIsNotRetried() {
        serve("never", "x_user_token_invalid");
        warm();
        now.set(now.get().plusSeconds(6));
        assertThrows(RealmException.class, this::call);
        assertEquals(1, mints.get());
        assertEquals(1, bearers.size());
    }

    @Test
    void platformBearerRequiredIsNotRetried() {
        serve("never", "platform_bearer_required");
        warm();
        now.set(now.get().plusSeconds(6));
        assertThrows(RealmException.class, this::call);
        assertEquals(1, mints.get());
        assertEquals(1, bearers.size());
    }

    @Test
    void tokenMintedUnderFiveSecondsAgoIsNotReminted() {
        serve("never", "invalid_bearer");
        now.set(now.get().plusSeconds(0));
        assertThrows(RealmException.class, this::call);
        assertEquals(1, mints.get());
        assertEquals(1, bearers.size());
    }

    @Test
    void concurrentRefusalsWithTheSameStaleTokenMintOnce() throws Exception {
        warm(); // mint pt1
        now.set(now.get().plusSeconds(6));
        serve("pt2", "invalid_bearer");
        int n = 6;
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService ex = Executors.newFixedThreadPool(n);
        try {
            List<Future<?>> fs2 = new ArrayList<>();
            for (int i = 0; i < n; i++) fs2.add(ex.submit(() -> { go.await(); call(); return null; }));
            go.countDown();
            for (Future<?> f : fs2) f.get(20, TimeUnit.SECONDS);
        } finally {
            ex.shutdownNow();
        }
        assertEquals(2, mints.get());
    }

    @Test
    void nonPlatformBearerIsNotReminted() {
        serve("never", "invalid_bearer");
        warm(); // mint pt1
        now.set(now.get().plusSeconds(6));
        assertThrows(RealmException.class, () -> transport.request(
                HttpTransport.Request.of("GET", PATH).header("Authorization", "Bearer someone-else")));
        assertEquals(1, mints.get());
        assertEquals(1, bearers.size());
    }
}
