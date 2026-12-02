package dev.realmid.sdk.passkeys;

import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.RealmException;

import java.util.Map;

/** Typed passkey error (SPEC 3.1, R86): the passkey's org is domain-SSO, so a passkey cannot open it alone; the org is in getDetails().get("tenant_id"). */
public final class PasskeySecondFactorOnlyException extends RealmException {

    public PasskeySecondFactorOnlyException(String message, int httpStatus, Map<String, Object> details) {
        super(ErrorCode.PASSKEY_SECOND_FACTOR_ONLY, message, httpStatus, details);
    }
}
