package dev.realmid.sdk.passkeys;

/**
 * Starts enrolling a passkey as the FIRST MFA factor (SPEC 16.3). Refresh-authed like
 * {@code SelfEnrollMfaRequest}; {@code userToken} is sent as {@code X-User-Token} when set (needed after
 * first login).
 */
public record MFAEnrollPasskeyRequest(String refreshToken, String userToken) {
    public static MFAEnrollPasskeyRequest of(String refreshToken) { return new MFAEnrollPasskeyRequest(refreshToken, null); }

    public MFAEnrollPasskeyRequest withUserToken(String userToken) { return new MFAEnrollPasskeyRequest(refreshToken, userToken); }

    /** Never prints a credential. */
    @Override
    public String toString() { return "MFAEnrollPasskeyRequest[redacted]"; }
}
