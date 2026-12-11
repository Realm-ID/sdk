package dev.realmid.sdk;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * The realm's injected clock has to reach the realm-info client, so its 30 s
 * discovery retry window follows the injected clock and not the wall clock.
 * A client-level test cannot see {@code Realm} building the client without it.
 */
class RealmInfoClockWiringTest {
    private FakeServer fs;

    @BeforeEach void setUp() throws IOException { fs = new FakeServer(); }
    @AfterEach void tearDown() { fs.close(); }

    private static String b64(byte[] b) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }

    /** A clock the test can move. */
    private static final class MovableClock extends Clock {
        private final AtomicLong ms = new AtomicLong(1_800_000_000_000L);
        void advanceSeconds(long s) { ms.addAndGet(s * 1000); }
        @Override public ZoneId getZone() { return ZoneId.of("UTC"); }
        @Override public Clock withZone(ZoneId z) { return this; }
        @Override public Instant instant() { return Instant.ofEpochMilli(ms.get()); }
    }

    @Test
    void discoveryRetryWindowFollowsTheInjectedClock() throws Exception {
        String jwt = b64(FakeServer.M.writeValueAsBytes(Map.of("alg", "RS256", "typ", "JWT")))
                + "." + b64(FakeServer.M.writeValueAsBytes(Map.of("iss", "https://auth.realmid.dev/r1", "sub", "bot")))
                + "." + b64("sig".getBytes());
        fs.on("POST /auth/login", (ex, body) -> FakeServer.Reply.json(200, Map.of(
                "access_token", jwt, "expires_in", 3000, "subject_type", "platform")));
        AtomicInteger mine = new AtomicInteger();
        fs.on("GET /platforms/mine", (ex, body) -> mine.incrementAndGet() == 1
                ? FakeServer.Reply.json(500, Map.of("error", "boom"))
                : FakeServer.Reply.json(200, List.of(Map.of("id", "r1", "audience", "acme.test"))));

        MovableClock clock = new MovableClock();
        Realm realm = Realm.builder().sessionStore(new dev.realmid.sdk.session.MemorySessionStore())
                .realmId("r1").apiKey("rk_live_test").baseUrl(fs.baseUrl).clock(clock).build();

        assertEquals("", realm.info().audience(), "first discovery fails and falls back to the stub");
        clock.advanceSeconds(31);
        assertEquals("acme.test", realm.info().audience(),
                "31 s of INJECTED time later the failed discovery must be retried");
    }
}
