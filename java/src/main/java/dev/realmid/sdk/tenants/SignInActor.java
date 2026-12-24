package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** Who did something; {@code name} is null when there is none. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInActor(
        String id,
        String name) {}
