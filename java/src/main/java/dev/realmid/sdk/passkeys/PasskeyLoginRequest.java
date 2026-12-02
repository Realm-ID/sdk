package dev.realmid.sdk.passkeys;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Finishes a passkey sign-in (SPEC 16.3). {@code credential} is the browser's AuthenticationResponseJSON,
 * passed through unchanged. A credential is single-use: never retry it.
 */
public record PasskeyLoginRequest(String ceremonyId, JsonNode credential, String tenantId, String onBehalfOfIp,
                                  String origin, String deviceName) {

    public static PasskeyLoginRequest of(String ceremonyId, JsonNode credential) {
        return new PasskeyLoginRequest(ceremonyId, credential, null, null, null, null);
    }

    public PasskeyLoginRequest withTenantId(String v) { return new PasskeyLoginRequest(ceremonyId, credential, v, onBehalfOfIp, origin, deviceName); }

    public PasskeyLoginRequest withOnBehalfOfIp(String v) { return new PasskeyLoginRequest(ceremonyId, credential, tenantId, v, origin, deviceName); }

    /** Optional override of the SDK-derived Origin header. */
    public PasskeyLoginRequest withOrigin(String v) { return new PasskeyLoginRequest(ceremonyId, credential, tenantId, onBehalfOfIp, v, deviceName); }

    public PasskeyLoginRequest withDeviceName(String v) { return new PasskeyLoginRequest(ceremonyId, credential, tenantId, onBehalfOfIp, origin, v); }

    /** Never prints the credential. */
    @Override
    public String toString() {
        return "PasskeyLoginRequest[ceremonyId=" + ceremonyId + ", tenantId=" + tenantId + "]";
    }
}
