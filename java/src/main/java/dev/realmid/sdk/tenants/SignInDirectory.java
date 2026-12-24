package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** The directory an organization named (SPEC 18). {@code directoryId} is the value the rule compares; {@code addedBy} is null for the platform's side. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInDirectory(
        String id,
        String provider,
        @JsonProperty("directory_id") String directoryId,
        String domain,
        @JsonProperty("added_at") String addedAt,
        @JsonProperty("added_by") SignInActor addedBy) {}
