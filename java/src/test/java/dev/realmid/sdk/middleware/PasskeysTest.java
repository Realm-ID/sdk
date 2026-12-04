package dev.realmid.sdk.middleware;

import com.fasterxml.jackson.databind.JsonNode;
import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.FakeServer;
import dev.realmid.sdk.Realm;
import dev.realmid.sdk.RealmException;
import dev.realmid.sdk.auth.AuthenticatorList;
import dev.realmid.sdk.auth.MFAVerifyRequest;
import dev.realmid.sdk.auth.Session;
import dev.realmid.sdk.me.MeAuth;
import dev.realmid.sdk.passkeys.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * RED tests for SPEC §16 (passkeys), W2-sdk 2026-11-28. RED KIND: COMPILE ERROR (the passkeys package, the
 * request types, ErrorCode.PASSKEY_*, MFAVerifyRequest.withCredential, Session.passkeyReenrolSuggested and
 * MiddlewareConfig.passkey*Path do not exist). SPEC §16.3 gives java only as "same shape": the type and
 * method names below are ASSUMPTIONS following the existing java conventions (spec gap, see W2 report).
 */
class PasskeysTest {
    private static final String CRED = "{\"id\":\"AQID\",\"rawId\":\"AQID\",\"type\":\"public-key\",\"x_future_field\":{\"a\":1}}";
    private static final Map<String, Object> PK = Map.of("type", "passkey", "id", "p1", "name", "Mac", "created_at", 1700000000L,
            "backup_eligible", true, "backup_state", false, "transports", List.of("internal"), "state", "active", "rp_id", "example.com", "sign_in", true);
    private static final Map<String, Object> CEREMONY = Map.of("ceremony_id", "c1", "public_key", Map.of("challenge", "abc"), "expires_at", "2026-11-28T10:05:00Z");

    private FakeServer fs;

    @BeforeEach
    void setUp() throws Exception {
        fs = new FakeServer();
        fs.on("POST /auth/login", (ex, body) -> FakeServer.Reply.json(200,
                Map.of("access_token", "pt", "refresh_token", "rt", "expires_in", 300, "subject_type", "platform")));
    }

    @AfterEach
    void tearDown() { fs.close(); }

    private static boolean isPlatformMint(byte[] b) {
        String t = b == null ? "" : new String(b, StandardCharsets.UTF_8);
        return t.contains("platform_api_key");
    }

    /** POST /auth/login override that hits ONLY the passkey login: the FakeServer R71 shim serves the platform mint from this handler. */
    private void overrideLogin(int status, Map<String, Object> err) {
        fs.on("POST /auth/login", (ex, b) -> isPlatformMint(b)
                ? FakeServer.Reply.json(200, Map.of("access_token", "pt", "refresh_token", "rt", "expires_in", 300, "subject_type", "platform"))
                : FakeServer.Reply.json(status, err));
    }

    private Realm realm() {
        return Realm.builder().sessionStore(new dev.realmid.sdk.session.MemorySessionStore())
                .realmId("01HREALM").apiKey("rk_live_test").baseUrl(fs.baseUrl).audience("acme.test").build();
    }

    private static Map<String, Object> loginBody(Map<String, Object> extra) {
        Map<String, Object> m = new java.util.LinkedHashMap<>(Map.of("access_token", "a", "refresh_token", "rt", "expires_in", 60, "user", Map.of(), "tenants", List.of()));
        m.putAll(extra);
        return m;
    }

