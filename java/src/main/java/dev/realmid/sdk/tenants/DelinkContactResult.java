package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Result of {@link UsersClient#delinkContact} (ADR-080 Part 2, SPEC 16.1): the
 * contact whose provider binding was severed and how many active
 * {@code contact_verifications} rows were revoked. {@code status} is
 * {@code "delinked"}; {@code reason} echoes the reason it was recorded under.
 * {@code disowned} is null on the issuer's no-op (nothing was bound under that
 * method); the two counts are 0 then.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record DelinkContactResult(
        String status,
        @JsonProperty("contact_id") String contactId,
        @JsonProperty("revoked_bindings") long revokedBindings,
        String reason,
        @JsonProperty("passkeys_revoked") long passkeysRevoked,
        @JsonProperty("sessions_revoked") long sessionsRevoked,
        DisownedLogin disowned
) {}
