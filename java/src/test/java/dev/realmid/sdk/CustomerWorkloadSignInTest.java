package dev.realmid.sdk;

import dev.realmid.sdk.auth.TokenResponse;
import dev.realmid.sdk.auth.WorkloadLoginRequest;
import dev.realmid.sdk.federation.FederationBinding;
import dev.realmid.sdk.federation.FederationBindingCreate;
import dev.realmid.sdk.federation.FederationBindingRevokeResult;
import dev.realmid.sdk.federation.FederationBindingTarget;
import dev.realmid.sdk.pagination.Page;
import dev.realmid.sdk.pagination.PageOpts;
import dev.realmid.sdk.session.MemorySessionStore;
import dev.realmid.sdk.split.SplitKit;
import dev.realmid.sdk.tenants.UpdateUserRoleResult;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.ResourceBundle;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import java.lang.System.Logger.Level;

import static org.junit.jupiter.api.Assertions.*;

/** SPEC 17 (ADR-057 amendment 2026-12-23): customer workload links and sign-in. */
class CustomerWorkloadSignInTest {
    private static final String GRANT = "urn:ietf:params:oauth:grant-type:token-exchange";

    private FakeServer fs;
    private Realm realm;
    private final List<String> queries = new ArrayList<>();
    /** What the platform mint and the exchange answer; a test replaces either. */
    private FakeServer.Reply mintReply;
    private FakeServer.Reply exchangeReply;

    @BeforeEach
    void setUp() throws IOException {
        fs = new FakeServer();
        mintReply = FakeServer.Reply.json(200, Map.of(
                "access_token", "ptok", "expires_in", 300, "subject_type", "platform"));
        // The issuer's shape: /auth/token answers bare, not inside "data".
        exchangeReply = FakeServer.Reply.json(200, Map.of(
                "access_token", "at-workload", "expires_in", 900, "subject_type", "service"));
        fs.on("POST /auth/token", (ex, body) ->
                "platform_api_key".equals(fs.last().bodyAsMap().get("grant_type")) ? mintReply : exchangeReply);
        realm = Realm.builder().sessionStore(new MemorySessionStore())
                .realmId("r-1").apiKey("rk").baseUrl(fs.baseUrl).audience("acme.test").build();
    }

    @AfterEach
    void tearDown() { fs.close(); }

    private static FakeServer.Reply err(int status, String code) {
        return FakeServer.Reply.json(status, Map.of("error", Map.of("code", code, "message", "no")));
    }

    private static FakeServer.Reply bare401() {
        return FakeServer.Reply.json(401, Map.of("error", Map.of("message", "unauthorized")));
    }

    private List<FakeServer.Recorded> exchanges() {
        return fs.recorded.stream().filter(r -> GRANT.equals(r.bodyAsMap().get("grant_type"))).toList();
    }

    private RealmException refused() {
        return assertThrows(RealmException.class,
                () -> realm.auth().workloadLogin(WorkloadLoginRequest.of("id-token", "link-1")));
    }

    @Test
    void SPEC17_1_target() throws Exception {
        Map<String, Object> wireTarget = Map.of("kind", "service_account", "tenant_id", "t1", "user_id", "u1");
        fs.on("POST /platforms/r-1/federation-bindings", (ex, body) -> FakeServer.Reply.json(201,
                Map.of("id", "fb1", "status", "active", "target", wireTarget)));

        FederationBinding made = realm.federationBindings().create(new FederationBindingCreate(
                "https://accounts.google.com", Map.of("sub", "1"), null, null,
                FederationBindingTarget.serviceAccount("t1", "u1")));
        assertEquals(wireTarget, fs.last().bodyAsMap().get("target"));
        assertEquals(new FederationBindingTarget("service_account", "t1", "u1"), made.target());
        assertEquals(wireTarget, FakeServer.M.convertValue(made, Map.class).get("target"));

        realm.federationBindings().create(FederationBindingCreate.of("https://accounts.google.com", Map.of("sub", "1")));
        assertFalse(fs.last().bodyAsMap().containsKey("target"));

        realm.federationBindings().create(new FederationBindingCreate(
                "https://accounts.google.com", Map.of("sub", "1"), null, null,
                new FederationBindingTarget("platform", null, null)));
        assertEquals(Map.of("kind", "platform"), fs.last().bodyAsMap().get("target"));
    }