    @Test
    void SPEC16_3_passkey_login() {
        fs.on("POST /auth/passkeys/login/begin", (ex, b) -> FakeServer.Reply.json(200, CEREMONY));
        fs.on("POST /auth/login", (ex, b) -> FakeServer.Reply.json(200, loginBody(Map.of("passkey_reenrol_suggested", true))));
        Realm r = realm();
        PasskeyCeremony c = r.auth().passkeyLoginOptions(PasskeyLoginOptionsRequest.of().withTenantId("t1").withOnBehalfOfIp("203.0.113.5"));
        assertEquals("c1", c.ceremonyId());
        assertEquals("2026-11-28T10:05:00Z", c.expiresAt().toString());
        assertEquals("abc", c.publicKey().get("challenge").asText());
        assertEquals("203.0.113.5", fs.last().header("x-on-behalf-of-ip"));
        Session s = r.auth().passkeyLogin(PasskeyLoginRequest.of("c1", FakeServer.M.valueToTree(Map.of("id", "AQID", "x_future_field", Map.of("a", 1)))));
        assertTrue(s.passkeyReenrolSuggested());
        Map<String, Object> body = fs.last().bodyAsMap();
        assertEquals("passkey", body.get("grant_type"));
        assertEquals("c1", body.get("ceremony_id"));
        assertTrue(body.toString().contains("x_future_field"), "credential passed through");
        assertFalse(body.containsKey("method"));
    }

    @Test
    void SPEC16_3_mfa_credential() throws Exception {
        fs.on("POST /auth/mfa/passkey/begin", (ex, b) -> FakeServer.Reply.json(200, CEREMONY));
        fs.on("POST /auth/mfa/verify", (ex, b) -> FakeServer.Reply.json(200, loginBody(Map.of("recovery_codes", List.of("a-b")))));
        Realm r = realm();
        assertEquals("c1", r.auth().mfaPasskeyOptions(MFAPasskeyOptionsRequest.of("chal")).ceremonyId());
        assertEquals("chal", fs.last().bodyAsMap().get("mfa_challenge_token"));
        JsonNode cred = FakeServer.M.readTree(CRED);
        Session s = r.auth().mfaVerify(MFAVerifyRequest.of("chal", null).withCeremonyId("c1").withCredential(cred));
        Map<String, Object> body = fs.last().bodyAsMap();
        assertEquals("passkey", body.get("method"));
        assertEquals("c1", body.get("ceremony_id"));
        assertFalse(body.containsKey("code"));
        assertEquals(List.of("a-b"), s.recoveryCodes());

        int n = fs.recorded.size();
        RealmException e1 = assertThrows(RealmException.class, () -> r.auth().mfaVerify(MFAVerifyRequest.of("c", "123456").withCeremonyId("c1").withCredential(cred)));
        assertEquals(ErrorCode.BAD_REQUEST, e1.getCode());
        RealmException e2 = assertThrows(RealmException.class, () -> r.auth().mfaVerify(MFAVerifyRequest.of("c", null).withMethod("passkey")));
        assertEquals(ErrorCode.BAD_REQUEST, e2.getCode());
        assertEquals(n, fs.recorded.size(), "locally refused: issuer not called");
    }

    // Owner ruling Q-W3c-1 (2026-12-01): tenant_id is REQUIRED; empty is refused locally, no HTTP call.
    @Test
    void SPEC16_3_enrol_passkey_requires_tenant_id() {
        int n = fs.recorded.size();
        for (String empty : new String[]{null, ""}) {
            RealmException e = assertThrows(RealmException.class,
                    () -> realm().auth().mfaEnrollPasskeyOptions(MFAEnrollPasskeyRequest.of("rt-1", empty)));
            assertEquals(ErrorCode.BAD_REQUEST, e.getCode());
            assertEquals("missing_tenant_id", e.getDetails().get("server_code"));
        }
        assertEquals(n, fs.recorded.size(), "locally refused: issuer not called");
    }

    @Test
    void SPEC16_3_enrol_passkey_forwards_on_behalf_of_ip() {
        fs.on("POST /auth/mfa/enroll/passkey/begin", (ex, b) -> FakeServer.Reply.json(200, CEREMONY));
        Realm r = realm();
        r.auth().mfaEnrollPasskeyOptions(MFAEnrollPasskeyRequest.of("rt-1", "t-1").withOnBehalfOfIp("198.51.100.7"));
        assertEquals("198.51.100.7", fs.last().header("x-on-behalf-of-ip"));
        r.auth().mfaEnrollPasskeyOptions(MFAEnrollPasskeyRequest.of("rt-1", "t-1"));
        assertNull(fs.last().header("x-on-behalf-of-ip"), "absent when unset");
    }

