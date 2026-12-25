package dev.realmid.sdk.tenants;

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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** SPEC 18: an organization chooses, per domain, which company accounts open it. */
class SignInDirectoryTest {
    private static final String STATE = """
            {"available":["company","google","microsoft"],"domains":[
              {"domain":"globex.example","checked":true,"accounts":"microsoft","directory_id":"7f3c","since":"x",
               "people":15,"ready":-1,"with_password":3,"to_clear":1,"people_only_here":15},
              {"domain":"de.globex.example","checked":true,"ended":{"at":"x","side":"platform","from":"google"}},
              {"domain":"fr.globex.example","checked":false}],
             "members":{"ready":9,"other_account":3,"not_known":-1,"outside_address":22,"no_address":1,"exceptions":1}}""";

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

    private final List<String> seen = new ArrayList<>();
    private int status = 200;
    private String answer = STATE;

    /** Notes "METHOD path?query body" of every request and answers {@code status} with {@code answer}. */
    private void record(String... routes) {
        for (String route : routes) {
            fs.on(route, (ex, b) -> {
                String q = ex.getRequestURI().getRawQuery();
                String body = new String(b, StandardCharsets.UTF_8);
                seen.add(ex.getRequestMethod() + " " + ex.getRequestURI().getRawPath() + (q == null ? "" : "?" + q)
                        + (body.isEmpty() ? "" : " " + body));
                return raw(status, answer);
            });
        }
    }

    @Test
    void theFourCallsTheirPathsAndBodies() {
        String one = "/tenants/t1/sign-in/domains/globex.example";
        record("GET /tenants/t1/sign-in/domains", "PUT " + one, "DELETE " + one);
        TenantSignInClient s = realm.tenants().signIn();
        SignInDomains got = s.domains("t1");
        SignInDomains.Domain d = got.domains().get(0);
        assertEquals("microsoft", d.accounts());
        assertEquals("7f3c", d.directoryId());
        assertEquals(-1, d.ready());
        assertEquals(15, d.people());
        assertEquals(new SignInDomains.Domain("globex.example", true, "microsoft", "7f3c", "x", null, 15, -1, 3, 1, 15), d);
        assertEquals(new SignInDomains.Members(9, 3, -1, 22, 1, 1), got.members());
        assertNull(got.domains().get(1).accounts());
        assertNull(got.domains().get(1).people());
        assertEquals(new SignInDomains.Ended("x", "platform", "google"), got.domains().get(1).ended());
        assertEquals(-1, got.members().notKnown());
        assertNull(got.ownerNotified());
        s.setDomain("t1", "globex.example", "google");
        s.setDomain("t1", "globex.example", "microsoft", "7f3c");
        answer = "{\"available\":[],\"domains\":[],\"owner_notified\":false}";
        SignInDomains removed = s.removeChoice("t1", "globex.example");
        assertNull(removed.members());
        assertEquals(Boolean.FALSE, removed.ownerNotified());
        assertEquals(List.of("GET /tenants/t1/sign-in/domains",
                "PUT " + one + " {\"accounts\":\"google\"}",
                "PUT " + one + " {\"accounts\":\"microsoft\",\"directory_id\":\"7f3c\"}",
                "DELETE " + one), seen);
        status = 409;
        answer = "{\"error\":{\"code\":\"directory_not_available\",\"message\":\"m\",\"reason\":\"directory_moved\"}}";
        RealmException e = assertThrows(RealmException.class,
                () -> s.setDomain("t1", "globex.example", "microsoft", "old"));
        assertEquals(ErrorCode.DIRECTORY_NOT_AVAILABLE, e.getCode());
        assertEquals("directory_moved", e.getDetails().get("reason"));
    }

