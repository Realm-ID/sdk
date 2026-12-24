package dev.realmid.sdk.federation;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Whom a binding signs in (SPEC 17.1). {@code kind} is {@code platform}, {@code platform_mgmt} or
 * {@code service_account}; {@code tenantId} and {@code userId} are sent only for
 * {@code service_account}. The SDK does not check the shape: the issuer answers
 * {@code 400 invalid_target}.
 * No released server has workload links yet.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonInclude(JsonInclude.Include.NON_NULL)
public record FederationBindingTarget(
        String kind,
        @JsonProperty("tenant_id") @JsonAlias("tenantId") String tenantId,
        @JsonProperty("user_id") @JsonAlias("userId") String userId) {

    /** A link: the service account {@code userId} of the organization {@code tenantId}. */
    public static FederationBindingTarget serviceAccount(String tenantId, String userId) {
        return new FederationBindingTarget("service_account", tenantId, userId);
    }
}
