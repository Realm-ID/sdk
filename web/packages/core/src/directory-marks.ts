// SPEC §18.4: the marks of an organization whose sign-in choice this session does not meet.
import type { LoginResponse, NotOpenedTenant, TenantRef } from "./types.js";

type Wire = Record<string, unknown>;

/** The two directory fields of a wire entry, under the SDK's names; empty when it is not marked. */
export function directoryFields(t: Wire): Pick<TenantRef, "directorySignInRequired" | "directory"> {
  if (t.directory_sign_in_required !== true) return {};
  return { directorySignInRequired: true, directory: t.directory as TenantRef["directory"] };
}

/**
 * Which organization is current: `preferred` unless it is refused (SPEC §18.4), else the first that
 * is not. `null` when every one is refused; their marks say why.
 */
export function openTenant(tenants: TenantRef[], preferred: string | null | undefined): string | null {
  if (preferred && !tenants.some((t) => t.id === preferred && t.directorySignInRequired)) return preferred;
  return tenants.find((t) => !t.directorySignInRequired)?.id ?? null;
}

/** A tenant entry with the issuer's snake_case mark also under the SDK's name; others unchanged. */
export function readDirectoryMark(t: TenantRef): TenantRef {
  return (t as unknown as Wire).directory_sign_in_required === true ? { ...t, directorySignInRequired: true } : t;
}

function readNotOpened(n: Wire): NotOpenedTenant {
  const tenantId = (n.tenant_id ?? "") as string;
  const displayName = n.display_name as string | undefined;
  return {
    tenantId,
    ...(displayName !== undefined ? { displayName } : {}),
    code: (n.code ?? "") as string,
    ...(typeof n.provider === "string" ? { provider: n.provider } : {}),
    ...(typeof n.domain === "string" ? { domain: n.domain } : {}),
  };
}

/**
 * The login answer with marks and `notOpened` under the SDK's names. A BFF sends them in the
 * issuer's snake_case (SPEC §18); a response adapter may already have renamed them.
 */
export function readDirectoryMarks(body: LoginResponse): LoginResponse {
  if (!body || typeof body !== "object") return body;
  const notOpened = (body as unknown as Wire).not_opened;
  return {
    ...body,
    ...(Array.isArray(body.tenants) ? { tenants: body.tenants.map(readDirectoryMark) } : {}),
    ...(Array.isArray(notOpened) ? { notOpened: (notOpened as Wire[]).map(readNotOpened) } : {}),
  };
}
