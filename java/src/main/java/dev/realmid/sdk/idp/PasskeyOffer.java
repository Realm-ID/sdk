package dev.realmid.sdk.idp;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * The {@code passkey} object of the identity-providers response (ADR-126 D8; issuer spec 0.71.0).
 * {@code rpId} is the relying-party id a passkey ceremony runs under, so a screen can say which
 * site's passkeys apply. {@code signIn} says whether a passkey may sign a person in ON ITS OWN
 * here (it follows the realm's password login switch); when false, offer no passkey sign-in button
 * or autofill, but keep offering passkeys at the MFA step.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record PasskeyOffer(
        @JsonProperty("rp_id") @JsonAlias("rpId") String rpId,
        @JsonProperty("sign_in") @JsonAlias("signIn") boolean signIn) {}