    @Test
    void anAnswerThatIsWrappedOrLacksAListIsAnError() {
        record("GET /tenants/t1/sign-in/domains", "GET /tenants/t1/sign-in/domains/globex.example/preview");
        for (String wire : List.of("{\"data\":" + STATE + "}", "{\"domains\":[]}", "{\"available\":[]}")) {
            answer = wire;
            RealmException e = assertThrows(RealmException.class, () -> realm.tenants().signIn().domains("t1"));
            assertEquals(ErrorCode.SERVER_ERROR, e.getCode());
            e = assertThrows(RealmException.class,
                    () -> realm.tenants().signIn().preview("t1", "globex.example", "google"));
            assertEquals(ErrorCode.SERVER_ERROR, e.getCode());
        }
    }

    @Test
    void firebaseSignInIsReadAndIsFalseWhenLeftOut() {
        record("GET /tenants/t1/sign-in/domains");
        answer = "{\"available\":[\"company\"],\"firebase_sign_in\":true,\"domains\":[]}";
        assertEquals(true, realm.tenants().signIn().domains("t1").firebaseSignIn());
        answer = "{\"available\":[\"company\"],\"domains\":[]}";
        assertEquals(false, realm.tenants().signIn().domains("t1").firebaseSignIn());
    }

    @Test
    void aCountThatDidNotComeIsUnknownNeverZero() {
        record("GET /tenants/t1/sign-in/domains", "GET /tenants/t1/sign-in/domains/globex.example/preview");
        answer = "{\"available\":[],\"domains\":[],\"members\":{\"ready\":2,\"exceptions\":null}}";
        assertEquals(new SignInDomains.Members(2, -1, -1, -1, -1, -1), realm.tenants().signIn().domains("t1").members());
        answer = "{\"domain\":\"globex.example\"}";
        SignInPreview p = realm.tenants().signIn().preview("t1", "globex.example", "none");
        assertEquals(-1, p.people());
        assertEquals(-1, p.shutOutElsewhere());
    }

    @Test
    void thePreviewWithAChoiceAndWithNone() {
        String path = "/tenants/t1/sign-in/domains/globex.example/preview";
        record("GET " + path);
        answer = "{\"domain\":\"globex.example\",\"accounts\":\"microsoft\",\"directory_id\":\"91ab\",\"people\":15,"
                + "\"ready\":3,\"with_password\":12,\"to_clear\":-1,\"shut_out_elsewhere\":-1,\"locks_you_out\":true,"
                + "\"reason\":\"locks_you_out\"}";
        SignInPreview p = realm.tenants().signIn().preview("t1", "globex.example", "microsoft");
        assertEquals(new SignInPreview("globex.example", "microsoft", "91ab", 15, 3, 12, -1, -1, true,
                "locks_you_out", null), p);
        answer = "{\"domain\":\"globex.example\",\"people\":15,\"shut_out_elsewhere\":15}";
        SignInPreview none = realm.tenants().signIn().preview("t1", "globex.example", "none");
        assertNull(none.ready());
        assertNull(none.withPassword());
        assertNull(none.toClear());
        assertFalse(none.locksYouOut());
        assertEquals(15, none.shutOutElsewhere());
        assertEquals(List.of("GET " + path + "?accounts=microsoft", "GET " + path + "?accounts=none"), seen);
    }

