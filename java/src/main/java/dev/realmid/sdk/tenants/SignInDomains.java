package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

/**
 * The state of an organization (SPEC 18.1). {@code available} are the choices that can be made
 * here; empty means not available yet. {@code members} is null for the platform's side.
 * {@code ownerNotified} is sent only as false: the platform took a choice away and the owner got no
 * email. {@code firebaseSignIn}: Firebase is switched on for people of this organization; there
 * {@code company} cannot tell a company account from a private Google account linked to a Firebase
 * account.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SignInDomains(
        List<String> available,
        List<Domain> domains,
        Members members,
        @JsonProperty("owner_notified") Boolean ownerNotified,
        @JsonProperty("firebase_sign_in") boolean firebaseSignIn) {

    /**
     * One domain the organization holds. {@code accounts} is {@code company}, {@code google} or
     * {@code microsoft}, and null without a choice: nobody is bound by the domain. Where choices can
     * be made ({@code available} is not empty) nobody joins by it either; elsewhere joining works as
     * before. A domain that has had a choice stays closed for joining. The five numbers are null for the platform's side; -1 means "could not count", never
     * "none".
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Domain(
            String domain,
            boolean checked,
            String accounts,
            @JsonProperty("directory_id") String directoryId,
            String since,
            Ended ended,
            Integer people,
            Integer ready,
            @JsonProperty("with_password") Integer withPassword,
            @JsonProperty("to_clear") Integer toClear,
            @JsonProperty("people_only_here") Integer peopleOnlyHere) {}

    /** Which choice ended, when, and from which side ({@code organization} or {@code platform}). */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Ended(String at, String side, String from) {}

    /** The active people, each in one bucket. -1 means "could not count", never "none". */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Members(
            int ready,
            @JsonProperty("other_account") int otherAccount,
            @JsonProperty("not_known") int notKnown,
            @JsonProperty("outside_address") int outsideAddress,
            @JsonProperty("no_address") int noAddress,
            int exceptions) {

        /** A count that did not come is -1: unknown, never "none". */
        @JsonCreator
        static Members fromWire(
                @JsonProperty("ready") Integer ready,
                @JsonProperty("other_account") Integer otherAccount,
                @JsonProperty("not_known") Integer notKnown,
                @JsonProperty("outside_address") Integer outsideAddress,
                @JsonProperty("no_address") Integer noAddress,
                @JsonProperty("exceptions") Integer exceptions) {
            return new Members(known(ready), known(otherAccount), known(notKnown), known(outsideAddress),
                    known(noAddress), known(exceptions));
        }

        private static int known(Integer n) { return n == null ? -1 : n; }
    }
}
