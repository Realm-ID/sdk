package dev.realmid.sdk.passkeys;

/** Starts a passkey sign-in (SPEC 16.3). {@code tenantId} optionally pins an org. */
public record PasskeyLoginOptionsRequest(String tenantId, String onBehalfOfIp) {
    public static PasskeyLoginOptionsRequest of() { return new PasskeyLoginOptionsRequest(null, null); }

    public PasskeyLoginOptionsRequest withTenantId(String tenantId) { return new PasskeyLoginOptionsRequest(tenantId, onBehalfOfIp); }

    /** The END USER's IP, sent as {@code X-On-Behalf-Of-IP}. */
    public PasskeyLoginOptionsRequest withOnBehalfOfIp(String ip) { return new PasskeyLoginOptionsRequest(tenantId, ip); }
}
