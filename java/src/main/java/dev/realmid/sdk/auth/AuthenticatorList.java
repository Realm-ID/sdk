package dev.realmid.sdk.auth;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import dev.realmid.sdk.passkeys.Passkey;

import java.util.ArrayList;
import java.util.List;

/**
 * Response from {@link AuthClient#listAuthenticators}: the caller's enrolled
 * authenticator(s) plus how many backup/recovery codes remain unconsumed.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record AuthenticatorList(
        List<Authenticator> authenticators,
        @JsonProperty("backup_codes_remaining") int backupCodesRemaining
) {
    /** The {@code type == "passkey"} entries (SPEC 16.11). */
    public List<Passkey> passkeys() {
        List<Passkey> out = new ArrayList<>();
        if (authenticators == null) return out;
        for (Authenticator a : authenticators) {
            if ("passkey".equals(a.type())) {
                out.add(new Passkey(a.type(), a.id(), a.name(), a.aaguid(), a.authenticatorName(), a.createdAt(),
                        a.lastUsedAt(), a.backupEligible(), a.backupState(), a.transports(), a.state(), a.rpId(),
                        a.signIn(), null, null));
            }
        }
        return out;
    }
}
