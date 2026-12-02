/**
 * Browser WebAuthn plumbing for passkeys (SPEC §16.7). Zero dependencies: only the browser's own
 * `navigator.credentials` and `PublicKeyCredential`. Nothing here talks to a server.
 *
 *  - {@link passkeySupport} says what this browser can do.
 *  - {@link toCreationOptions} / {@link toRequestOptions} / {@link credentialToJSON} cross the JSON <-> binary
 *    boundary, preferring the browser's own `parse*FromJSON` / `toJSON` and falling back to a manual
 *    base64url codec.
 *  - {@link CeremonyGuard} is the "one ceremony at a time per realm" rule, and maps a DOMException to a
 *    `RealmError` (§3.1).
 */

import { RealmError } from "./errors.js";
import type { PasskeySupport } from "./types.js";

type Json = Record<string, any>;

function pkc(): any {
  if (typeof window === "undefined") return undefined;
  return (window as any).PublicKeyCredential;
}

/** `window.isSecureContext && "PublicKeyCredential" in window` (SPEC §16.7). Synchronous. */
export function hasWebauthn(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as any;
  return !!w.isSecureContext && "PublicKeyCredential" in w && typeof navigator !== "undefined" && !!navigator.credentials;
}

export async function passkeySupport(): Promise<PasskeySupport> {
  if (!hasWebauthn()) return { webauthn: false, platform: false, conditional: false };
  const C = pkc();
  const ask = async (f: unknown): Promise<boolean> => {
    try {
      return typeof f === "function" ? (await f.call(C)) === true : false;
    } catch {
      return false;
    }
  };
  let relatedOrigins: boolean | undefined;
  try {
    const caps = typeof C.getClientCapabilities === "function" ? await C.getClientCapabilities() : undefined;
    if (typeof caps?.relatedOrigins === "boolean") relatedOrigins = caps.relatedOrigins;
  } catch {
    relatedOrigins = undefined;
  }
  return {
    webauthn: true,
    platform: await ask(C.isUserVerifyingPlatformAuthenticatorAvailable),
    conditional: await ask(C.isConditionalMediationAvailable),
    relatedOrigins,
  };
}

/* -------------------------------------------------- base64url */

