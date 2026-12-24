package dev.realmid.sdk.middleware;

import dev.realmid.sdk.FakeServer;
import dev.realmid.sdk.Realm;
import dev.realmid.sdk.middleware.RealmFilterTest.FakeReq;
import dev.realmid.sdk.middleware.RealmFilterTest.FakeRes;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** SPEC 18.4: the filter's login answer relays not_opened and the marks, and omits an absent mark. */
class DirectoryRelayTest {
    @Test
    void loginRelaysNotOpenedAndTheMarks() throws Exception {
        try (FakeServer api = new FakeServer()) {
            api.on("POST /auth/login", (ex, body) -> {
                if (new String(body, StandardCharsets.UTF_8).contains("platform_api_key")) {
                    return FakeServer.Reply.json(200, Map.of("access_token", "pt", "refresh_token", "rt",
                            "expires_in", 300, "subject_type", "platform"));
                }
                String answer = """
                        {"refresh_token":"r","expires_in":900,"user":{"id":"u1"},"tenants":[
                          {"tenant_id":"t1","role":"member","directory_sign_in_required":true,
                           "directory":{"provider":"microsoft","domain":"globex.example"}},
                          {"tenant_id":"t2","role":"member"},
                          {"tenant_id":"t4","role":"member","directory_sign_in_required":true,
                           "directory":{"domain":"globex.example"}}],
                         "not_opened":[{"tenant_id":"t3","code":"contact_admin_required"}]}""";
                return new FakeServer.Reply(200, answer.getBytes(StandardCharsets.UTF_8), "application/json");
            });
            Realm realm = Realm.builder().sessionStore(new dev.realmid.sdk.session.MemorySessionStore())
                    .realmId("01HREALM").apiKey("rk").baseUrl(api.baseUrl).audience("acme.test").build();
            FakeReq req = new FakeReq("POST", "/login");
            req.body = "{\"method\":\"google\",\"provider_token\":\"x\"}".getBytes(StandardCharsets.UTF_8);
            FakeRes res = new FakeRes();
            realm.middleware().buildFilter().doFilter(req, res, (rq, rs) -> { throw new AssertionError(); });
            assertEquals(200, res.status);
            var json = FakeServer.M.readTree(res.bytes());
            assertEquals("t3", json.get("not_opened").get(0).get("tenant_id").asText());
            assertTrue(json.get("tenants").get(0).get("directory_sign_in_required").asBoolean());
            assertNull(json.get("tenants").get(1).get("directory_sign_in_required"));
            assertNull(json.get("tenants").get(1).get("directory"));
            // any company account: the absent provider stays absent
            assertEquals(1, json.get("tenants").get(2).get("directory").size());
        }
    }
}
