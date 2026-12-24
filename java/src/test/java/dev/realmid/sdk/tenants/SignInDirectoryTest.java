package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.databind.JsonNode;
import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.FakeServer;
import dev.realmid.sdk.Realm;
import dev.realmid.sdk.RealmException;
import dev.realmid.sdk.auth.AuthClient;
import dev.realmid.sdk.auth.Session;
import dev.realmid.sdk.DirectorySignInRequiredException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** SPEC 18: an organization names its directory. */
class SignInDirectoryTest {
    private static final String STATE = """
            {"items":[{"id":"d1","provider":"microsoft","directory_id":"7f3c","domain":"globex.example",
              "added_at":"2027-01-03T10:00:00Z","added_by":{"id":"u1","name":"Priya Shah"}}],
             "yours":{"can_add":false,"reason":"already_named"},"accepted_domains":[],
             "members":{"ready":9,"other_account":3,"not_known":-1,"outside_address":4,"no_address":1,"exceptions":1},
             "domains":[{"domain":"de.globex.example","checked":false,"people_only_here":3}]}""";

    private FakeServer fs;
    private Realm realm;

    @BeforeEach
    void setUp() throws IOException {
        fs = new FakeServer();
        fs.on("POST /auth/token", (ex, body) -> FakeServer.Reply.json(200,
                Map.of("access_token", "pt", "refresh_token", "rt", "expires_in", 300, "subject_type", "platform")));
        realm = Realm.builder().sessionStore(new dev.realmid.sdk.session.MemorySessionStore())
                .realmId("01HREALM")
                .apiKey("rk")
                .baseUrl(fs.baseUrl)
                .audience("acme.test")
                .httpClient(HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build())
                .build();
    }

    @AfterEach
    void tearDown() { fs.close(); }

    private static FakeServer.Reply raw(int status, String json) {
        return new FakeServer.Reply(status, json.getBytes(StandardCharsets.UTF_8), "application/json");
    }

    @Test
    void aStateWithoutItemsIsAnErrorNeverRuleOff() {
        fs.on("GET /tenants/t1/sign-in/directories", (ex, b) -> raw(200, "{\"data\":" + STATE + "}"));
        RealmException e = assertThrows(RealmException.class, () -> realm.tenants().signIn().directories("t1"));
        assertEquals(ErrorCode.SERVER_ERROR, e.getCode());
    }

    private static final String REFUSAL =
            "{\"error\":{\"code\":\"directory_sign_in_required\",\"message\":\"m\",\"tenant_id\":\"t1\",\"provider\":\"microsoft\",\"domain\":\"globex.example\"}}";

    @Test
    void signInOfTheOnlyOrganizationThrowsTheTypedErrorAndKeepsTheSession() {
        fs.on("POST /auth/token", (ex, b) -> {
            if (new String(b, StandardCharsets.UTF_8).contains("platform_api_key")) {
                return FakeServer.Reply.json(200, Map.of("access_token", "pt", "refresh_token", "rt",
                        "expires_in", 300, "subject_type", "platform"));
            }
            return raw(403, REFUSAL);
        });
        fs.on("POST /auth/login", (ex, b) -> new String(b, StandardCharsets.UTF_8).contains("platform_api_key")
                ? FakeServer.Reply.json(200, Map.of("access_token", "pt", "refresh_token", "rt",
                        "expires_in", 300, "subject_type", "platform"))
                : raw(200, "{\"refresh_token\":\"r\",\"expires_in\":900,\"user\":{\"id\":\"u1\"},\"tenants\":[{\"tenant_id\":\"t1\",\"role\":\"member\"}]}"));
        DirectorySignInRequiredException e = assertThrows(DirectorySignInRequiredException.class,
                () -> realm.auth().login(new dev.realmid.sdk.auth.LoginRequest("google", "x", null, null)));
        assertEquals("t1", e.tenantId());
        assertEquals("r", e.session().refreshToken());
    }

    @Test
    void typedAlsoFromAStoredRefreshOutcome() {
        java.util.concurrent.atomic.AtomicInteger hits = new java.util.concurrent.atomic.AtomicInteger();
        fs.on("POST /auth/token", (ex, b) -> {
            if (new String(b, StandardCharsets.UTF_8).contains("platform_api_key")) {
                return FakeServer.Reply.json(200, Map.of("access_token", "pt", "refresh_token", "rt",
                        "expires_in", 300, "subject_type", "platform"));
            }
            hits.incrementAndGet();
            return raw(403, REFUSAL);
        });
        for (int i = 0; i < 2; i++) {
            DirectorySignInRequiredException e = assertThrows(DirectorySignInRequiredException.class,
                    () -> realm.auth().token(new dev.realmid.sdk.auth.TokenRequest("rtok", "t1", null, null)), "call " + i);
            assertEquals("globex.example", e.domain());
        }
        assertEquals(1, hits.get(), "the second answer must come from the stored outcome");
    }