export function b64uToBuffer(s: string): ArrayBuffer {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export function bufferToB64u(buf: ArrayBuffer | ArrayBufferView): string {
  const bytes = ArrayBuffer.isView(buf)
    ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    : new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const decodeId = <T extends Json>(d: T): T => (typeof d?.id === "string" ? { ...d, id: b64uToBuffer(d.id) } : d);

/* -------------------------------------------------- options */

export function toCreationOptions(json: Json): any {
  const C = pkc();
  if (typeof C?.parseCreationOptionsFromJSON === "function") return C.parseCreationOptionsFromJSON(json);
  const out: Json = { ...json, challenge: b64uToBuffer(json.challenge) };
  if (json.user && typeof json.user.id === "string") out.user = { ...json.user, id: b64uToBuffer(json.user.id) };
  if (Array.isArray(json.excludeCredentials)) out.excludeCredentials = json.excludeCredentials.map(decodeId);
  return out;
}

export function toRequestOptions(json: Json): any {
  const C = pkc();
  if (typeof C?.parseRequestOptionsFromJSON === "function") return C.parseRequestOptionsFromJSON(json);
  const out: Json = { ...json, challenge: b64uToBuffer(json.challenge) };
  if (Array.isArray(json.allowCredentials)) out.allowCredentials = json.allowCredentials.map(decodeId);
  return out;
}

/** The browser's credential as `RegistrationResponseJSON` / `AuthenticationResponseJSON`. */
export function credentialToJSON(cred: any): Json {
  try {
    if (typeof cred?.toJSON === "function") return cred.toJSON();
  } catch {
    /* fall through to the manual encoder */
  }
  const r = cred.response ?? {};
  const response: Json = { clientDataJSON: bufferToB64u(r.clientDataJSON) };
  if (r.attestationObject) {
    response.attestationObject = bufferToB64u(r.attestationObject);
    response.transports = typeof r.getTransports === "function" ? r.getTransports() : [];
  } else {
    response.authenticatorData = bufferToB64u(r.authenticatorData);
    response.signature = bufferToB64u(r.signature);
    response.userHandle = r.userHandle ? bufferToB64u(r.userHandle) : null;
  }
  const out: Json = {
    id: cred.id,
    rawId: bufferToB64u(cred.rawId),
    type: cred.type,
    clientExtensionResults: typeof cred.getClientExtensionResults === "function" ? cred.getClientExtensionResults() : {},
    response,
  };
  if (cred.authenticatorAttachment) out.authenticatorAttachment = cred.authenticatorAttachment;
  return out;
}

/* -------------------------------------------------- errors */

/** Map what `navigator.credentials` threw to a `RealmError` (SPEC §16.7 table). */
export function mapPasskeyError(e: unknown, op: "get" | "create"): RealmError {
  if (e instanceof RealmError) return e;
  const name = (e as { name?: string } | null)?.name;
  const msg = (e as Error | null)?.message ?? "";
  switch (name) {
    case "NotAllowedError":
      return new RealmError("passkey_cancelled", "The passkey request was cancelled or timed out.");
    case "AbortError":
      return new RealmError("passkey_aborted", "The passkey request was aborted.");
    case "InvalidStateError":
      return op === "create"
        ? new RealmError("passkey_already_registered", "This passkey is already registered.")
        : new RealmError("passkey_failed", msg || "The passkey request failed.");
    case "SecurityError":
      return new RealmError("passkey_origin_mismatch", msg || "This page cannot use that passkey.");
    case "NotSupportedError":
    case "ConstraintError":
      return new RealmError("passkey_unsupported", msg || "This browser or authenticator cannot do that.");
    default:
      return new RealmError("passkey_failed", msg || "The passkey request failed.");
  }
}

export function unsupportedError(): RealmError {
  return new RealmError("passkey_unsupported", "This browser cannot use passkeys here.");
}

/* -------------------------------------------------- one ceremony at a time */

export interface CeremonyOptions {
  mediation?: "optional" | "conditional" | "silent" | "required";
  signal?: AbortSignal;
}

/**
 * One guard per realm. A modal `get` / `create` aborts a pending conditional `get` first, and a new
 * conditional `get` replaces an older one, so the browser never holds two.
 */
export class CeremonyGuard {
  private conditional: AbortController | null = null;

  async get(publicKey: Json, o: CeremonyOptions = {}): Promise<Json> {
    return this.run("get", o.mediation === "conditional", o.signal, async (signal) => {
      const req: Json = { publicKey: toRequestOptions(publicKey), signal };
      if (o.mediation) req.mediation = o.mediation;
      return navigator.credentials.get(req as CredentialRequestOptions);
    });
  }

  async create(publicKey: Json, o: CeremonyOptions = {}): Promise<Json> {
    return this.run("create", false, o.signal, async (signal) =>
      navigator.credentials.create({ publicKey: toCreationOptions(publicKey), signal } as CredentialCreationOptions),
    );
  }

  private async run(
    op: "get" | "create",
    conditional: boolean,
    external: AbortSignal | undefined,
    fn: (signal: AbortSignal) => Promise<unknown>,
  ): Promise<Json> {
    if (!hasWebauthn()) throw unsupportedError();
    this.conditional?.abort();
    const ctl = new AbortController();
    this.conditional = conditional ? ctl : null;
    const onAbort = () => ctl.abort();
    if (external) {
      if (external.aborted) ctl.abort();
      else external.addEventListener("abort", onAbort, { once: true });
    }
    try {
      const cred = await fn(ctl.signal);
      if (!cred) throw new RealmError("passkey_cancelled", "The passkey request was cancelled.");
      return credentialToJSON(cred);
    } catch (e) {
      throw mapPasskeyError(e, op);
    } finally {
      external?.removeEventListener("abort", onAbort);
      if (this.conditional === ctl) this.conditional = null;
    }
  }
}
