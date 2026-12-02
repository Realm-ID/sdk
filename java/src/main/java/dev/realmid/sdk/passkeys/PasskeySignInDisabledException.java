package dev.realmid.sdk.passkeys;

import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.RealmException;

import java.util.Map;

/** Typed passkey error (SPEC 3.1, R86): the realm's password sign-in is off; offer another method. */
public final class PasskeySignInDisabledException extends RealmException {

    public PasskeySignInDisabledException(String message, int httpStatus, Map<String, Object> details) {
        super(ErrorCode.PASSKEY_SIGN_IN_DISABLED, message, httpStatus, details);
    }
}
