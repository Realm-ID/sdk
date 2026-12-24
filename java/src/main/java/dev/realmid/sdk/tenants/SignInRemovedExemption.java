package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** The answer of removeException. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInRemovedExemption(
        String status) {}
