package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * What a choice would do (SPEC 18.1). -1 means "could not count", never "none". {@code accounts},
 * {@code ready}, {@code withPassword} and {@code toClear} are null for {@code none}.
 * {@code directoryId} is what the server looked up; hand it to {@code setDomain}.
 * {@code locksYouOut}: the caller's session would no longer open the organization, and
 * {@code reason} is then {@code locks_you_out} or {@code sign_in_again}. {@code otherWays} is how
 * many can still sign in another way after this choice; null for {@code none}.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInPreview(
        String domain,
        String accounts,
        @JsonProperty("directory_id") String directoryId,
        int people,
        Integer ready,
        @JsonProperty("with_password") Integer withPassword,
        @JsonProperty("to_clear") Integer toClear,
        @JsonProperty("shut_out_elsewhere") int shutOutElsewhere,
        @JsonProperty("locks_you_out") boolean locksYouOut,
        String reason,
        @JsonProperty("other_ways") Integer otherWays) {

    /** A count of {@code people} or {@code shut_out_elsewhere} that did not come is -1: unknown. */
    @JsonCreator
    static SignInPreview fromWire(
            @JsonProperty("domain") String domain,
            @JsonProperty("accounts") String accounts,
            @JsonProperty("directory_id") String directoryId,
            @JsonProperty("people") Integer people,
            @JsonProperty("ready") Integer ready,
            @JsonProperty("with_password") Integer withPassword,
            @JsonProperty("to_clear") Integer toClear,
            @JsonProperty("shut_out_elsewhere") Integer shutOutElsewhere,
            @JsonProperty("locks_you_out") boolean locksYouOut,
            @JsonProperty("reason") String reason,
            @JsonProperty("other_ways") Integer otherWays) {
        return new SignInPreview(domain, accounts, directoryId, people == null ? -1 : people, ready,
                withPassword, toClear, shutOutElsewhere == null ? -1 : shutOutElsewhere, locksYouOut, reason,
                otherWays);
    }
}