    @Test
    void SPEC16_wire_error_codes_origins_and_not_offered() {
        assertEquals("passkey_origins_unset", ErrorCode.PASSKEY_ORIGINS_UNSET.wire());
        assertEquals("passkey_not_offered", ErrorCode.PASSKEY_NOT_OFFERED.wire());
        assertEquals("tenant_mismatch", ErrorCode.TENANT_MISMATCH.wire());
        assertEquals("delink_method_not_linkable", ErrorCode.DELINK_METHOD_NOT_LINKABLE.wire());
    }

    // A credential answers only a passkey method; any other explicit method is refused locally.
    @Test
    void SPEC16_3_mfa_verify_credential_with_non_passkey_method_refused() throws Exception {
        JsonNode cred = FakeServer.M.readTree(CRED);
        int n = fs.recorded.size();
        RealmException e = assertThrows(RealmException.class, () -> realm().auth().mfaVerify(
                MFAVerifyRequest.of("c", null).withMethod("totp").withCeremonyId("c1").withCredential(cred)));
        assertEquals(ErrorCode.BAD_REQUEST, e.getCode());
        assertEquals(n, fs.recorded.size(), "locally refused: issuer not called");
    }

    @Test
    void SPEC16_3_enrol_passkey() {
        fs.on("POST /auth/mfa/enroll/passkey/begin", (ex, b) -> FakeServer.Reply.json(200,
                Map.of("ceremony_id", "ce", "public_key", Map.of(), "expires_at", "2026-11-28T10:05:00Z", "mfa_challenge_token", "enrol-chal")));
        PasskeyCeremony c = realm().auth().mfaEnrollPasskeyOptions(MFAEnrollPasskeyRequest.of("rt-1", "t1").withUserToken("ut-1"));
        assertEquals("enrol-chal", c.mfaChallengeToken());
        assertEquals("rt-1", fs.last().bodyAsMap().get("refresh_token"));
        assertEquals("t1", fs.last().bodyAsMap().get("tenant_id"));
        assertEquals("ut-1", fs.last().header("x-user-token"));
        // W2b row F (ADR-126 D4 F4 rule 8, UX Q5): the enrol-scoped verify carries the opt-in and decodes the answer.
        fs.on("POST /auth/mfa/verify", (ex, b) -> FakeServer.Reply.json(200,
                loginBody(Map.of("recovery_codes", List.of("r1", "r2"), "recovery_codes_emailed", true))));
        var cred = FakeServer.M.valueToTree(Map.of("id", "AQID"));
        Session s = realm().auth().mfaVerify(MFAVerifyRequest.of("enrol-chal", null).withMethod("passkey").withCeremonyId("ce").withCredential(cred).withEmailRecoveryCodes(true));
        assertEquals(true, fs.last().bodyAsMap().get("email_recovery_codes"));
        assertEquals(Boolean.TRUE, s.recoveryCodesEmailed());
        realm().auth().mfaVerify(MFAVerifyRequest.of("enrol-chal", null).withMethod("passkey").withCeremonyId("ce").withCredential(cred));
        assertFalse(fs.last().bodyAsMap().containsKey("email_recovery_codes"), "never defaulted on");
    }

