package dev.realmid.sdk.passkeys;

/**
 * Starts enrolling a passkey as the FIRST MFA factor (SPEC 16.3). Refresh-authed like
 * {@code SelfEnrollMfaRequest}; {@code userToken} is sent as {@code X-User-Token} when set (needed after
 * first login). {@code tenantId} is REQUIRED and sent as {@code tenant_id}: the server never guesses the
 * membership (owner ruling Q-W3c-1); empty is refused locally as {@code bad_request} / {@code missing_tenant_id}.
 */
public record MFAEnrollPasskeyRequest(String refreshToken, String userToken, String tenantId) {
    public static MFAEnrollPasskeyRequest of(String refreshToken, String tenantId) { return new MFAEnrollPasskeyRequest(refreshToken, null, tenantId); }

    public MFAEnrollPasskeyRequest withUserToken(String userToken) { return new MFAEnrollPasskeyRequest(refreshToken, userToken, tenantId); }

    /** Never prints a credential. */
    @Override
    public String toString() { return "MFAEnrollPasskeyRequest[redacted]"; }
}
