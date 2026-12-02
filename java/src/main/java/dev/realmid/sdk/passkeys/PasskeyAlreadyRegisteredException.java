package dev.realmid.sdk.passkeys;

import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.RealmException;

import java.util.Map;

/** Typed passkey error (SPEC 3.1, R86): the credential already exists in the realm. */
public final class PasskeyAlreadyRegisteredException extends RealmException {

    public PasskeyAlreadyRegisteredException(String message, int httpStatus, Map<String, Object> details) {
        super(ErrorCode.PASSKEY_ALREADY_REGISTERED, message, httpStatus, details);
    }
}