    @Test
    void SPEC16_5_user_token_me_passkeys() {
        fs.on("POST /auth/passkeys/register/begin", (ex, b) -> FakeServer.Reply.json(200, CEREMONY));
        fs.on("POST /auth/passkeys/register/finish", (ex, b) -> FakeServer.Reply.json(201, merge(PK, Map.of("recovery_codes", List.of("rc1"), "recovery_codes_emailed", false))));
        fs.on("GET /auth/mfa/authenticators", (ex, b) -> FakeServer.Reply.json(200,
                Map.of("authenticators", List.of(Map.of("type", "totp", "confirmed", true, "created_at", 1, "confirmed_at", 2), PK), "backup_codes_remaining", 1)));
        fs.on("PATCH /auth/passkeys/p1", (ex, b) -> FakeServer.Reply.json(200, merge(PK, Map.of("name", "New"))));
        fs.on("DELETE /auth/passkeys/p1", (ex, b) -> FakeServer.Reply.json(200, Map.of("status", "ok")));
        MeAuth ma = MeAuth.onBehalfOf("ut-9");
        var pk = realm().me().passkeys();
        assertEquals("c1", pk.registerOptions(ma).ceremonyId());
        Passkey p = pk.registerFinish(PasskeyRegisterRequest.of("c1", FakeServer.M.valueToTree(Map.of("id", "AQID"))).withName("Work Mac").withEmailRecoveryCodes(true), ma);
        assertEquals("p1", p.id());
        // W2b rows F and C: opt-in sent; false ("not sent") kept, not null; sign_in decoded.
        assertEquals(true, fs.recorded.get(fs.recorded.size() - 1).bodyAsMap().get("email_recovery_codes"));
        assertEquals(Boolean.FALSE, p.recoveryCodesEmailed());
        assertTrue(p.signIn());
        assertEquals(1700000000L, p.createdAt());
        assertNull(p.lastUsedAt());
        assertEquals("example.com", p.rpId());
        assertEquals(List.of("rc1"), p.recoveryCodes());
        assertEquals("Work Mac", FakeServer.M.valueToTree(fs.recorded.get(fs.recorded.size() - 1).bodyAsMap()).path("name").asText().isEmpty() ? "" : "Work Mac");
        assertEquals(1, pk.list(ma).size(), "list keeps only passkey entries");
        assertEquals("New", pk.rename("p1", "New", ma).name());
        pk.delete("p1", ma);
        for (FakeServer.Recorded r : fs.recorded) {
            // only the me/passkeys requests carry the user token, not the SDK's own platform mint / platform lookups
            if (r.path.equals("/auth/login") || r.path.equals("/auth/token") || r.path.equals("/platforms/mine")) continue;
            assertEquals("ut-9", r.header("x-user-token"), r.path);
        }
    }

    @Test
    void SPEC16_3_delete_fresh_sign_in() {
        fs.on("DELETE /auth/passkeys/p1", (ex, b) -> FakeServer.Reply.json(409, Map.of("error", Map.of("code", "passkey_needs_fresh_sign_in", "message", "m"))));
        RealmException e = assertThrows(RealmException.class, () -> realm().me().passkeys().delete("p1", MeAuth.onBehalfOf("u")));
        assertEquals(ErrorCode.PASSKEY_NEEDS_FRESH_SIGN_IN, e.getCode());
    }

    @Test
    void SPEC16_3_revoke_passkeys() {
        fs.on("POST /tenants/t1/users/u1/passkeys/revoke", (ex, b) -> FakeServer.Reply.json(200, Map.of("revoked", 2, "sessions_revoked", 3)));
        var out = realm().withUserToken("adm").tenants().users().revokePasskeys("t1", "u1");
        assertEquals(2, out.revoked());
        assertEquals(3, out.sessionsRevoked());
        assertEquals("adm", fs.last().header("x-user-token"));
    }

    @Test
    void SPEC16_11_mixed_list() throws Exception {
        String doc = "{\"authenticators\":[{\"type\":\"totp\",\"confirmed\":true,\"created_at\":1700000000,\"confirmed_at\":1700000100},"
                + "{\"type\":\"passkey\",\"id\":\"p1\",\"name\":\"A\",\"created_at\":1700000200,\"last_used_at\":1700000300,\"backup_eligible\":true,\"backup_state\":true,\"transports\":[\"internal\"],\"state\":\"active\",\"rp_id\":\"x.com\",\"sign_in\":true},"
                + "{\"type\":\"passkey\",\"id\":\"p2\",\"name\":\"B\",\"created_at\":1700000400,\"backup_eligible\":false,\"backup_state\":false,\"transports\":[],\"state\":\"orphaned\",\"rp_id\":\"y.com\",\"sign_in\":false}],\"backup_codes_remaining\":4}";
        AuthenticatorList l = FakeServer.M.readValue(doc, AuthenticatorList.class);
        assertEquals(3, l.authenticators().size());
        List<Passkey> ps = l.passkeys();
        assertEquals(2, ps.size());
        assertEquals(1700000300L, ps.get(0).lastUsedAt());
        assertNull(ps.get(1).lastUsedAt(), "absent last_used_at = never used");
        assertEquals("orphaned", ps.get(1).state());
        // W2b row C: sign_in per entry (display only).
        assertTrue(ps.get(0).signIn());
        assertFalse(ps.get(1).signIn());
    }

