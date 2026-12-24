package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** Where one person stands; {@code covered} is true for an own person without an exception. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInMemberStanding(
        @JsonProperty("user_id") String userId,
        String name,
        String standing,
        boolean covered) {}
