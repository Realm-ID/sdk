package dev.realmid.sdk.passkeys;

import com.fasterxml.jackson.databind.JsonNode;
import dev.realmid.sdk.auth.AuthenticatorList;
import dev.realmid.sdk.http.HttpTransport;
import dev.realmid.sdk.me.MeAuth;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The caller's own passkey self-service, {@code realm.me().passkeys()} (SPEC 16.3). Every call carries the
 * person's token as {@code X-User-Token} beside the platform bearer, like every {@code realm.me()} call; a
 * null {@code MeAuth} token falls back to the actor the realm carries. Every route answers BARE JSON. The
 * credential is passed through byte for byte.
 */
public final class PasskeysClient {
    private final HttpTransport http;

    public PasskeysClient(HttpTransport http) { this.http = http; }

    private HttpTransport.Request apply(HttpTransport.Request r, MeAuth auth) {
        String tok = auth == null ? null : auth.userToken();
        return http.applyActor(r, "me.passkeys " + r.method.toLowerCase(java.util.Locale.ROOT) + " " + r.path, null, tok, null);
    }

    /** {@code POST /auth/passkeys/register/begin}. The issuer gates it (412 step-up, 409 passkey_needs_fresh_sign_in). */
    public PasskeyCeremony registerOptions(MeAuth auth) {
        JsonNode raw = http.request(apply(HttpTransport.Request.of("POST", "/auth/passkeys/register/begin")
                .body(new LinkedHashMap<String, Object>()), auth));
        return http.mapper().convertValue(raw, PasskeyCeremony.class);
    }

    /**
     * {@code POST /auth/passkeys/register/finish}. The answer carries {@code recoveryCodes} (shown once) only
     * when this passkey became the person's first second factor. Never retried: the credential is single-use.
     */
    public Passkey registerFinish(PasskeyRegisterRequest req, MeAuth auth) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("ceremony_id", req.ceremonyId());
        body.put("credential", req.credential());
        if (req.name() != null && !req.name().isEmpty()) body.put("name", req.name());
        if (req.emailRecoveryCodes()) body.put("email_recovery_codes", true);
        JsonNode raw = http.request(apply(HttpTransport.Request.of("POST", "/auth/passkeys/register/finish").body(body).noRetry(), auth));
        return http.mapper().convertValue(raw, Passkey.class);
    }

    /** {@code GET /auth/mfa/authenticators}, filtered to {@code type == "passkey"}. */
    public List<Passkey> list(MeAuth auth) {
        JsonNode raw = http.request(apply(HttpTransport.Request.of("GET", "/auth/mfa/authenticators"), auth));
        return http.mapper().convertValue(raw, AuthenticatorList.class).passkeys();
    }

    /** {@code PATCH /auth/passkeys/{id}}; {@code 404 passkey_not_found} for an id that is not the caller's. */
    public Passkey rename(String id, String name, MeAuth auth) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        JsonNode raw = http.request(apply(HttpTransport.Request.of("PATCH", "/auth/passkeys/" + enc(id)).body(body), auth));
        return http.mapper().convertValue(raw, Passkey.class);
    }

    /**
     * {@code DELETE /auth/passkeys/{id}}. Errors: 404 passkey_not_found, 409 last_mfa_factor, 409
     * passkey_needs_fresh_sign_in, and the 412 step-up the caller answers.
     */
    public void delete(String id, MeAuth auth) {
        http.request(apply(HttpTransport.Request.of("DELETE", "/auth/passkeys/" + enc(id)), auth));
    }

    private static String enc(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20");
    }
}