    @Test
    void SPEC17_2_org_links() {
        fs.on("GET /tenants/t1/federation-bindings", (ex, body) -> {
            queries.add(String.valueOf(ex.getRequestURI().getRawQuery()));
            return FakeServer.Reply.json(200, Map.of(
                    "items", List.of(Map.of("id", "fb1", "status", "revoked")),
                    "next_cursor", "c2", "has_more", true));
        });
        fs.on("DELETE /tenants/t1/federation-bindings/fb1", (ex, body) -> FakeServer.Reply.json(412,
                Map.of("error", Map.of("code", "mfa_required", "message", "verify",
                        "mfa_challenge_token", "chal-1", "methods", List.of("totp")))));
        fs.on("DELETE /tenants/t1/federation-bindings/fb2", (ex, body) ->
                FakeServer.Reply.json(200, Map.of("status", "revoked", "id", "fb2")));

        Realm asOwner = realm.withUserToken("owner-jwt");
        // A server that states has_more:false beside a cursor has said stop.
        fs.on("GET /tenants/t2/federation-bindings", (ex, body) -> FakeServer.Reply.json(200,
                Map.of("items", List.of(), "next_cursor", "c3", "has_more", false)));
        Page<FederationBinding> last = asOwner.tenants().federationBindings().list("t2").page(PageOpts.empty());
        assertFalse(last.hasMore());
        assertEquals("c3", last.nextCursor());
        Page<FederationBinding> page = asOwner.tenants().federationBindings().list("t1").page(PageOpts.empty());
        assertEquals("fb1", page.items().get(0).id());
        assertTrue(page.hasMore());
        assertEquals("owner-jwt", fs.last().header("X-User-Token"));
        assertEquals("GET", fs.last().method);

        FederationBindingRevokeResult gone = asOwner.tenants().federationBindings().revoke("t1", "fb2");
        assertEquals("fb2", gone.id());
        assertEquals("DELETE", fs.last().method);
        assertEquals("owner-jwt", fs.last().header("X-User-Token"));

        RealmException e = assertThrows(RealmException.class,
                () -> asOwner.tenants().federationBindings().revoke("t1", "fb1"));
        assertEquals(412, e.getHttpStatus());
        assertEquals("chal-1", e.getMfaChallenge().challengeToken());
        assertEquals(List.of("totp"), e.getMfaChallenge().methods());
    }

    /** Without an actor the request is sent and the issuer's 403 reaches the caller. */
    @Test
    void SPEC17_2_org_links_no_actor() {
        fs.on("GET /tenants/t1/federation-bindings", (ex, body) -> err(403, "actor_required"));
        fs.on("DELETE /tenants/t1/federation-bindings/fb1", (ex, body) -> err(403, "actor_required"));
        for (Executable call : new Executable[] {
                () -> realm.tenants().federationBindings().list("t1").page(PageOpts.empty()),
                () -> realm.tenants().federationBindings().revoke("t1", "fb1")}) {
            RealmException e = assertThrows(RealmException.class, call);
            assertEquals(403, e.getHttpStatus());
            assertTrue(RealmException.isActorRequired(e));
        }
        assertTrue(fs.recorded.stream().anyMatch(r -> "DELETE".equals(r.method)));
        assertTrue(fs.recorded.stream().anyMatch(r -> "GET".equals(r.method)));
    }

    @Test
    void SPEC17_4_missing_link_id() {
        for (String id : new String[] {null, ""}) {
            // Both inputs empty: the link id is checked first.
            RealmException e = assertThrows(RealmException.class,
                    () -> realm.auth().workloadLogin(WorkloadLoginRequest.of("", id)));
            assertEquals(ErrorCode.BAD_REQUEST, e.getCode());
            assertEquals(400, e.getHttpStatus());
            assertEquals("missing_binding_id", e.getDetails().get("server_code"));
        }
        for (String token : new String[] {null, ""}) {
            RealmException e = assertThrows(RealmException.class,
                    () -> realm.auth().workloadLogin(WorkloadLoginRequest.of(token, "link-1")));
            assertEquals(ErrorCode.BAD_REQUEST, e.getCode());
            assertEquals(400, e.getHttpStatus());
            assertEquals("missing_subject_token", e.getDetails().get("server_code"));
        }
        assertEquals(0, fs.recorded.size(), "nothing may be sent, the platform mint included");
    }