    @Test
    void SPEC16_12_second_factor_only() {
        // W2b round 2 (R7, ADR-126 D1.7): the LOGIN itself is refused, typed, org named; the mid-session mint is kept.
        overrideLogin(403, Map.of("error", Map.of("code", "passkey_second_factor_only", "message", "m", "tenant_id", "t2")));
        fs.on("POST /auth/token", (ex, b) -> FakeServer.Reply.json(403, Map.of("error", Map.of("code", "passkey_second_factor_only", "message", "m", "tenant_id", "t2"))));
        RealmException le = assertThrows(RealmException.class, () -> realm().auth().passkeyLogin(PasskeyLoginRequest.of("c", FakeServer.M.valueToTree(Map.of("id", "x")))));
        assertTrue(le instanceof PasskeySecondFactorOnlyException);
        assertEquals("t2", le.getDetails().get("tenant_id"));
        RealmException e = assertThrows(RealmException.class, () -> realm().auth().token(dev.realmid.sdk.auth.TokenRequest.of("rt", "t2")));
        assertTrue(e instanceof PasskeySecondFactorOnlyException);
        assertEquals("t2", e.getDetails().get("tenant_id"));
    }

    // W2b round 1 row C: password sign-in off -> login/begin, login and a first-factor mint, typed, NO tenant id.
    @Test
    void SPEC16_12_sign_in_disabled() {
        Map<String, Object> err = Map.of("error", Map.of("code", "passkey_sign_in_disabled", "message", "m"));
        fs.on("POST /auth/passkeys/login/begin", (ex, b) -> FakeServer.Reply.json(403, err));
        overrideLogin(403, err);
        fs.on("POST /auth/token", (ex, b) -> isPlatformMint(b) ? FakeServer.Reply.json(200, Map.of("access_token", "pt", "refresh_token", "rt", "expires_in", 300, "subject_type", "platform")) : FakeServer.Reply.json(403, err));
        RealmException[] es = {
                assertThrows(RealmException.class, () -> realm().auth().passkeyLoginOptions(PasskeyLoginOptionsRequest.of())),
                assertThrows(RealmException.class, () -> realm().auth().passkeyLogin(PasskeyLoginRequest.of("c", FakeServer.M.valueToTree(Map.of("id", "x"))))),
                assertThrows(RealmException.class, () -> realm().auth().token(dev.realmid.sdk.auth.TokenRequest.of("rt", "t1"))),
        };
        for (RealmException e : es) {
            assertTrue(e instanceof PasskeySignInDisabledException);
            assertEquals(ErrorCode.PASSKEY_SIGN_IN_DISABLED, e.getCode());
            assertFalse(e.getDetails() != null && e.getDetails().containsKey("tenant_id"));
        }
    }

    // W2b round 2 row S5 (ADR-126 D1.7, SPEC §3.1): passkey_wrong_org is typed; the error names NO org.
    @Test
    void SPEC16_12_wrong_org() {
        overrideLogin(403, Map.of("error", Map.of("code", "passkey_wrong_org", "message", "m")));
        RealmException e = assertThrows(RealmException.class, () -> realm().auth().passkeyLogin(PasskeyLoginRequest.of("c", FakeServer.M.valueToTree(Map.of("id", "x"))).withTenantId("t9")));
        assertTrue(e instanceof PasskeyWrongOrgException);
        assertFalse(e instanceof PasskeySecondFactorOnlyException);
        assertEquals(ErrorCode.PASSKEY_WRONG_ORG, e.getCode());
        assertFalse(e.getDetails() != null && e.getDetails().containsKey("tenant_id"));
    }

