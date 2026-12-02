package dev.realmid.sdk.auth;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

/**
 * One enrolled MFA factor returned by {@link AuthClient#listAuthenticators}.
 * {@code createdAt}/{@code confirmedAt} are unix seconds ({@code confirmedAt} is 0 until confirmed).
 *
 * <p>One decoder reads every entry (SPEC 16.11): a {@code type: "passkey"} entry fills the passkey fields
 * and has NO {@code confirmed} flag (never read {@code confirmed} alone to mean "has a second factor");
 * a TOTP entry leaves them null/empty. {@code lastUsedAt} is null when never used.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record Authenticator(
        String type,
        boolean confirmed,
        @JsonProperty("created_at") long createdAt,
        @JsonProperty("confirmed_at") long confirmedAt,
        String id,
        String name,
        String aaguid,
        @JsonProperty("authenticator_name") String authenticatorName,
        @JsonProperty("last_used_at") Long lastUsedAt,
        @JsonProperty("backup_eligible") boolean backupEligible,
        @JsonProperty("backup_state") boolean backupState,
        List<String> transports,
        String state,
        @JsonProperty("rp_id") String rpId,
        @JsonProperty("sign_in") boolean signIn
) {
    public Authenticator {
        transports = transports == null ? List.of() : List.copyOf(transports);
    }

    /** The pre-passkey shape: no passkey fields. */
    public Authenticator(String type, boolean confirmed, long createdAt, long confirmedAt) {
        this(type, confirmed, createdAt, confirmedAt, null, null, null, null, null, false, false, null, null, null, false);
    }
}
