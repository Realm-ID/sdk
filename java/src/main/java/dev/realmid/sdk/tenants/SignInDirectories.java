package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

/** The state the three directory routes answer (SPEC §18). Empty {@code items} means the rule is off.
 * {@code yours}, {@code members} and {@code domains} are null for the platform's side. {@code ownerNotified} is sent only as
 * false: the platform turned the rule off and the owner got no email. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInDirectories(
        List<SignInDirectory> items,
        Yours yours,
        @JsonProperty("accepted_domains") List<String> acceptedDomains,
        Members members,
        List<DomainCount> domains,
        @JsonProperty("last_removed") Removal lastRemoved,
        @JsonProperty("owner_notified") Boolean ownerNotified) {

    /** What the caller's own session says. {@code reason} is set only when {@code canAdd} is false; its values may grow. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Yours(
            String provider,
            @JsonProperty("directory_id") String directoryId,
            String domain,
            @JsonProperty("can_add") boolean canAdd,
            String reason) {}

    /** The active people, each in one bucket. -1 means "could not count", never "none". */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Members(
            int ready,
            @JsonProperty("other_account") int otherAccount,
            @JsonProperty("not_known") int notKnown,
            @JsonProperty("outside_address") int outsideAddress,
            @JsonProperty("no_address") int noAddress,
            int exceptions) {}

    /**
     * One of the organization's domains; {@code peopleOnlyHere} is -1 when unknown. {@code included}
     * is null while the rule is off; {@code waiting} is set only for a checked domain that the rule
     * that is on does not include.
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record DomainCount(
            String domain,
            boolean checked,
            Boolean included,
            @JsonProperty("people_only_here") int peopleOnlyHere,
            Waiting waiting) {}

    /**
     * What includeDomain would do. -1 means "could not count", never "none". {@code locksYouOut}: the
     * caller is one of {@code people} and this session would no longer get in.
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Waiting(
            int people,
            int ready,
            @JsonProperty("with_password") int withPassword,
            @JsonProperty("to_clear") int toClear,
            @JsonProperty("locks_you_out") boolean locksYouOut) {}

    /** When the rule was last turned off and from which side ({@code organization} or {@code platform}). */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Removal(String at, String side) {}
}
