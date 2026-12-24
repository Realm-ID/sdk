package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * A person who can sign in another way. {@code why} is {@code exception}, {@code no_choice}
 * ({@code domain} names it), {@code outside_address} or {@code no_address}.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInMemberOtherWay(
        @JsonProperty("user_id") String userId,
        String name,
        String why,
        String domain) {}
