package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** A person a choice would shut out elsewhere ({@code SignInPreview.shutOutElsewhere}). */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInMemberShutOut(
        @JsonProperty("user_id") String userId,
        String name,
        String address) {}
