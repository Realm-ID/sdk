package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

/** A member who may always come in another way. {@code otherWays} is null when it could not be read, empty when there is no other way in. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInExemption(
        @JsonProperty("user_id") String userId,
        String name,
        @JsonProperty("added_at") String addedAt,
        @JsonProperty("added_by") SignInActor addedBy,
        @JsonProperty("other_ways") List<String> otherWays) {}
