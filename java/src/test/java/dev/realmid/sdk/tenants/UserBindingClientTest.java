package dev.realmid.sdk.tenants;

import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.FakeServer;
import dev.realmid.sdk.Realm;
import dev.realmid.sdk.RealmException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.http.HttpClient;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** ADR-080 Phase B — delink / hand-back / drift-reject-hard + contact_admin_required. */
class UserBindingClientTest {
    private FakeServer fs;
    private Realm realm;

    @BeforeEach
    void setUp() throws IOException {
        fs = new FakeServer();
        fs.on("POST /auth/login", (ex, body) -> FakeServer.Reply.json(200,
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

    @Test
    void delinkContactPostsRouteAndParsesResult() {
        fs.onJson("POST /tenants/t1/users/u1/contacts/c7/delink", (body, rec) -> {
            assertEquals("Bearer pt", rec.header("authorization"));
            // ADR-126 O-9 / P1 (SPEC §16): exactly {reason, method} is sent.
            assertEquals(Map.of("reason", "not_this_person", "method", "microsoft"), body);
            return FakeServer.Reply.json(200, Map.of(
                    "status", "delinked", "contact_id", "c7", "revoked_bindings", 2, "reason", "not_this_person",
                    "passkeys_revoked", 2, "sessions_revoked", 3,
                    "disowned", Map.of("method", "microsoft", "provider_uid", "ms-uid-9")));
        });
        DelinkContactResult r = realm.tenants().users().delinkContact("t1", "u1", "c7", DelinkReason.NOT_THIS_PERSON, "microsoft");
        assertEquals("delinked", r.status());
        assertEquals("c7", r.contactId());
        assertEquals(2L, r.revokedBindings());
        assertEquals("not_this_person", r.reason());
        assertEquals(2L, r.passkeysRevoked());
        assertEquals(3L, r.sessionsRevoked());
        assertEquals(new DisownedLogin("microsoft", "ms-uid-9"), r.disowned());
    }

    // S8 (ADR-126 R3-Q3 / RQ-B): the no-op answer decodes disowned to null, counts 0.
    @Test
    void delinkNoOpDecodesDisownedNull() {
        fs.onJson("POST /tenants/t1/users/u1/contacts/c7/delink", (body, rec) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("status", "delinked"); m.put("contact_id", "c7"); m.put("revoked_bindings", 0);
            m.put("reason", "not_this_person"); m.put("passkeys_revoked", 0); m.put("sessions_revoked", 0);
            m.put("disowned", null);
            return FakeServer.Reply.json(200, m);
        });
        DelinkContactResult r = realm.tenants().users().delinkContact("t1", "u1", "c7", DelinkReason.NOT_THIS_PERSON, "github");
        assertNull(r.disowned());
        assertEquals(0L, r.passkeysRevoked());
        assertEquals(0L, r.sessionsRevoked());
    }

    // S7 (ADR-126 K, SPEC §16.1): reason only when set, never a method; the result carries the counts.
    @Test
    void updateContactSendsReasonOnlyWhenSetAndDecodesCounts() {
        java.util.List<Map<String, Object>> bodies = new java.util.ArrayList<>();
        fs.onJson("PATCH /tenants/t1/users/u9", (body, rec) -> {
            bodies.add(new LinkedHashMap<>(body));
            boolean reasoned = body.get("reason") != null;
            return FakeServer.Reply.json(200, Map.of("id", "u9", "email", "a@x.test", "status", "active", "role", "member",
                    "passkeys_revoked", reasoned ? 2 : 0, "sessions_revoked", reasoned ? 3 : 0, "disowned", java.util.List.of()));
        });
        UpdateContactResult plain = realm.tenants().users().updateContact("t1", "u9", UpdateContactInput.ofEmail("a@x.test"));
        assertFalse(bodies.get(0).containsKey("reason"), "no reason set: the body must not carry one");
        assertEquals("u9", plain.user().id());
        assertEquals(0, plain.passkeysRevoked());
        assertEquals(0, plain.sessionsRevoked());

        UpdateContactResult res = realm.tenants().users().updateContact("t1", "u9",
                UpdateContactInput.ofEmail("a@x.test").withReason("not_this_person"));
        assertEquals("not_this_person", bodies.get(1).get("reason"));
        assertFalse(bodies.get(1).containsKey("method"), "the address edit takes no method");
        assertEquals(2, res.passkeysRevoked());
        assertEquals(3, res.sessionsRevoked());
    }

    // S9 (ADR-126 OQ-i, SPEC §16.1): disowned is a LIST of DisownedLogin; [] is empty, never null.
    @Test
    void updateContactDecodesDisownedList() {
        fs.onJson("PATCH /tenants/t1/users/u9", (body, rec) -> {
            if (body.get("reason") != null) {
                return FakeServer.Reply.json(200, Map.of("id", "u9", "passkeys_revoked", 1, "sessions_revoked", 1,
                        "disowned", java.util.List.of(Map.of("method", "google", "provider_uid", "g1"),
                                Map.of("method", "microsoft", "provider_uid", "m2"))));
            }
            return FakeServer.Reply.json(200, Map.of("id", "u9", "passkeys_revoked", 0, "sessions_revoked", 0, "disowned", java.util.List.of()));
        });
        UpdateContactResult two = realm.tenants().users().updateContact("t1", "u9",
                UpdateContactInput.ofEmail("a@x.test").withReason("not_this_person"));
        assertEquals(java.util.List.of(new DisownedLogin("google", "g1"), new DisownedLogin("microsoft", "m2")), two.disowned());
        UpdateContactResult none = realm.tenants().users().updateContact("t1", "u9", UpdateContactInput.ofEmail("a@x.test"));
        assertTrue(none.disowned() != null && none.disowned().isEmpty(), "[] must decode to an empty list, never null");
    }

    @Test
    void handBackPostsFromUserIdAndParsesResult() {
        fs.onJson("POST /tenants/t1/users/uold/hand-back", (body, rec) -> {
            assertEquals("unew", body.get("from_user_id"));
            assertEquals("Bearer pt", rec.header("authorization"));
            return FakeServer.Reply.json(200, Map.of(
                    "status", "handed_back", "user_id", "uold", "email", "a@b.co"));
        });
        HandBackResult r = realm.tenants().users().handBack("t1", "uold", "unew");
        assertEquals("handed_back", r.status());
        assertEquals("uold", r.userId());
        assertEquals("a@b.co", r.email());
    }

    @Test
    void rejectSoftSendsNoBody() {
        fs.on("POST /tenants/t1/contact-drift-reviews/rev1/reject", (ex, body) -> {
            assertTrue(body == null || body.length == 0, "soft reject sends no body");
            return FakeServer.Reply.json(200, Map.of("id", "rev1", "status", "rejected", "mode", "soft"));
        });
        DriftRejectResult r = realm.tenants().driftReviews().reject("t1", "rev1");
        assertEquals("soft", r.mode());
        assertFalse(r.parked());
    }

    @Test
    void rejectHardSendsHardTrueAndParsesParked() {
        fs.onJson("POST /tenants/t1/contact-drift-reviews/rev1/reject", (body, rec) -> {
            assertEquals(Boolean.TRUE, body.get("hard"));
            return FakeServer.Reply.json(200, Map.of(
                    "id", "rev1", "status", "rejected", "mode", "hard", "parked", true, "revoked_bindings", 1,
                    "passkeys_revoked", 4, "sessions_revoked", 5));
        });
        DriftRejectResult r = realm.tenants().driftReviews().rejectHard("t1", "rev1");
        // ADR-126 J: both counts of the hard reject are decoded.
        assertEquals(4L, r.passkeysRevoked());
        assertEquals(5L, r.sessionsRevoked());
        assertEquals("hard", r.mode());
        assertTrue(r.parked());
        assertEquals(1L, r.revokedBindings());
    }

    /**
     * The issuer's login 409 uses the FLAT envelope { "error": "<msg>", "code":
     * "contact_admin_required" } — `error` is a STRING. The decoder must read
     * the top-level `code` (and surface `error` as the message).
     */
    @Test
    void contactAdminRequiredDecodesFromFlatEnvelope() {
        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("error", "this contact is managed — contact an admin");
        envelope.put("code", "contact_admin_required");
        // The platform-token bootstrap and the user login both hit POST
        // /auth/login (ADR-051), distinguished by grant_type — only fail the
        // user login, else the 409 would come from the token mint instead.
        fs.on("POST /auth/login", (ex, body) -> {
            Map<String, Object> b = fs.last().bodyAsMap();
            if ("platform_api_key".equals(b.get("grant_type"))) {
                return FakeServer.Reply.json(200, Map.of(
                        "access_token", "pt", "refresh_token", "rt",
                        "expires_in", 300, "subject_type", "platform"));
            }
            return FakeServer.Reply.json(409, envelope);
        });
        RealmException ex = assertThrows(RealmException.class,
                () -> realm.auth().login(new dev.realmid.sdk.auth.LoginRequest("microsoft", "tok", null)));
        assertEquals(ErrorCode.CONTACT_ADMIN_REQUIRED, ex.getCode());
        assertEquals(409, ex.getHttpStatus());
        assertEquals("this contact is managed — contact an admin", ex.getMessage());
        // `error` string is consumed as the message, not left as a stray detail.
        assertNull(ex.getDetails().get("error"));
    }
}