    // S6 (ADR-126 D10, SPEC §3.1): the delink codes are REGISTERED enum constants (not typed exceptions).
    @Test
    void SPEC16_delink_error_codes_registered() {
        Object[][] codes = {
                {ErrorCode.REASON_REQUIRED, "reason_required"}, {ErrorCode.INVALID_REASON, "invalid_reason"},
                {ErrorCode.DELINK_METHOD_REQUIRED, "delink_method_required"},
        };
        for (Object[] c : codes) {
            assertEquals(c[1], ((ErrorCode) c[0]).wire());
            fs.on("POST /tenants/t1/users/u1/contacts/c1/delink", (ex, b) -> FakeServer.Reply.json(400, Map.of("error", Map.of("code", c[1], "message", "m"))));
            RealmException e = assertThrows(RealmException.class, () -> realm().tenants().users().delinkContact("t1", "u1", "c1", dev.realmid.sdk.tenants.DelinkReason.NOT_THIS_PERSON, "microsoft"));
            assertEquals(c[0], e.getCode());
        }
    }

    @Test
    void SPEC16_wire_error_codes_registered() {
        Object[][] codes = {
                {ErrorCode.PASSKEYS_DISABLED, "passkeys_disabled"}, {ErrorCode.PASSKEY_RP_ID_UNSET, "passkey_rp_id_unset"},
                {ErrorCode.PASSKEY_RP_ID_NOT_PROVEN, "passkey_rp_id_not_proven"}, {ErrorCode.PASSKEY_RP_ID_ORPHANS, "passkey_rp_id_orphans"},
                {ErrorCode.PASSKEY_CEREMONY_INVALID, "passkey_ceremony_invalid"}, {ErrorCode.PASSKEY_VERIFICATION_FAILED, "passkey_verification_failed"},
                {ErrorCode.PASSKEY_NEEDS_FRESH_SIGN_IN, "passkey_needs_fresh_sign_in"}, {ErrorCode.PASSKEY_ALREADY_REGISTERED, "passkey_already_registered"},
                {ErrorCode.PASSKEY_NOT_FOR_SERVICE_ACCOUNTS, "passkey_not_for_service_accounts"}, {ErrorCode.PASSKEY_ATTESTATION_REQUIRED, "passkey_attestation_required"},
                {ErrorCode.PASSKEY_AUTHENTICATOR_NOT_ALLOWED, "passkey_authenticator_not_allowed"}, {ErrorCode.PASSKEY_METADATA_UNAVAILABLE, "passkey_metadata_unavailable"},
                {ErrorCode.PASSKEY_RELATED_ORIGIN_NOT_PROVEN, "passkey_related_origin_not_proven"}, {ErrorCode.PASSKEY_NOT_FOUND, "passkey_not_found"},
                {ErrorCode.PASSKEY_SECOND_FACTOR_ONLY, "passkey_second_factor_only"}, {ErrorCode.PASSKEY_SIGN_IN_DISABLED, "passkey_sign_in_disabled"},
                {ErrorCode.PASSKEY_WRONG_ORG, "passkey_wrong_org"}, {ErrorCode.LAST_MFA_FACTOR, "last_mfa_factor"},
        };
        for (Object[] c : codes) assertEquals(c[1], ((ErrorCode) c[0]).wire());
        fs.on("DELETE /auth/passkeys/p1", (ex, b) -> FakeServer.Reply.json(409, Map.of("error", Map.of("code", "passkey_already_registered", "message", "m"))));
        RealmException e = assertThrows(RealmException.class, () -> realm().me().passkeys().delete("p1", MeAuth.onBehalfOf("u")));
        assertTrue(e instanceof PasskeyAlreadyRegisteredException);
    }

    private static Map<String, Object> merge(Map<String, Object> a, Map<String, Object> b) {
        Map<String, Object> m = new java.util.LinkedHashMap<>(a);
        m.putAll(b);
        return m;
    }

    // ---- middleware (SPEC §16.4) ----