    @Test
    void SPEC17_4_exchange() {
        // A handle with an origin of its own: it describes the platform's browser traffic, not a workload.
        realm = Realm.builder().sessionStore(new MemorySessionStore()).realmId("r-1").apiKey("rk")
                .baseUrl(fs.baseUrl).audience("acme.test").origin("https://app.example.com").build();
        TokenResponse out = realm.auth().workloadLogin(new WorkloadLoginRequest("id-token", "link-1", "203.0.113.7"));
        assertEquals("at-workload", out.accessToken());
        assertEquals(900, out.expiresIn());
        assertEquals("service", out.subjectType());
        assertNull(out.tenantId());
        assertNull(out.role());

        assertEquals(1, exchanges().size());
        FakeServer.Recorded sent = exchanges().get(0);
        assertEquals("/auth/token", sent.path);
        assertEquals(Map.of("grant_type", GRANT, "subject_token", "id-token",
                "subject_token_type", "urn:ietf:params:oauth:token-type:jwt",
                "binding_id", "link-1", "platform_id", "r-1"), sent.bodyAsMap());
        assertEquals("Bearer ptok", sent.header("authorization"));
        assertNull(sent.header("x-user-token"));
        assertEquals("203.0.113.7", sent.header("x-on-behalf-of-ip"));
        assertNull(sent.header("origin"));
        assertFalse(WorkloadLoginRequest.of("secret-id-token", "link-1").toString().contains("secret-id-token"));
    }

    @Test
    void SPEC17_4_split() throws Exception {
        SplitKit.Key k = SplitKit.newKey("k1");
        try (SplitKit.Issuer f = new SplitKit.Issuer()) {
            Map<String, Object> claims = SplitKit.userClaims(f.issuer());
            Map<String, Object> answer = k.partialAnswer(claims, null);
            answer.put("subject_type", "service");
            f.on("/auth/token/partial", r -> SplitKit.json(200, answer));
            Realm r = f.realm(b -> b.split(true).shareSource(new SplitKit.MemShares(k.bundle(SplitKit.REALM))));

            TokenResponse out = r.auth().workloadLogin(WorkloadLoginRequest.of("id-token", "link-1"));
            String[] parts = out.accessToken().split("\\.");
            assertEquals(3, parts.length);
            assertTrue(SplitKit.verifies(k.pub, (parts[0] + "." + parts[1]).getBytes(StandardCharsets.UTF_8),
                    SplitKit.UB64.decode(parts[2])), "finished token does not verify");
            assertEquals("service", out.subjectType());
            assertEquals(1, f.reqs("/auth/token/partial").size());
            assertTrue(f.userMints().isEmpty(), "a split realm exchanged at /auth/token");
        }
    }

    @Test
    void SPEC17_4_exchange_logs_no_token() {
        List<String> lines = new ArrayList<>();
        System.Logger capture = new System.Logger() {
            @Override public String getName() { return "capture"; }
            @Override public boolean isLoggable(Level level) { return true; }
            @Override public void log(Level level, ResourceBundle bundle, String msg, Throwable thrown) {
                lines.add(msg + " " + thrown);
            }
            @Override public void log(Level level, ResourceBundle bundle, String format, Object... params) {
                lines.add(format + " " + Arrays.deepToString(params));
            }
        };
        Realm r = Realm.builder().sessionStore(new MemorySessionStore()).realmId("r-1").apiKey("rk")
                .baseUrl(fs.baseUrl).audience("acme.test").logger(capture).build();
        r.auth().workloadLogin(WorkloadLoginRequest.of("id-token", "link-1"));
        String all = String.join("\n", lines);
        assertTrue(all.contains("/auth/token"), "the exchange was not logged, so this proves nothing: " + all);
        assertFalse(all.contains("id-token"), "identity token logged");
        assertFalse(all.contains("at-workload"), "minted token logged");
    }

    /**
     * The clock moves past the 5s floor under which a platform token is never re-minted, so only the
     * never-resent list keeps the identity token from being sent twice (SPEC 4.0 rule 4b).
     */
    @Test
    void SPEC17_4_once() throws Exception {
        // {reply, the wire code of the error, details.server_code}
        Object[][] cases = {
                {err(401, "invalid_bearer"), "unauthorized", "invalid_bearer"},
                {bare401(), "unauthorized", null},
                {err(401, "binding_refused"), "binding_refused", null},
                {err(409, "assertion_replayed"), "assertion_replayed", null},
        };
        SplitKit.Key k = SplitKit.newKey("k1");
        for (boolean split : new boolean[] {false, true}) {
            String path = split ? "/auth/token/partial" : "/auth/token";
            for (Object[] c : cases) {
                try (SplitKit.Issuer f = new SplitKit.Issuer()) {
                    f.on(path, req -> (FakeServer.Reply) c[0]);
                    MovableClock clock = new MovableClock();
                    Realm r = f.realm(b -> {
                        b.clock(clock);
                        if (split) b.split(true).shareSource(new SplitKit.MemShares(k.bundle(SplitKit.REALM)));
                    });
                    // Mints the platform token; the call itself is answered 404.
                    assertThrows(RealmException.class, () -> r.federationBindings().list().page(PageOpts.empty()));
                    clock.now = clock.now.plusSeconds(10);

                    RealmException e = assertThrows(RealmException.class,
                            () -> r.auth().workloadLogin(WorkloadLoginRequest.of("id-token", "link-1")));
                    String what = path + " " + c[1];
                    assertEquals(1, f.reqs(path).stream().filter(s -> GRANT.equals(s.body().get("grant_type"))).count(),
                            "sent more than once: " + what);
                    assertEquals(1, f.reqs("/auth/token").stream()
                            .filter(s -> "platform_api_key".equals(s.body().get("grant_type"))).count(),
                            "platform mints: " + what);
                    assertEquals(c[1], e.getCode().wire());
                    assertEquals(c[2], e.getDetails().get("server_code"));
                }
            }
        }
    }

