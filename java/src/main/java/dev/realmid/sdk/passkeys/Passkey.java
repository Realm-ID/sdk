package dev.realmid.sdk.passkeys;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

/**
 * One registered passkey (SPEC 16.11). {@code createdAt} / {@code lastUsedAt} are unix seconds;
 * {@code lastUsedAt} is null when never used. {@code recoveryCodes} (shown once, F4) and
 * {@code recoveryCodesEmailed} appear only on the register-finish answer; {@code recoveryCodes} is empty when
 * absent, and {@code recoveryCodesEmailed} is null unless the opt-in was sent AND codes were issued
 * ({@code false} is a real value: "not sent").
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record Passkey(
        String type,
        String id,
        String name,
        String aaguid,
        @JsonProperty("authenticator_name") String authenticatorName,
        @JsonProperty("created_at") long createdAt,
        @JsonProperty("last_used_at") Long lastUsedAt,
        @JsonProperty("backup_eligible") boolean backupEligible,
        @JsonProperty("backup_state") boolean backupState,
        List<String> transports,
        String state,
        @JsonProperty("rp_id") String rpId,
        @JsonProperty("sign_in") boolean signIn,
        @JsonProperty("recovery_codes") List<String> recoveryCodes,
        @JsonProperty("recovery_codes_emailed") Boolean recoveryCodesEmailed) {

    public Passkey {
        transports = transports == null ? List.of() : List.copyOf(transports);
        recoveryCodes = recoveryCodes == null ? List.of() : List.copyOf(recoveryCodes);
    }

    /** Never prints recovery codes. */
    @Override
    public String toString() {
        return "Passkey[id=" + id + ", name=" + name + ", state=" + state + ", rpId=" + rpId + "]";
    }
}