    @Test
    void includesACheckedDomainAndKeepsMinusOne() throws IOException {
        List<String> bodies = new ArrayList<>();
        String state = """
                {"items":[],"accepted_domains":[],"domains":[
                  {"domain":"de.globex.example","checked":true,"included":false,"people_only_here":15,
                   "waiting":{"people":-1,"ready":-1,"with_password":-1,"to_clear":-1,"locks_you_out":true}},
                  {"domain":"fr.globex.example","checked":false,"people_only_here":3}]}""";
        fs.on("POST /tenants/t1/sign-in/directories/d1/domains", (ex, b) -> {
            bodies.add(new String(b, StandardCharsets.UTF_8));
            return raw(200, state);
        });
        fs.on("POST /tenants/t1/sign-in/directories", (ex, b) -> {
            bodies.add(new String(b, StandardCharsets.UTF_8));
            return raw(200, state);
        });
        TenantSignInClient s = realm.tenants().signIn();
        SignInDirectories got = s.includeDomain("t1", "d1", "de.globex.example");
        assertEquals("de.globex.example", FakeServer.M.readTree(bodies.get(0)).get("domain").asText());
        assertEquals(Boolean.FALSE, got.domains().get(0).included());
        SignInDirectories.Waiting w = got.domains().get(0).waiting();
        assertEquals(List.of(-1, -1, -1, -1), List.of(w.people(), w.ready(), w.withPassword(), w.toClear()));
        assertTrue(w.locksYouOut());
        assertNull(got.domains().get(1).included());
        assertNull(got.domains().get(1).waiting());
        s.addDirectory("t1", "microsoft", "7f3c", List.of());
        assertNull(FakeServer.M.readTree(bodies.get(1)).get("include_domains"));
        s.addDirectory("t1", "microsoft", "7f3c", List.of("de.globex.example"));
        assertEquals("de.globex.example", FakeServer.M.readTree(bodies.get(2)).get("include_domains").get(0).asText());
        fs.on("POST /tenants/t1/sign-in/directories/d1/domains", (ex, b) -> raw(409,
                "{\"error\":{\"code\":\"domain_not_includable\",\"message\":\"m\",\"domain\":\"de.globex.example\",\"reason\":\"rule_is_off\"}}"));
        RealmException e = assertThrows(RealmException.class, () -> s.includeDomain("t1", "d1", "de.globex.example"));
        assertEquals("domain_not_includable", e.getCode().wire());
        assertEquals("de.globex.example", e.getDetails().get("domain"));
        assertEquals("rule_is_off", e.getDetails().get("reason"));
        for (String code : List.of("domain_not_includable", "domain_required", "directory_not_found")) {
            assertEquals(code, ErrorCode.fromWire(code).wire());
        }
    }

    @Test
    void platformClearsTheOwnersOldLink() {
        String[] answer = {"{\"status\":\"cleared\",\"provider\":\"microsoft\",\"owner_notified\":false}"};
        int[] status = {200};
        fs.on("POST /tenants/t1/sign-in/owner-link/clear", (ex, b) -> raw(status[0], answer[0]));
        SignInOwnerLinkCleared done = realm.tenants().signIn().clearOwnerLink("t1");
        assertEquals("cleared", done.status());
        assertEquals("microsoft", done.provider());
        assertEquals(Boolean.FALSE, done.ownerNotified());
        answer[0] = "{\"status\":\"nothing_to_clear\"}";
        SignInOwnerLinkCleared none = realm.tenants().signIn().clearOwnerLink("t1");
        assertEquals("nothing_to_clear", none.status());
        assertNull(none.provider());
        assertNull(none.ownerNotified());
        status[0] = 409;
        answer[0] = "{\"error\":{\"code\":\"owner_link_not_clearable\",\"message\":\"m\",\"reason\":\"rule_is_on\"}}";
        RealmException e = assertThrows(RealmException.class, () -> realm.tenants().signIn().clearOwnerLink("t1"));
        assertEquals("owner_link_not_clearable", e.getCode().wire());
        assertEquals("rule_is_on", e.getDetails().get("reason"));
    }

    @Test
    void directoriesKeepMinusOne() {
        for (String wire : List.of(STATE)) {
            fs.on("GET /tenants/t1/sign-in/directories", (ex, b) -> raw(200, wire));
            SignInDirectories s = realm.tenants().signIn().directories("t1");
            assertEquals("7f3c", s.items().get(0).directoryId());
            assertEquals("Priya Shah", s.items().get(0).addedBy().name());
            assertEquals(-1, s.members().notKnown());
            assertEquals("already_named", s.yours().reason());
            assertEquals(3, s.domains().get(0).peopleOnlyHere());
            assertNull(s.ownerNotified());
        }
    }

    @Test
    void addAndRemoveDirectoryAndThePlatformSide() throws IOException {
        List<String> bodies = new ArrayList<>();
        fs.on("POST /tenants/t1/sign-in/directories", (ex, b) -> {
            bodies.add(new String(b, StandardCharsets.UTF_8));
            return raw(200, STATE);
        });
        fs.on("DELETE /tenants/t1/sign-in/directories/d1", (ex, b) -> raw(200,
                "{\"items\":[],\"accepted_domains\":[],\"last_removed\":{\"at\":\"x\",\"side\":\"platform\"},\"owner_notified\":false}"));
        realm.tenants().signIn().addDirectory("t1", "microsoft", "7f3c");
        JsonNode sent = FakeServer.M.readTree(bodies.get(0));
        assertEquals("microsoft", sent.get("provider").asText());
        assertEquals("7f3c", sent.get("directory_id").asText());
        SignInDirectories s = realm.tenants().signIn().removeDirectory("t1", "d1");
        // absent for the platform's side, never zero
        assertNull(s.members());
        assertNull(s.yours());
        assertNull(s.domains());
        assertEquals(Boolean.FALSE, s.ownerNotified());
        assertEquals("platform", s.lastRemoved().side());
    }

