package dev.realmid.sdk.passkeys;

/** Starts the passkey answer to an MFA challenge (SPEC 16.3); the challenge token is the credential. */
public record MFAPasskeyOptionsRequest(String challengeToken, String onBehalfOfIp) {
    public static MFAPasskeyOptionsRequest of(String challengeToken) { return new MFAPasskeyOptionsRequest(challengeToken, null); }

    public MFAPasskeyOptionsRequest withOnBehalfOfIp(String ip) { return new MFAPasskeyOptionsRequest(challengeToken, ip); }

    /** Never prints the challenge token. */
    @Override
    public String toString() { return "MFAPasskeyOptionsRequest[redacted]"; }
}
