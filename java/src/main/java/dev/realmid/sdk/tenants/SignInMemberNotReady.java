package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * A person of a domain without a fitting account. {@code address} is one at that domain;
 * {@code exception} means the person goes on getting in.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInMemberNotReady(
        @JsonProperty("user_id") String userId,
        String name,
        String address,
        @JsonProperty("with_password") boolean withPassword,
        boolean exception) {}
