/**
 * The typed passkey errors (SPEC §3.1, §16.12; issuer ADR-126). Each is a `RealmError` subclass built by
 * `typedPasskeyError` from the server's code alone, in TWO places: where the HTTP error is decoded
 * (http.ts) and where a replayed refresh outcome is rebuilt (session-lock.ts), so `instanceof` also
 * holds for the loser of a refresh race.
 */

import { RealmError, type ErrorCode } from "./errors.js";

interface Opts { message: string; httpStatus?: number; details?: Record<string, unknown>; retryAfterSeconds?: number }

/** `passkey_second_factor_only`: the passkey's org is domain-SSO, so a passkey cannot open it alone. The org is in `details.tenant_id`. */
export class PasskeySecondFactorOnlyError extends RealmError {
  constructor(o: Opts) { super({ code: "passkey_second_factor_only", ...o }); this.name = "PasskeySecondFactorOnlyError"; }
}

/** `passkey_sign_in_disabled`: the realm's passkey sign-in is switched off; offer another method. */
export class PasskeySignInDisabledError extends RealmError {
  constructor(o: Opts) { super({ code: "passkey_sign_in_disabled", ...o }); this.name = "PasskeySignInDisabledError"; }
}

/** `passkey_already_registered`: the credential already exists in the realm. */
export class PasskeyAlreadyRegisteredError extends RealmError {
  constructor(o: Opts) { super({ code: "passkey_already_registered", ...o }); this.name = "PasskeyAlreadyRegisteredError"; }
}

/** `passkey_wrong_org`: the passkey belongs to a different org than the one named. Names NO org, by design (SPEC §16.12): never fill one in. */
export class PasskeyWrongOrgError extends RealmError {
  constructor(o: Opts) { super({ code: "passkey_wrong_org", ...o }); this.name = "PasskeyWrongOrgError"; }
}

/** The typed error for a passkey code, or undefined when the code is not one the SDK types. */
export function typedPasskeyError(code: ErrorCode | string, o: Opts): RealmError | undefined {
  switch (code) {
    case "passkey_second_factor_only": return new PasskeySecondFactorOnlyError(o);
    case "passkey_sign_in_disabled": return new PasskeySignInDisabledError(o);
    case "passkey_already_registered": return new PasskeyAlreadyRegisteredError(o);
    case "passkey_wrong_org": return new PasskeyWrongOrgError(o);
    default: return undefined;
  }
}
