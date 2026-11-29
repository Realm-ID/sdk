/**
 * RED tests for SPEC §16.8 (`@realm-id/web-bff-realmid` 0.10.0), cite `SPEC16_8_fields`.
 *
 * RED KIND: runtime assertions (missing endpoint keys, adapter fields dropped, `realm.passkeys` undefined).
 * `import * as bff` and `any` casts keep each test failing on its own missing member.
 *
 * NAME CHOICES: the request adapters are driven directly through `realmidBffRequestAdapters` (existing export) and the
 * management calls through the realm with `realmidBffPreset()` (SPEC §16.8 table; the BFF's issuer-snake_case answers
 * are re-cased by the response adapters). The passkey list wire is the issuer's `GET /auth/mfa/authenticators` answer.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRealm } from "@realm-id/web";
import * as bff from "./index.js";

const EP: Record<string, string> = {
  passkeyLoginOptions: "/auth/passkey/login/options",
  mfaPasskeyOptions: "/auth/mfa/passkey/options",
  mfaEnrollPasskeyOptions: "/auth/mfa/enroll/passkey/options",
  passkeyRegisterOptions: "/api/auth/passkeys/register/begin",
  passkeyRegisterFinish: "/api/auth/passkeys/register/finish",
  passkeyList: "/api/auth/mfa/authenticators",
  passkeyItem: "/api/auth/passkeys",
};

test("SPEC16_8_fields: realmidBffEndpoints carries one path per passkey key (the issuer's route under /api, or the typed route)", () => {
  const e = bff.realmidBffEndpoints as unknown as Record<string, string>;
  for (const [k, v] of Object.entries(EP)) assert.equal(e[k], v, k);
});

test("SPEC16_8_fields: the mfaVerify adapter sends method, ceremony_id and credential, and drops an empty code", () => {
  const f = bff.realmidBffRequestAdapters.mfaVerify as (c: any) => Record<string, unknown>;
  const cred = { id: "x", response: { clientDataJSON: "e30" }, x_future: { a: 1 } };
  const body = f({ challengeToken: "CHAL", method: "passkey", ceremonyId: "c1", credential: cred });
  assert.deepEqual(body, { mfa_challenge_token: "CHAL", method: "passkey", ceremony_id: "c1", credential: cred });
  assert.equal("code" in body, false, "an empty code must be dropped, not sent as undefined/empty");
  // W2b row F (UX Q5): the enrol-scoped verify carries the opt-in; omitted when not asked (never defaulted on).
  const opted = f({ challengeToken: "CHAL", method: "passkey", ceremonyId: "c1", credential: cred, emailRecoveryCodes: true });
  assert.equal(opted.email_recovery_codes, true);
  assert.equal("email_recovery_codes" in body, false);
});

test("SPEC16_8_fields: the mfaVerify adapter keeps today's TOTP body", () => {
  const f = bff.realmidBffRequestAdapters.mfaVerify as (c: any) => Record<string, unknown>;
  assert.deepEqual(f({ challengeToken: "CHAL", code: "123456", method: "totp" }), { code: "123456", mfa_challenge_token: "CHAL", method: "totp" });
});

test("SPEC16_8_fields: the login adapter adds ceremony_id and credential", () => {
  const f = bff.realmidBffRequestAdapters.login as (c: any) => Record<string, unknown>;
  const cred = { id: "x", response: { clientDataJSON: "e30" } };
  const body = f({ method: "passkey", ceremonyId: "c1", credential: cred });
  assert.equal(body.method, "passkey");
  assert.equal(body.ceremony_id, "c1");
  assert.deepEqual(body.credential, cred);
});

test("SPEC16_8_fields: the passkey request adapters re-case envelope fields only (challengeToken -> mfa_challenge_token, ceremonyId -> ceremony_id)", () => {
  const a = bff.realmidBffRequestAdapters as unknown as Record<string, ((c: any) => any) | undefined>;
  assert.equal(typeof a.mfaPasskeyOptions, "function", "no mfaPasskeyOptions request adapter");
  assert.deepEqual(a.mfaPasskeyOptions!({ challengeToken: "CHAL" }), { mfa_challenge_token: "CHAL" });
  assert.equal(typeof a.passkeyRegisterFinish, "function", "no passkeyRegisterFinish request adapter");
  const cred = { id: "x", x_future: 1 };
  assert.deepEqual(a.passkeyRegisterFinish!({ ceremonyId: "c1", credential: cred, name: "Mac" }), { ceremony_id: "c1", credential: cred, name: "Mac" });
  // W2b row F: emailRecoveryCodes -> email_recovery_codes, only when set.
  assert.deepEqual(a.passkeyRegisterFinish!({ ceremonyId: "c1", credential: cred, name: "Mac", emailRecoveryCodes: true }), { ceremony_id: "c1", credential: cred, name: "Mac", email_recovery_codes: true });
});

interface Call { url: string; method: string; body: any }

function realmWith(handler: (c: Call) => { status: number; body?: unknown }) {
  const calls: Call[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const c: Call = { url: String(input), method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body as string) : undefined };
    calls.push(c);
    const r = handler(c);
    return new Response(r.body !== undefined ? JSON.stringify(r.body) : null, { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...bff.realmidBffPreset() } as any) as any;
  return { realm, calls };
}

const PK_WIRE = {
  type: "passkey", id: "p1", name: "Mac", aaguid: null, authenticator_name: "iCloud", created_at: 1700000000, last_used_at: 1700000300,
  backup_eligible: true, backup_state: false, transports: ["internal"], state: "active", rp_id: "example.com", sign_in: true,
};
const login = (c: Call) => (c.url.endsWith("/login") ? { status: 200, body: { status: "ok", session_token: "sid", expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "u1" }, tenants: [{ id: "t1", role: "owner" }] } } : c.url.endsWith("/me") ? { status: 401 } : undefined);

test("SPEC16_8_fields: realm.passkeys.list reads the authenticators route, keeps type==passkey entries, snake -> camel", async () => {
  const { realm, calls } = realmWith((c) =>
    login(c) ?? (c.url.endsWith("/api/auth/mfa/authenticators")
      ? { status: 200, body: { authenticators: [{ type: "totp", confirmed: true, created_at: 1 }, PK_WIRE], backup_codes_remaining: 4 } }
      : { status: 404 }));
  try {
    await realm.login({ method: "google", providerToken: "g" });
    const l = await realm.passkeys.list();
    assert.equal(l.length, 1);
    assert.equal(l[0].authenticatorName, "iCloud");
    assert.equal(l[0].backupEligible, true);
    assert.equal(l[0].rpId, "example.com");
    assert.equal(l[0].signIn, true, "W2b row C: the Passkey adapter keeps sign_in -> signIn");
    assert.equal(l[0].lastUsedAt, 1700000300);
    assert.equal(calls.some((c) => c.url.endsWith("/api/auth/mfa/authenticators") && c.method === "GET"), true);
  } finally { realm.close(); }
});

test("SPEC16_8_fields: rename PATCHes and remove DELETEs /api/auth/passkeys/{id}; the Passkey answer is re-cased", async () => {
  const { realm, calls } = realmWith((c) => login(c) ?? (c.url.includes("/api/auth/passkeys/") ? { status: 200, body: { ...PK_WIRE, name: c.body?.name ?? "Mac" } } : { status: 404 }));
  try {
    await realm.login({ method: "google", providerToken: "g" });
    const r = await realm.passkeys.rename("p1", "New");
    assert.equal(r.name, "New");
    assert.equal(r.authenticatorName, "iCloud");
    await realm.passkeys.remove("p1");
    const ren = calls.find((c) => c.method === "PATCH")!;
    assert.ok(ren.url.endsWith("/api/auth/passkeys/p1"));
    assert.deepEqual(ren.body, { name: "New" });
    assert.ok(calls.find((c) => c.method === "DELETE")!.url.endsWith("/api/auth/passkeys/p1"));
  } finally { realm.close(); }
});

test("SPEC16_8_fields: the options response adapters turn snake_case into the canonical camelCase and leave publicKey byte for byte", () => {
  const a = bff.realmidBffAdapters as unknown as Record<string, ((raw: any, ctx?: any) => any) | undefined>;
  for (const k of ["passkeyLoginOptions", "mfaPasskeyOptions", "mfaEnrollPasskeyOptions", "passkeyRegisterOptions"]) {
    assert.equal(typeof a[k], "function", `no ${k} response adapter`);
  }
  const pk = { challenge: "abc", x_future: { n_1: 1 } };
  const out = a.mfaEnrollPasskeyOptions!({ ceremony_id: "c1", public_key: pk, expires_at: "2099-01-01T00:00:00Z", mfa_challenge_token: "enrol" });
  assert.equal(out.ceremonyId, "c1");
  assert.equal(out.challengeToken, "enrol");
  assert.deepEqual(out.publicKey, pk);
});