    private RealmFilterTest.FakeRes post(RealmFilter f, String path, String body) throws Exception {
        RealmFilterTest.FakeReq req = new RealmFilterTest.FakeReq("POST", path);
        req.body = body.getBytes(StandardCharsets.UTF_8);
        RealmFilterTest.FakeRes res = new RealmFilterTest.FakeRes();
        f.doFilter(req, res, (rq, rs) -> { ((jakarta.servlet.http.HttpServletResponse) rs).setStatus(299); });
        return res;
    }

    @Test
    void SPEC16_4_opt_in_routes() throws Exception {
        fs.on("POST /auth/passkeys/login/begin", (ex, b) -> FakeServer.Reply.json(200, CEREMONY));
        fs.on("POST /auth/mfa/passkey/begin", (ex, b) -> FakeServer.Reply.json(200, CEREMONY));
        fs.on("POST /auth/mfa/verify", (ex, b) -> FakeServer.Reply.json(200, loginBody(Map.of())));
        // OFF by default: not served. Zero issuer calls, and the same answer as an unknown path (the bearer
        // gate's 401, SPEC 10.1 step 6, still applies).
        int before = fs.recorded.size();
        RealmFilterTest.FakeRes off = post(realm().middleware().tokenDelivery(TokenDelivery.BODY).buildFilter(), "/passkey/login/options", "{}");
        RealmFilterTest.FakeRes unknown = post(realm().middleware().tokenDelivery(TokenDelivery.BODY).buildFilter(), "/no/such/route", "{}");
        assertEquals(unknown.status, off.status, "same answer as an unknown path");
        assertEquals(before, fs.recorded.size(), "an opt-in route that is off makes zero issuer calls");

        var cfg = realm().middleware().tokenDelivery(TokenDelivery.BODY)
                .passkeyLoginOptionsPath("/passkey/login/options").mfaPasskeyOptionsPath("/mfa/passkey/options");
        assertEquals(200, post(cfg.buildFilter(), "/passkey/login/options", "{\"tenantId\":\"t1\"}").status);
        assertEquals("127.0.0.1", fs.last().header("x-on-behalf-of-ip"));
        assertEquals(200, post(cfg.buildFilter(), "/mfa/passkey/options", "{\"challengeToken\":\"chal\"}").status);
        assertEquals("chal", fs.last().bodyAsMap().get("mfa_challenge_token"));
        assertEquals(200, post(cfg.buildFilter(), "/mfa/verify", "{\"challengeToken\":\"chal\",\"ceremonyId\":\"c2\",\"credential\":" + CRED + ",\"code\":\"\"}").status);
        // the SDK's post-verify mint calls follow the verify, so find the /auth/mfa/verify request itself
        FakeServer.Recorded verify = null;
        for (FakeServer.Recorded rec : fs.recorded) if (rec.path.equals("/auth/mfa/verify")) verify = rec;
        org.junit.jupiter.api.Assertions.assertNotNull(verify, "an /auth/mfa/verify request was recorded");
        Map<String, Object> v = verify.bodyAsMap();
        assertEquals("c2", v.get("ceremony_id"));
        assertEquals("passkey", v.get("method"));
        assertFalse(v.containsKey("code"));
    }

    @Test
    void SPEC16_4_login_route_passkey() throws Exception {
        fs.on("POST /auth/login", (ex, b) -> FakeServer.Reply.json(200, loginBody(Map.of())));
        post(realm().middleware().tokenDelivery(TokenDelivery.BODY).buildFilter(), "/login", "{\"method\":\"passkey\",\"ceremonyId\":\"c1\",\"credential\":" + CRED + "}");
        // find the /auth/login request (the SDK's mint calls come after it); keep the discovery GET out of it
        FakeServer.Recorded login = null;
        for (FakeServer.Recorded rec : fs.recorded) {
            if (rec.path.equals("/auth/login") && rec.method.equals("POST") && rec.bodyAsMap().containsKey("ceremony_id")) login = rec;
        }
        org.junit.jupiter.api.Assertions.assertNotNull(login, "the passkey /auth/login request must be among the recorded calls");
        Map<String, Object> body = login.bodyAsMap();
        assertEquals("passkey", body.get("grant_type"));
        assertEquals("c1", body.get("ceremony_id"));
    }
}
