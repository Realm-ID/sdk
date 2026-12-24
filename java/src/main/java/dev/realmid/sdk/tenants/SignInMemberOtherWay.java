package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** A person who can sign in another way. {@code domain} is set for {@code not_included} and {@code unchecked_domain} only. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInMemberOtherWay(
        @JsonProperty("user_id") String userId,
        String name,
        String why,
        String domain) {}
