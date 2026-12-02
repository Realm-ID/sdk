package dev.realmid.sdk.passkeys;

import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.RealmException;

import java.util.Map;

/** Typed passkey error (SPEC 3.1, R86): the passkey belongs to a different org than the one named; the error names NO org by design (SPEC 16.12), never fill one in. */
public final class PasskeyWrongOrgException extends RealmException {

    public PasskeyWrongOrgException(String message, int httpStatus, Map<String, Object> details) {
        super(ErrorCode.PASSKEY_WRONG_ORG, message, httpStatus, details);
    }
}
