package dev.realmid.sdk.passkeys;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** Answer of {@code tenants().users().revokePasskeys} (SPEC 16.3). */
@JsonIgnoreProperties(ignoreUnknown = true)
public record PasskeyRevokeResult(int revoked, @JsonProperty("sessions_revoked") int sessionsRevoked) {}
