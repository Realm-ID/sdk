package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

/**
 * The answer of clearOwnerLink. {@code status} is "cleared" or "nothing_to_clear"; {@code providers}
 * is set only when cleared. {@code ownerNotified} is sent only as false: the owner got no email.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInOwnerLinkCleared(
        String status,
        List<String> providers,
        @JsonProperty("owner_notified") Boolean ownerNotified) {}
