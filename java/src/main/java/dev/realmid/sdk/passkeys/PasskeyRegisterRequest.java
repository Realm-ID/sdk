package dev.realmid.sdk.passkeys;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Finishes a registration (SPEC 16.3). {@code emailRecoveryCodes} is the person's opt-in, sent only when
 * true and never defaulted on.
 */
public record PasskeyRegisterRequest(String ceremonyId, JsonNode credential, String name, boolean emailRecoveryCodes) {
    public static PasskeyRegisterRequest of(String ceremonyId, JsonNode credential) {
        return new PasskeyRegisterRequest(ceremonyId, credential, null, false);
    }

    public PasskeyRegisterRequest withName(String name) { return new PasskeyRegisterRequest(ceremonyId, credential, name, emailRecoveryCodes); }

    public PasskeyRegisterRequest withEmailRecoveryCodes(boolean v) { return new PasskeyRegisterRequest(ceremonyId, credential, name, v); }

    /** Never prints the credential. */
    @Override
    public String toString() { return "PasskeyRegisterRequest[ceremonyId=" + ceremonyId + ", name=" + name + "]"; }
}
