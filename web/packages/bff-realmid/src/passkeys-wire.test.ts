/** Extra field-by-field wire assertions for SPEC §16.8 (the adapters are built field by field; every field is asserted). */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as bff from "./index.js";

const req = bff.realmidBffRequestAdapters as unknown as Record<string, (c: any) => any>;
const res = bff.realmidBffAdapters as unknown as Record<string, (raw: any, ctx?: any) => any>;

test("SPEC16_8_fields: login adapter sends tenant_id and every passkey field", () => {
  const cred = { id: "x", x_future: { a: 1 } };
  assert.deepEqual(req.login({ method: "passkey", ceremonyId: "c1", credential: cred, tenantId: "t1" }), {
    method: "passkey", ceremony_id: "c1", credential: cred, tenant_id: "t1",
  });
  assert.equal("ceremony_id" in req.login({ method: "google", providerToken: "g" }), false);
});

test("SPEC16_8_fields: passkeyLoginOptions and mfaEnrollPasskeyOptions request bodies", () => {
  assert.deepEqual(req.passkeyLoginOptions({ tenantId: "t1" }), { tenant_id: "t1" });
  assert.deepEqual(req.passkeyLoginOptions({}), {});
  // Owner ruling Q-W3c-1 (2026-12-01): tenant_id is REQUIRED on the enrol begin; the adapter forwards it.
  assert.deepEqual(req.mfaEnrollPasskeyOptions({ tenantId: "t1" }), { tenant_id: "t1" });
});

test("SPEC16_8_fields: login response keeps recovery_codes, recovery_codes_emailed (false is real) and passkey_reenrol_suggested", () => {
  const base = { status: "ok", session_token: "s", expires_at: 1, user: { id: "u" }, tenants: [{ id: "t", role: "m" }] };
  const a = res.login({ ...base, recovery_codes: ["A", "B"], recovery_codes_emailed: false, passkey_reenrol_suggested: true });
  assert.deepEqual(a.recoveryCodes, ["A", "B"]);
  assert.equal(a.recoveryCodesEmailed, false);
  assert.equal(a.passkeyReenrolSuggested, true);
  const b = res.login(base);
  assert.equal("recoveryCodes" in b, false);
  assert.equal("recoveryCodesEmailed" in b, false);
  assert.equal("passkeyReenrolSuggested" in b, false);
  assert.equal("recoveryCodesEmailed" in res.login({ ...base, recovery_codes_emailed: null }), false);
});

test("SPEC16_8_fields: ceremony responses map ceremony_id, public_key, expires_at, challengeToken; absent stays absent", () => {
  const pk = { challenge: "c", n_1: 1 };
  for (const k of ["passkeyLoginOptions", "mfaPasskeyOptions", "passkeyRegisterOptions"]) {
    const o = res[k]({ ceremony_id: "c1", public_key: pk, expires_at: "2099-01-01T00:00:00Z" });
    assert.deepEqual(o, { ceremonyId: "c1", publicKey: pk, expiresAt: "2099-01-01T00:00:00Z" }, k);
  }
  const m = res.mfaPasskeyOptions({ ceremony_id: "c1", public_key: pk, mfa_challenge_token: "T" });
  assert.equal(m.challengeToken, "T");
});

test("SPEC16_8_fields: passkeyRegisterFinish response carries recovery codes; list filters to passkeys and wraps", () => {
  const w = { id: "p", name: "n", authenticator_name: "A", created_at: 1, backup_eligible: true, backup_state: false, transports: ["usb"], state: "active", rp_id: "r", recovery_codes: ["X"], recovery_codes_emailed: false };
  const p = res.passkeyRegisterFinish(w);
  assert.deepEqual(p.recoveryCodes, ["X"]);
  assert.equal(p.recoveryCodesEmailed, false);
  assert.equal(p.rpId, "r");
  assert.equal(p.authenticatorName, "A");
  const l = res.passkeyList({ authenticators: [{ type: "totp" }, { type: "passkey", ...w }], backup_codes_remaining: 1 });
  assert.equal(l.passkeys.length, 1);
  assert.equal(l.passkeys[0].id, "p");
  assert.deepEqual(res.passkeyList({ authenticators: [] }), { passkeys: [] });
});
