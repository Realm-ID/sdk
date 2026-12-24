package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * The answer of clearOwnerLink. {@code status} is "cleared" or "nothing_to_clear"; {@code provider}
 * is set only when cleared. {@code ownerNotified} is sent only as false: the owner got no email.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInOwnerLinkCleared(
        String status,
        String provider,
        @JsonProperty("owner_notified") Boolean ownerNotified) {}