    @Test
    void exceptionsAndMembers() {
        fs.on("GET /tenants/t1/sign-in/exceptions", (ex, b) -> raw(200,
                "{\"items\":[{\"user_id\":\"u1\",\"other_ways\":[\"password\"]},{\"user_id\":\"u3\",\"other_ways\":null}],\"next_cursor\":null}"));
        fs.on("POST /tenants/t1/sign-in/exceptions", (ex, b) -> raw(200,
                "{\"user_id\":\"u2\",\"other_ways\":[]}"));
        fs.on("DELETE /tenants/t1/sign-in/exceptions/u2", (ex, b) -> raw(200, "{\"status\":\"removed\"}"));
        List<String> queries = new ArrayList<>();
        fs.on("GET /tenants/t1/sign-in/directory-members", (ex, b) -> {
            String q = ex.getRequestURI().getRawQuery();
            queries.add(q);
            if (q.contains("show=to_clear")) return raw(200, "{\"items\":[{\"user_id\":\"u1\",\"contact_id\":\"c1\",\"account\":\"not_known\"}],\"next_cursor\":null}");
            if (q.contains("show=other_ways")) return raw(200, "{\"items\":[{\"user_id\":\"u4\",\"why\":\"unchecked_domain\",\"domain\":\"de.globex.example\"}],\"next_cursor\":null}");
            if (q.contains("user_id=u1")) return raw(200, "{\"items\":[{\"user_id\":\"u1\",\"standing\":\"other_account\",\"covered\":true}],\"next_cursor\":null}");
            return raw(200, "{\"items\":[],\"next_cursor\":null}");
        });
        TenantSignInClient s = realm.tenants().signIn();
        List<SignInExemption> all = s.exceptions("t1").stream().toList();
        assertEquals(List.of("password"), all.get(0).otherWays());
        assertNull(all.get(1).otherWays());
        assertEquals(List.of(), s.addException("t1", "u2").otherWays());
        assertEquals("removed", s.removeException("t1", "u2").status());
        assertEquals("c1", s.membersToClear("t1").stream().toList().get(0).contactId());
        assertEquals("de.globex.example", s.membersWithOtherWays("t1").stream().toList().get(0).domain());
        assertTrue(s.member("t1", "u1").orElseThrow().covered());
        assertTrue(s.member("t1", "u9").isEmpty());
    }

    @Test
    void refusalIsTypedWithItsFields() {
        fs.on("GET /tenants/t1/sign-in/directories", (ex, b) -> raw(403,
                "{\"error\":{\"code\":\"directory_sign_in_required\",\"message\":\"m\",\"tenant_id\":\"t1\",\"provider\":\"microsoft\",\"domain\":\"globex.example\"}}"));
        DirectorySignInRequiredException e = assertThrows(DirectorySignInRequiredException.class,
                () -> realm.tenants().signIn().directories("t1"));
        assertEquals("t1", e.tenantId());
        assertEquals("microsoft", e.provider());
        assertEquals("globex.example", e.domain());
        assertEquals(ErrorCode.DIRECTORY_SIGN_IN_REQUIRED, e.getCode());
        assertTrue(RealmException.directoryTyped(e.getCode(), "m", 403, e.getDetails())
                instanceof DirectorySignInRequiredException);
        for (String code : List.of("directory_sign_in_required", "directory_not_available", "directory_changed",
                "directory_already_named", "admin_organization", "directory_not_found", "directory_address_restricted")) {
            assertEquals(code, ErrorCode.fromWire(code).wire());
        }
    }

    @Test
    void marksAndNotOpenedDecode() throws IOException {
        Session s = FakeServer.M.readValue("""
                {"refresh_token":"r","tenants":[{"tenant_id":"t1","role":"member","directory_sign_in_required":true,
                   "directory":{"provider":"microsoft","domain":"globex.example"}},{"tenant_id":"t2","role":"member"}],
                 "not_opened":[{"tenant_id":"t3","display_name":"Initech","code":"contact_admin_required"}]}""", Session.class);
        assertTrue(s.tenants().get(0).directorySignInRequired());
        assertEquals("globex.example", s.tenants().get(0).directory().domain());
        assertFalse(s.tenants().get(1).directorySignInRequired());
        assertNull(s.tenants().get(1).directory());
        assertEquals("contact_admin_required", s.notOpened().get(0).code());
        // survives the copies made after the first answer
        assertEquals(1, s.withoutAccessToken().notOpened().size());
        assertEquals(1, s.withRevokedSids(List.of()).notOpened().size());
    }
}
