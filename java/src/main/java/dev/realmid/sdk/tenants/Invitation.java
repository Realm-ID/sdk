package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

@JsonIgnoreProperties(ignoreUnknown = true)
public record Invitation(
        String id,
        String identifier,
        String role,
        String status,
        @JsonProperty("expires_at") Long expiresAt,
        /**
         * No mail was sent: the person gets the role at the first sign-in with a company account of
         * {@code domain} (SPEC 18.5). {@code expiresAt} is then 0: no date.
         */
        @JsonProperty("joins_by_domain") boolean joinsByDomain,
        String domain
) {
    /** Constructor from before SPEC 18. */
    public Invitation(String id, String identifier, String role, String status, Long expiresAt) {
        this(id, identifier, role, status, expiresAt, false, null);
    }
}
