/**
 * Passkey (WebAuthn) client surface, SPEC §16.2, §16.3, §16.11. Ceremony JSON (`publicKey`, `credential`)
 * travels as opaque values and the SDK never inspects them. Every passkey route answers BARE JSON (the
 * issuer handlers return raw(...), issuer/internal/httpapi/passkeys_self.go, passkey_mfa.go,
 * passkey_admin.go), never `{data:...}`. Timestamps are unix seconds, except `expiresAt` of a ceremony,
 * an RFC 3339 string.
 */

import type { HttpClient } from "./http.js";
import type { Authenticator, AuthenticatorList } from "./auth.js";
import type { MeAuth } from "./me.js";

/** The answer of every ceremony-begin route (swagger `PasskeyCeremony`). */
export interface PasskeyCeremony {
  ceremonyId: string;
  /** WebAuthn options JSON, passed through untouched. */
  publicKey: unknown;
  /** RFC 3339, as the wire sends it. */
  expiresAt: string;
  /** Set only by `auth.mfaEnrollPasskeyOptions` (an ENROLL-scoped challenge). */
  mfaChallengeToken?: string;
}

/**
 * One registered passkey (SPEC §16.11). `lastUsedAt` is `undefined` = never used. `recoveryCodes` (shown
 * once) and `recoveryCodesEmailed` appear only on the register-finish answer; `recoveryCodesEmailed` is
 * `undefined` unless the opt-in was sent AND codes were issued, and `false` means "not sent".
 */
export interface Passkey {
  type?: string;
  id: string;
  name: string;
  aaguid?: string;
  authenticatorName?: string;
  createdAt: number;
  lastUsedAt?: number;
  backupEligible: boolean;
  backupState: boolean;
  transports: string[];
  /** `"active"` | `"orphaned"`. */
  state: string;
  rpId: string;
  /** This passkey can sign its person in on its own right now. Display only. */
  signIn?: boolean;
  recoveryCodes?: string[];
  recoveryCodesEmailed?: boolean;
}

/** The answer of `tenants.users.revokePasskeys`. */
export interface PasskeyRevokeResult {
  revoked: number;
  sessionsRevoked: number;
}

/** Input to `me.passkeys.registerFinish`. `emailRecoveryCodes` is the person's opt-in, sent only when true. */
export interface PasskeyRegisterRequest extends MeAuth {
  ceremonyId: string;
  /** The browser's RegistrationResponseJSON, passed through unchanged. */
  credential: unknown;
  name?: string;
  emailRecoveryCodes?: boolean;
}

export interface RawPasskeyCeremony {
  ceremony_id: string;
  public_key: unknown;
  expires_at: string;
  mfa_challenge_token?: string;
}

/** The passkey fields of one wire entry (a register-finish answer, a rename answer, or an authenticators entry). */
type RawPasskey = Authenticator & { recovery_codes?: string[]; recovery_codes_emailed?: boolean | null };

export function mapCeremony(r: RawPasskeyCeremony): PasskeyCeremony {
  const out: PasskeyCeremony = { ceremonyId: r.ceremony_id, publicKey: r.public_key, expiresAt: r.expires_at };
  if (r.mfa_challenge_token) out.mfaChallengeToken = r.mfa_challenge_token;
  return out;
}

export function mapPasskey(a: RawPasskey): Passkey {
  const p: Passkey = {
    type: a.type,
    id: a.id ?? "",
    name: a.name ?? "",
    createdAt: a.created_at,
    backupEligible: a.backup_eligible === true,
    backupState: a.backup_state === true,
    transports: a.transports ?? [],
    state: a.state ?? "",
    rpId: a.rp_id ?? "",
  };
  if (a.aaguid) p.aaguid = a.aaguid;
  if (a.authenticator_name) p.authenticatorName = a.authenticator_name;
  if (a.last_used_at) p.lastUsedAt = a.last_used_at;
  if (a.sign_in !== undefined && a.sign_in !== null) p.signIn = a.sign_in === true;
  if (a.recovery_codes && a.recovery_codes.length > 0) p.recoveryCodes = a.recovery_codes;
  if (typeof a.recovery_codes_emailed === "boolean") p.recoveryCodesEmailed = a.recovery_codes_emailed;
  return p;
}

/** The `type == "passkey"` entries of an authenticator list (SPEC §16.11). */
export function passkeysOf(l: AuthenticatorList): Passkey[] {
  return (l.authenticators ?? []).filter((a) => a.type === "passkey").map((a) => mapPasskey(a));
}

/**
 * `realm.me.passkeys` (SPEC §16.3). Every call carries the person's token as `X-User-Token` beside the
 * platform bearer, like every `realm.me` call; with no actor it is refused locally as `ActorRequiredError`.
 */
export class PasskeysClient {
  constructor(private readonly http: HttpClient) {}

  private authOf(a: MeAuth | undefined): { requireActor: true; headers?: Record<string, string> } {
    if (a?.userToken) return { requireActor: true, headers: { "X-User-Token": a.userToken } };
    return { requireActor: true };
  }

  /** Starts a registration — `POST /auth/passkeys/register/begin`. The issuer gates it (412 step-up, or 409 `passkey_needs_fresh_sign_in`). */
  async registerOptions(auth?: MeAuth): Promise<PasskeyCeremony> {
    const raw = await this.http.request<RawPasskeyCeremony>({
      method: "POST", path: "/auth/passkeys/register/begin", body: {}, ...this.authOf(auth),
    });
    return mapCeremony(raw);
  }

  /**
   * Completes a registration — `POST /auth/passkeys/register/finish`. The answer carries `recoveryCodes`
   * (shown once) only when this passkey became the person's first second factor.
   */
  async registerFinish(req: PasskeyRegisterRequest): Promise<Passkey> {
    const body: Record<string, unknown> = { ceremony_id: req.ceremonyId, credential: req.credential };
    if (req.name) body["name"] = req.name;
    if (req.emailRecoveryCodes) body["email_recovery_codes"] = true;
    const raw = await this.http.request<RawPasskey>({
      method: "POST", path: "/auth/passkeys/register/finish", body, ...this.authOf(req),
    });
    return mapPasskey(raw);
  }

  /** The caller's passkeys: `GET /auth/mfa/authenticators` filtered to `type == "passkey"`. */
  async list(auth?: MeAuth): Promise<Passkey[]> {
    const raw = await this.http.request<AuthenticatorList>({
      method: "GET", path: "/auth/mfa/authenticators", ...this.authOf(auth),
    });
    return passkeysOf(raw);
  }

  /** Renames a passkey — `PATCH /auth/passkeys/{id}` (name 1-120). `404 passkey_not_found` for an id that is not the caller's. */
  async rename(id: string, name: string, auth?: MeAuth): Promise<Passkey> {
    const raw = await this.http.request<RawPasskey>({
      method: "PATCH", path: `/auth/passkeys/${encodeURIComponent(id)}`, body: { name }, ...this.authOf(auth),
    });
    return mapPasskey(raw);
  }

  /**
   * Removes a passkey — `DELETE /auth/passkeys/{id}`. Errors: 404 `passkey_not_found`, 409
   * `last_mfa_factor`, 409 `passkey_needs_fresh_sign_in`, and the 412 step-up the caller answers.
   */
  async remove(id: string, auth?: MeAuth): Promise<void> {
    await this.http.request({
      method: "DELETE", path: `/auth/passkeys/${encodeURIComponent(id)}`, ...this.authOf(auth),
    });
  }
}