    @Test
    void anInvitationOfARoleThatWaits() {
        fs.on("POST /tenants/t1/invitations", (ex, b) -> raw(200, "{\"id\":\"u1\",\"identifier\":\"dana@globex.example\","
                + "\"status\":\"pending\",\"expires_at\":0,\"joins_by_domain\":true,\"domain\":\"globex.example\"}"));
        Invitation got = realm.tenants().invitations().create("t1", InvitationCreate.of("dana@globex.example"));
        assertTrue(got.joinsByDomain());
        assertEquals("globex.example", got.domain());
        assertEquals(0L, got.expiresAt());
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
    void platformClearsTheOwnersOldLink() {
        record("POST /tenants/t1/sign-in/owner-link/clear");
        answer = "{\"status\":\"cleared\",\"providers\":[\"microsoft\"],\"owner_notified\":false}";
        SignInOwnerLinkCleared done = realm.tenants().signIn().clearOwnerLink("t1");
        assertEquals("cleared", done.status());
        assertEquals(List.of("microsoft"), done.providers());
        assertEquals(Boolean.FALSE, done.ownerNotified());
        answer = "{\"status\":\"nothing_to_clear\"}";
        SignInOwnerLinkCleared none = realm.tenants().signIn().clearOwnerLink("t1");
        assertEquals("nothing_to_clear", none.status());
        assertNull(none.providers());
        assertNull(none.ownerNotified());
        status = 409;
        answer = "{\"error\":{\"code\":\"owner_link_not_clearable\",\"message\":\"m\",\"reason\":\"rule_is_on\"}}";
        RealmException e = assertThrows(RealmException.class, () -> realm.tenants().signIn().clearOwnerLink("t1"));
        assertEquals(ErrorCode.OWNER_LINK_NOT_CLEARABLE, e.getCode());
        assertEquals("rule_is_on", e.getDetails().get("reason"));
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
            String item = "";
            if (q.contains("show=to_clear")) item = "{\"user_id\":\"u1\",\"contact_id\":\"c1\",\"account\":\"not_known\"}";
            else if (q.contains("show=other_ways")) item = "{\"user_id\":\"u4\",\"why\":\"no_choice\",\"domain\":\"de.globex.example\"}";
            else if (q.contains("show=shut_out")) item = "{\"user_id\":\"u5\",\"address\":\"dana@de.globex.example\"}";
            else if (q.contains("user_id=u1")) item = "{\"user_id\":\"u1\",\"standing\":\"other_account\",\"covered\":true}";
            return raw(200, "{\"items\":[" + item + "],\"next_cursor\":null}");
        });
        TenantSignInClient s = realm.tenants().signIn();
        List<SignInExemption> all = s.exceptions("t1").stream().toList();
        assertEquals(List.of("password"), all.get(0).otherWays());
        assertNull(all.get(1).otherWays());
        assertEquals(List.of(), s.addException("t1", "u2").otherWays());
        assertEquals("removed", s.removeException("t1", "u2").status());
        assertEquals("c1", s.membersToClear("t1").stream().toList().get(0).contactId());
        s.membersToClear("t1", "de.globex.example").stream().toList();
        assertEquals("no_choice", s.membersWithOtherWays("t1").stream().toList().get(0).why());
        s.membersWithOtherWays("t1", "de.globex.example").stream().toList();
        assertEquals("dana@de.globex.example",
                s.membersShutOut("t1", "globex.example", "none").stream().toList().get(0).address());
        assertTrue(s.member("t1", "u1").orElseThrow().covered());
        assertTrue(s.member("t1", "u9").isEmpty());
        assertEquals(List.of("show=to_clear", "show=to_clear&domain=de.globex.example", "show=other_ways", "show=other_ways&domain=de.globex.example",
                "show=shut_out&domain=globex.example&accounts=none", "user_id=u1", "user_id=u9"),
                queries.stream().map(q -> q.replaceAll("&limit=\\d+", "")).toList());
    }

    @Test
    void refusalIsTypedWithItsFieldsAndAnAbsentProviderIsNull() {
        for (String provider : new String[] {"microsoft", null}) {
            fs.on("GET /tenants/t1/sign-in/domains", (ex, b) -> raw(403,
                    "{\"error\":{\"code\":\"directory_sign_in_required\",\"message\":\"m\",\"tenant_id\":\"t1\","
                    + (provider == null ? "" : "\"provider\":\"" + provider + "\",")
                    + "\"domain\":\"globex.example\"}}"));
            DirectorySignInRequiredException e = assertThrows(DirectorySignInRequiredException.class,
                    () -> realm.tenants().signIn().domains("t1"));
            assertEquals("t1", e.tenantId());
            assertEquals(provider, e.provider());
            assertEquals("globex.example", e.domain());
            assertEquals(ErrorCode.DIRECTORY_SIGN_IN_REQUIRED, e.getCode());
            assertTrue(RealmException.directoryTyped(e.getCode(), "m", 403, e.getDetails())
                    instanceof DirectorySignInRequiredException);
        }
    }

    @Test
    void theCodesAreRegisteredAndTheDroppedOnesAreNot() {
        for (String code : List.of("directory_sign_in_required", "directory_not_available", "directory_lookup_failed",
                "invalid_accounts", "sign_in_choice_set", "admin_organization", "invalid_show", "request_changed",
                "directory_address_restricted", "owner_link_not_clearable", "joins_by_domain", "not_signed_in_yet",
                "owner_changed")) {
            assertNotNull(ErrorCode.fromWire(code), code);
            assertEquals(code, ErrorCode.fromWire(code).wire());
        }
        for (String code : List.of("directory_changed", "directory_already_named", "directory_not_found",
                "domain_not_includable", "domain_required")) {
            assertNull(ErrorCode.fromWire(code), code);
        }
    }

    @Test
    void marksAndNotOpenedDecodeAndAnAbsentProviderStaysAbsent() throws IOException {
        Session s = FakeServer.M.readValue("""
                {"refresh_token":"r","tenants":[{"tenant_id":"t1","role":"member","directory_sign_in_required":true,
                   "directory":{"provider":"microsoft","domain":"globex.example"}},{"tenant_id":"t2","role":"member"},
                   {"tenant_id":"t4","role":"member","directory_sign_in_required":true,"directory":{"domain":"globex.example"}}],
                 "not_opened":[{"tenant_id":"t3","display_name":"Initech","code":"contact_admin_required"}]}""", Session.class);
        assertTrue(s.tenants().get(0).directorySignInRequired());
        assertEquals("microsoft", s.tenants().get(0).directory().provider());
        assertFalse(s.tenants().get(1).directorySignInRequired());
        assertNull(s.tenants().get(1).directory());
        assertNull(s.tenants().get(2).directory().provider());
        assertEquals("{\"domain\":\"globex.example\"}",
                FakeServer.M.writeValueAsString(s.tenants().get(2).directory()));
        assertEquals("contact_admin_required", s.notOpened().get(0).code());
        // survives the copies made after the first answer
        assertEquals(1, s.withoutAccessToken().notOpened().size());
        assertEquals(1, s.withRevokedSids(List.of()).notOpened().size());
    }

    @Test
    void thePreviewsOtherWaysAndTheNamesAfterAChoiceNotMadeYet() {
        record("GET /tenants/t1/sign-in/domains/globex.example/preview");
        TenantSignInClient s = realm.tenants().signIn();
        answer = "{\"domain\":\"globex.example\",\"people\":15,\"shut_out_elsewhere\":0,\"other_ways\":9}";
        assertEquals(9, s.preview("t1", "globex.example", "google").otherWays());
        answer = "{\"domain\":\"globex.example\",\"people\":15,\"shut_out_elsewhere\":0}";
        assertNull(s.preview("t1", "globex.example", "none").otherWays());
        List<String> queries = new ArrayList<>();
        fs.on("GET /tenants/t1/sign-in/directory-members", (ex, b) -> {
            String q = ex.getRequestURI().getRawQuery();
            queries.add(q.replaceAll("&limit=\\d+", ""));
            String item = q.contains("show=not_ready")
                    ? "{\"user_id\":\"u1\",\"name\":\"Hans\",\"address\":\"hans@globex.example\",\"with_password\":true}"
                    : "";
            return raw(200, "{\"items\":[" + item + "],\"next_cursor\":null}");
        });
        assertEquals(new SignInMemberNotReady("u1", "Hans", "hans@globex.example", true, false),
                s.membersNotReady("t1", "globex.example").stream().toList().get(0));
        s.membersNotReady("t1", "globex.example", "google").stream().toList();
        s.membersToClear("t1", "globex.example", "google").stream().toList();
        s.membersWithOtherWays("t1", "globex.example", "google").stream().toList();
        assertEquals(List.of("show=not_ready&domain=globex.example",
                "show=not_ready&domain=globex.example&accounts=google",
                "show=to_clear&domain=globex.example&accounts=google",
                "show=other_ways&domain=globex.example&accounts=google"), queries);
    }

}
