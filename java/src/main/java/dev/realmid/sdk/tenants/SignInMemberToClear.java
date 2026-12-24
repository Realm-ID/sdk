package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** An own person whose old sign-in may need clearing with {@code users().delinkContact}. {@code account} is {@code other} or {@code not_known}. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInMemberToClear(
        @JsonProperty("user_id") String userId,
        String name,
        @JsonProperty("contact_id") String contactId,
        String address,
        String method,
        String account) {}
