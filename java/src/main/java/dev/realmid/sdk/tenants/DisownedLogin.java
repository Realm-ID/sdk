package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * A provider login (method + the provider's UID) that a delink or a reasoned
 * address edit disowned (SPEC 16.1).
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record DisownedLogin(
        String method,
        @JsonProperty("provider_uid") String providerUid
) {}