    private static final class MovableClock extends Clock {
        Instant now = Instant.now();
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @Test
    void SPEC17_4_whose_fault_registered_mint_code() {
        for (Object[] c : new Object[][] {
                {410, ErrorCode.REALM_SUSPENDED}, {403, ErrorCode.USER_SUSPENDED},
                {403, ErrorCode.TENANT_DISABLED}, {429, ErrorCode.RATE_LIMITED}}) {
            fs.recorded.clear();
            mintReply = err((int) c[0], ((ErrorCode) c[1]).wire());
            realm = Realm.builder().sessionStore(new MemorySessionStore())
                    .realmId("r-1").apiKey("rk").baseUrl(fs.baseUrl).audience("acme.test").build();
            RealmException e = refused();
            assertEquals(c[1], e.getCode());
            assertEquals(c[0], e.getHttpStatus());
            assertNull(e.getDetails().get("server_code"));
        }
    }

    @Test
    void SPEC17_4_whose_fault() {
        for (String code : new String[] {"invalid_bearer", "platform_bearer_required",
                "bff_bearer_invalid_tenant", "binding_requires_repository_ids"}) {
            exchangeReply = err(401, code);
            RealmException e = refused();
            assertEquals(ErrorCode.UNAUTHORIZED, e.getCode(), code);
            assertEquals(code, e.getDetails().get("server_code"));
        }
        exchangeReply = bare401();
        RealmException theirs = refused();
        assertEquals(ErrorCode.UNAUTHORIZED, theirs.getCode());
        assertNull(theirs.getDetails().get("server_code"), "a refused identity token names no cause");

        // A fresh handle each time: the platform token above is cached.
        for (Object[] c : new Object[][] {
                {err(401, "invalid_credentials"), "invalid_credentials"},
                {bare401(), "platform_token_unavailable"},
                {err(401, "unauthorized"), "platform_token_unavailable"}}) {
            fs.recorded.clear();
            mintReply = (FakeServer.Reply) c[0];
            realm = Realm.builder().sessionStore(new MemorySessionStore())
                    .realmId("r-1").apiKey("rk").baseUrl(fs.baseUrl).audience("acme.test").build();
            RealmException e = refused();
            assertEquals(ErrorCode.UNAUTHORIZED, e.getCode());
            assertEquals(401, e.getHttpStatus());
            assertEquals(c[1], e.getDetails().get("server_code"));
            assertTrue(exchanges().isEmpty());
        }
    }

    @Test
    void SPEC17_5_confirm_links() {
        fs.on("PATCH /tenants/t1/users/u1/role", (ex, body) -> {
            String q = ex.getRequestURI().getRawQuery();
            queries.add(String.valueOf(q));
            if ("confirm_links=true".equals(q)) {
                return FakeServer.Reply.json(200, Map.of("id", "u1", "role", "admin", "tenant_id", "t1"));
            }
            return FakeServer.Reply.json(409, Map.of("error", Map.of("code", "service_account_has_links",
                    "message", "has links", "active_links", 2)));
        });
        RealmException e = assertThrows(RealmException.class,
                () -> realm.tenants().updateUserRole("t1", "u1", "admin"));
        assertEquals(409, e.getHttpStatus());
        assertEquals(2L, e.getDetails().get("active_links"));
        assertThrows(RealmException.class, () -> realm.tenants().updateUserRole("t1", "u1", "admin", false));
        UpdateUserRoleResult ok = realm.tenants().updateUserRole("t1", "u1", "admin", true);
        assertEquals("admin", ok.role());
        assertEquals(List.of("null", "null", "confirm_links=true"), queries);
        assertEquals(Map.of("role", "admin"), fs.last().bodyAsMap());
    }

    @Test
    void SPEC17_6_codes() {
        for (String wire : new String[] {"binding_refused", "binding_owner_only",
                "binding_managers_only", "service_account_has_links"}) {
            ErrorCode c = ErrorCode.fromWire(wire);
            assertNotNull(c, wire + " is not registered");
            assertEquals(wire.toUpperCase(java.util.Locale.ROOT), c.name());
        }
    }
}
