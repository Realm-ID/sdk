package dev.realmid.sdk.passkeys;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;
import java.time.format.DateTimeParseException;

/**
 * The answer of every ceremony-begin route (SPEC 16.3, swagger {@code PasskeyCeremony}). {@code publicKey} is
 * the WebAuthn options object, passed through un-recased. {@code expiresAt} is an RFC 3339 date-time on the
 * wire, the only passkey timestamp that is not unix seconds. {@code mfaChallengeToken} is set only by
 * {@code auth().mfaEnrollPasskeyOptions} (null otherwise).
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record PasskeyCeremony(String ceremonyId, JsonNode publicKey, Instant expiresAt, String mfaChallengeToken) {

    @JsonCreator
    static PasskeyCeremony fromWire(@JsonProperty("ceremony_id") String ceremonyId,
                                    @JsonProperty("public_key") JsonNode publicKey,
                                    @JsonProperty("expires_at") String expiresAt,
                                    @JsonProperty("mfa_challenge_token") String mfaChallengeToken) {
        Instant at = null;
        if (expiresAt != null && !expiresAt.isEmpty()) {
            try {
                at = Instant.parse(expiresAt);
            } catch (DateTimeParseException e) {
                at = java.time.OffsetDateTime.parse(expiresAt).toInstant();
            }
        }
        String tok = mfaChallengeToken == null || mfaChallengeToken.isEmpty() ? null : mfaChallengeToken;
        return new PasskeyCeremony(ceremonyId, publicKey, at, tok);
    }

    /** Never prints the challenge token. */
    @Override
    public String toString() {
        return "PasskeyCeremony[ceremonyId=" + ceremonyId + ", expiresAt=" + expiresAt + "]";
    }
}
