import { test } from "node:test";
import { strict as assert } from "node:assert";
import { createMemorySessionStore } from "./session-store.js";
import { createRealm } from "./realm.js";
import { RealmError } from "./errors.js";
import { isPlatformMint } from "./auth-mint-helpers.test.js";
import * as sdk from "./index.js";

// RED tests for SPEC §16 (passkeys), written before the implementation (W2-sdk, 2026-11-28).
// RED KIND: runtime (`... is not a function` / undefined, under tsx) AND type errors (`tsc --noEmit
// -p tsconfig.test.json`: the members and exports below do not exist). Fakes reply in the issuer
// swagger 0.71.0 shape (snake_case, bare); the decoder shape per handler is the builder's to confirm
// (SPEC §16.2). ts result casing for the ceremony ({ceremonyId, publicKey, expiresAt}) is an
// ASSUMPTION following me.* / revokePasskeys camelCase: SPEC §16.3 does not state it (spec gap).

interface Cap { method: string; path: string; headers: Record<string, string>; body?: any }

const CRED = { id: "AQID", rawId: "AQID", type: "public-key", response: { clientDataJSON: "e30", userHandle: null }, clientExtensionResults: {}, x_future_field: { a: 1 } };
const PK = { type: "passkey", id: "p1", name: "Mac", created_at: 1700000000, backup_eligible: true, backup_state: false, transports: ["internal"], state: "active", rp_id: "example.com", sign_in: true };

function rig(routes: Record<string, (c: Cap) => unknown | Response>) {
  const calls: Cap[] = [];
  const realm = createRealm({
    sessionStore: createMemorySessionStore(), realmId: "r1", apiKey: "rk_live_x", baseUrl: "https://auth.test", origin: "https://app.test",
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (isPlatformMint(url, init)) {
        return new Response(JSON.stringify({ status: "ok", subject_type: "platform", refresh_token: "rp", access_token: "pt_x", expires_in: 300 }), { status: 200, headers: { "content-type": "application/json" } });
      }
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((v, k) => { headers[k] = v; });
      const cap: Cap = { method: init?.method ?? "GET", path: new URL(url).pathname, headers, body: typeof init?.body === "string" && init.body ? JSON.parse(init.body) : undefined };
      calls.push(cap);
      const h = routes[`${cap.method} ${cap.path}`] ?? routes[cap.path];
      if (!h) return new Response(JSON.stringify({ error: { code: "not_found", message: cap.path } }), { status: 404, headers: { "content-type": "application/json" } });
      const out = h(cap);
      return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
  });
  return { realm, calls };
}
const errRes = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ error: { code, message: "m", ...extra } }), { status, headers: { "content-type": "application/json" } });
const loginBody = (extra: Record<string, unknown> = {}) => ({ access_token: "", refresh_token: "rt", expires_in: 900, user: { id: "u1" }, tenants: [], ...extra });
const ceremony = (extra: Record<string, unknown> = {}) => ({ ceremony_id: "c1", public_key: { challenge: "abc", allowCredentials: [] }, expires_at: "2026-11-28T10:05:00Z", ...extra });

test("SPEC16_3_passkey_login: options then login with grant_type passkey, credential byte for byte", async () => {
  const { realm, calls } = rig({
    "/auth/passkeys/login/begin": () => ceremony(),
    "/auth/login": () => loginBody({ passkey_reenrol_suggested: true }),
  });
  const opt = await realm.auth.passkeyLoginOptions({ tenantId: "t1", onBehalfOfIp: "203.0.113.5" });
  assert.equal(opt.ceremonyId, "c1");
  assert.equal(opt.expiresAt, "2026-11-28T10:05:00Z"); // stays a string in ts
  assert.deepEqual(opt.publicKey, { challenge: "abc", allowCredentials: [] });
  const c0 = calls.find((c) => c.path === "/auth/passkeys/login/begin")!;
  assert.equal(c0.headers["x-on-behalf-of-ip"], "203.0.113.5");
  assert.equal(c0.body.tenant_id, "t1");

  const s = await realm.auth.passkeyLogin({ ceremonyId: "c1", credential: CRED, tenantId: "t1" });
  assert.equal(s.refreshToken, "rt");
  assert.equal(s.passkeyReenrolSuggested, true);
  const l = calls.filter((c) => c.path === "/auth/login").pop()!;
  assert.equal(l.body.grant_type, "passkey");
  assert.equal(l.body.ceremony_id, "c1");
  assert.equal(l.body.tenant_id, "t1");
  assert.deepEqual(l.body.credential, CRED); // unknown inner field survives
  assert.equal(l.body.method, undefined);
});

test("SPEC16_3_mfa_credential: credential replaces code; both set is refused locally", async () => {
  const { realm, calls } = rig({
    "/auth/mfa/passkey/begin": () => ceremony({ ceremony_id: "c9" }),
    "/auth/mfa/verify": () => loginBody({ recovery_codes: ["a-b"], passkey_reenrol_suggested: true }),
  });
  const o = await realm.auth.mfaPasskeyOptions({ challengeToken: "chal" });
  assert.equal(o.ceremonyId, "c9");
  assert.equal(calls.find((c) => c.path === "/auth/mfa/passkey/begin")!.body.mfa_challenge_token, "chal");

  const s = await realm.auth.mfaVerify({ challengeToken: "chal", ceremonyId: "c9", credential: CRED });
  const v = calls.filter((c) => c.path === "/auth/mfa/verify").pop()!;
  assert.equal(v.body.method, "passkey");
  assert.equal(v.body.ceremony_id, "c9");
  assert.equal("code" in v.body, false);
  assert.deepEqual(v.body.credential, CRED);
  assert.deepEqual(s.recoveryCodes, ["a-b"]);
  assert.equal(s.passkeyReenrolSuggested, true);

  const n = calls.length;
  for (const bad of [
    { challengeToken: "c", code: "123456", ceremonyId: "c", credential: CRED },
    { challengeToken: "c", method: "passkey" },
    { challengeToken: "c", method: "totp", ceremonyId: "c", credential: CRED },
    { challengeToken: "c", method: "otp", ceremonyId: "c", credential: CRED },
  ]) {
    await assert.rejects(() => realm.auth.mfaVerify(bad as never), (e: unknown) => e instanceof RealmError && e.code === "bad_request");
  }
  assert.equal(calls.length, n, "issuer must not be called for a locally refused request");
  await realm.auth.mfaVerify({ challengeToken: "c", code: "123456" });
  assert.equal(calls.filter((c) => c.path === "/auth/mfa/verify").pop()!.body.method, "totp");
});

test("SPEC16_3_enrol_passkey_requires_tenant: refused locally, no HTTP call", async () => {
  const { realm, calls } = rig({
    "/auth/mfa/enroll/passkey/begin": () => ceremony({ ceremony_id: "ce", mfa_challenge_token: "enrol-chal" }),
  });
  const before = calls.length;
  await assert.rejects(
    () => realm.auth.mfaEnrollPasskeyOptions({ refreshToken: "rt-1", tenantId: "" }),
    (e: unknown) => e instanceof RealmError && e.code === "bad_request" && e.details?.server_code === "missing_tenant_id",
  );
  assert.equal(calls.length, before);
});

test("SPEC16_3_enrol_passkey_forwards_on_behalf_of_ip: like the sibling begins; absent when unset", async () => {
  const { realm, calls } = rig({
    "/auth/mfa/enroll/passkey/begin": () => ceremony({ ceremony_id: "ce", mfa_challenge_token: "enrol-chal" }),
  });
  await realm.auth.mfaEnrollPasskeyOptions({ refreshToken: "rt-1", tenantId: "t-1", onBehalfOfIp: "198.51.100.7" });
  await realm.auth.mfaEnrollPasskeyOptions({ refreshToken: "rt-1", tenantId: "t-1" });
  const bs = calls.filter((c) => c.path === "/auth/mfa/enroll/passkey/begin");
  assert.equal(bs[0]!.headers["x-on-behalf-of-ip"], "198.51.100.7");
  assert.equal(bs[1]!.headers["x-on-behalf-of-ip"], undefined);
});

test("SPEC16_3_enrol_passkey: begin with refresh token, then verify; recovery codes decoded", async () => {
  const { realm, calls } = rig({
    "/auth/mfa/enroll/passkey/begin": () => ceremony({ ceremony_id: "ce", mfa_challenge_token: "enrol-chal" }),
    "/auth/mfa/verify": () => loginBody({ recovery_codes: ["r1", "r2"], recovery_codes_emailed: true }),
  });
  const o = await realm.auth.mfaEnrollPasskeyOptions({ refreshToken: "rt-1", userToken: "ut-1", tenantId: "t-1" });
  assert.equal(o.mfaChallengeToken, "enrol-chal");
  const b = calls.find((c) => c.path === "/auth/mfa/enroll/passkey/begin")!;
  assert.equal(b.headers["authorization"], "Bearer pt_x");
  assert.equal(b.headers["x-user-token"], "ut-1");
  assert.equal(b.body.refresh_token, "rt-1");
  assert.equal(b.body.tenant_id, "t-1");
  const s = await realm.auth.mfaVerify({ challengeToken: o.mfaChallengeToken!, method: "passkey", ceremonyId: "ce", credential: CRED, emailRecoveryCodes: true });
  assert.deepEqual(s.recoveryCodes, ["r1", "r2"]);
  // W2b row F (ADR-126 D4 F4 rule 8, UX Q5): opt-in sent as email_recovery_codes, answer decoded.
  const v1 = calls.filter((c) => c.path === "/auth/mfa/verify").pop()!;
  assert.equal(v1.body.email_recovery_codes, true);
  assert.equal(s.recoveryCodesEmailed, true);
  await realm.auth.mfaVerify({ challengeToken: o.mfaChallengeToken!, method: "passkey", ceremonyId: "ce", credential: CRED });
  const v2 = calls.filter((c) => c.path === "/auth/mfa/verify").pop()!;
  assert.equal("email_recovery_codes" in v2.body, false, "never defaulted on");
});

test("SPEC16_5_user_token: me.passkeys.* carry the platform bearer + X-User-Token", async () => {
  const { realm, calls } = rig({
    "/auth/passkeys/register/begin": () => ceremony(),
    "/auth/passkeys/register/finish": () => ({ ...PK, recovery_codes: ["rc1"], recovery_codes_emailed: false }),
    "/auth/mfa/authenticators": () => ({ authenticators: [{ type: "totp", confirmed: true, created_at: 1, confirmed_at: 2 }, PK], backup_codes_remaining: 2 }),
    "PATCH /auth/passkeys/p1": (c) => ({ ...PK, name: c.body.name }),
    "DELETE /auth/passkeys/p1": () => ({ status: "ok" }),
  });
  const me = realm.withUserToken("ut-9").me;
  const o = await me.passkeys.registerOptions();
  assert.equal(o.ceremonyId, "c1");
  const p = await me.passkeys.registerFinish({ ceremonyId: "c1", credential: CRED, name: "Work Mac", emailRecoveryCodes: true });
  assert.equal(p.id, "p1");
  // W2b rows F and C: opt-in sent; `false` ("not sent") is kept, not dropped; sign_in decoded.
  assert.equal(calls.find((c) => c.path === "/auth/passkeys/register/finish")!.body.email_recovery_codes, true);
  assert.equal(p.recoveryCodesEmailed, false);
  assert.equal(p.signIn, true);
  assert.equal(p.createdAt, 1700000000);
  assert.equal(p.lastUsedAt, undefined);
  assert.equal(p.rpId, "example.com");
  assert.deepEqual(p.recoveryCodes, ["rc1"]);
  const fin = calls.find((c) => c.path === "/auth/passkeys/register/finish")!;
  assert.equal(fin.body.ceremony_id, "c1");
  assert.equal(fin.body.name, "Work Mac");
  assert.deepEqual(fin.body.credential, CRED);
  const l = await me.passkeys.list();
  assert.deepEqual(l.map((x) => x.id), ["p1"], "list keeps only passkey entries");
  assert.equal((await me.passkeys.rename("p1", "New")).name, "New");
  await me.passkeys.remove("p1");
  for (const c of calls) {
    assert.equal(c.headers["authorization"], "Bearer pt_x", c.path);
    assert.equal(c.headers["x-user-token"], "ut-9", c.path);
  }
  await assert.rejects(() => realm.me.passkeys.list(), (e: unknown) => e instanceof RealmError && e.code === "actor_required");
});

test("SPEC16_3_delete_fresh_sign_in: 409s surface as their own codes, not as a step-up", async () => {
  const { realm } = rig({
    "DELETE /auth/passkeys/p1": () => errRes(409, "passkey_needs_fresh_sign_in"),
    "DELETE /auth/passkeys/p2": () => errRes(409, "last_mfa_factor"),
  });
  const me = realm.withUserToken("u").me;
  await assert.rejects(() => me.passkeys.remove("p1"), (e: unknown) => e instanceof RealmError && e.code === "passkey_needs_fresh_sign_in");
  await assert.rejects(() => me.passkeys.remove("p2"), (e: unknown) => e instanceof RealmError && e.code === "last_mfa_factor");
});

test("SPEC16_3_revoke_passkeys: admin removal decodes both counts", async () => {
  const { realm, calls } = rig({ "POST /tenants/t1/users/u1/passkeys/revoke": () => ({ revoked: 2, sessions_revoked: 3 }) });
  const out = await realm.withUserToken("adm").tenants.users.revokePasskeys("t1", "u1");
  assert.deepEqual(out, { revoked: 2, sessionsRevoked: 3 });
  assert.equal(calls[0]!.headers["x-user-token"], "adm");
});

test("SPEC16_11_authenticator / SPEC16_11_mixed_list: one decoder, split on type, absent last_used_at = never", async () => {
  const { realm } = rig({
    "/auth/mfa/authenticators": () => ({
      authenticators: [
        { type: "totp", confirmed: true, created_at: 1700000000, confirmed_at: 1700000100 },
        { ...PK, id: "p1", last_used_at: 1700000300, authenticator_name: "iCloud", aaguid: null },
        { ...PK, id: "p2", state: "orphaned", transports: [], sign_in: false },
      ],
      backup_codes_remaining: 4,
    }),
  });
  const me = realm.withUserToken("u").me;
  const ps = await me.passkeys.list();
  assert.equal(ps.length, 2);
  assert.equal(ps[0]!.lastUsedAt, 1700000300);
  assert.equal(ps[0]!.authenticatorName, "iCloud");
  assert.equal(ps[1]!.lastUsedAt, undefined);
  assert.equal(ps[1]!.state, "orphaned");
  // W2b row C: sign_in is per entry (display only).
  assert.equal(ps[0]!.signIn, true);
  assert.equal(ps[1]!.signIn, false);
  const raw = await realm.withUserToken("u").auth.listAuthenticators();
  assert.equal(raw.authenticators.length, 3);
  assert.equal(raw.authenticators[0]!.type, "totp");
  assert.equal(raw.authenticators[0]!.confirmed_at, 1700000100);
});

test("SPEC16_12_second_factor_only: the LOGIN is refused, typed, org named; the mid-session mint is kept", async () => {
  const { realm } = rig({
    "/auth/login": () => errRes(403, "passkey_second_factor_only", { tenant_id: "t2" }),
    "/auth/token": () => errRes(403, "passkey_second_factor_only", { tenant_id: "t2" }),
  });
  // W2b round 2 (R7, ADR-126 D1.7): refused after the assertion; no session.
  await assert.rejects(() => realm.auth.passkeyLogin({ ceremonyId: "c", credential: CRED }), (e: unknown) =>
    e instanceof sdk.PasskeySecondFactorOnlyError && e.code === "passkey_second_factor_only" && e.details?.["tenant_id"] === "t2");
  await assert.rejects(() => realm.auth.token({ refreshToken: "rt", tenantId: "t2" }), (e: unknown) =>
    e instanceof sdk.PasskeySecondFactorOnlyError && e.code === "passkey_second_factor_only" && e.details?.["tenant_id"] === "t2");
});

// W2b round 1 row C: password sign-in off -> login/begin, login and a first-factor mint, typed, NO tenant id.
test("SPEC16_12_sign_in_disabled: typed on login/begin, login and mint; no tenant id", async () => {
  const { realm } = rig({
    "/auth/passkeys/login/begin": () => errRes(403, "passkey_sign_in_disabled"),
    "/auth/login": () => errRes(403, "passkey_sign_in_disabled"),
    "/auth/token": () => errRes(403, "passkey_sign_in_disabled"),
  });
  const typed = (e: unknown) =>
    e instanceof sdk.PasskeySignInDisabledError && e.code === "passkey_sign_in_disabled" && e.details?.["tenant_id"] === undefined;
  await assert.rejects(() => realm.auth.passkeyLoginOptions({}), typed);
  await assert.rejects(() => realm.auth.passkeyLogin({ ceremonyId: "c", credential: CRED }), typed);
  await assert.rejects(() => realm.auth.token({ refreshToken: "rt", tenantId: "t1" }), typed);
});

// W2b round 2 row S5 (ADR-126 D1.7, SPEC §3.1): passkey_wrong_org is typed; the error names NO org.
test("SPEC16_12_wrong_org: typed PasskeyWrongOrgError whose details carry no tenant id", async () => {
  const { realm } = rig({ "/auth/login": () => errRes(403, "passkey_wrong_org") });
  await assert.rejects(() => realm.auth.passkeyLogin({ ceremonyId: "c", credential: CRED, tenantId: "t9" }), (e: unknown) =>
    e instanceof sdk.PasskeyWrongOrgError && e.code === "passkey_wrong_org" && !e.details?.["tenant_id"] && !(e instanceof sdk.PasskeySecondFactorOnlyError));
});

// S6 (ADR-126 D10): the delink codes are REGISTERED, not typed and not parked in details.server_code.
test("SPEC16_delink_error_codes: reason_required / invalid_reason / delink_method_required are registered", async () => {
  for (const code of ["reason_required", "invalid_reason", "delink_method_required"]) {
    const { realm } = rig({ "POST /tenants/t1/users/u1/contacts/c1/delink": () => errRes(400, code) });
    await assert.rejects(() => realm.tenants.users.delinkContact("t1", "u1", "c1", { reason: "not_this_person", method: "microsoft" }), (e: unknown) => {
      assert.ok(e instanceof RealmError);
      assert.equal(e.code, code);
      assert.equal(e.details?.["server_code"], undefined, `${code} must be registered, not parked in details.server_code`);
      return true;
    });
  }
});

test("SPEC16_wire_error_codes: registered; passkey_already_registered is typed", async () => {
  const codes: Array<[number, string]> = [
    [403, "passkeys_disabled"], [409, "passkey_rp_id_unset"], [400, "passkey_rp_id_not_proven"], [409, "passkey_rp_id_orphans"],
    [400, "passkey_ceremony_invalid"], [400, "passkey_verification_failed"], [409, "passkey_needs_fresh_sign_in"],
    [409, "passkey_already_registered"], [403, "passkey_not_for_service_accounts"], [422, "passkey_attestation_required"],
    [422, "passkey_authenticator_not_allowed"], [503, "passkey_metadata_unavailable"], [400, "passkey_related_origin_not_proven"],
    [404, "passkey_not_found"], [403, "passkey_second_factor_only"], [403, "passkey_sign_in_disabled"], [403, "passkey_wrong_org"], [409, "last_mfa_factor"],
    [409, "passkey_origins_unset"], [409, "passkey_not_offered"], [400, "tenant_mismatch"],
  ];
  for (const [status, code] of codes) {
    const { realm } = rig({ "DELETE /auth/passkeys/p1": () => errRes(status, code) });
    await assert.rejects(() => realm.withUserToken("u").me.passkeys.remove("p1"), (e: unknown) => {
      assert.ok(e instanceof RealmError);
      assert.equal(e.code, code);
      assert.equal(e.details?.["server_code"], undefined, `${code} must be registered, not parked in details.server_code`);
      if (code === "passkey_already_registered") assert.ok(e instanceof sdk.PasskeyAlreadyRegisteredError);
      return true;
    });
  }
});

// --- middleware (SPEC §16.4) ---

class MockRes {
  statusCode = 200; headers: Record<string, unknown> = {}; chunks: string[] = []; headersSent = false;
  setHeader(n: string, v: unknown) { this.headers[n.toLowerCase()] = v; }
  getHeader(n: string) { return this.headers[n.toLowerCase()]; }
  end(c?: string) { if (c) this.chunks.push(c); this.headersSent = true; }
  writeHead(s: number) { this.statusCode = s; }
  get body() { return this.chunks.join(""); }
}
async function mw(realm: ReturnType<typeof rig>["realm"], path: string, body: unknown, opts: Record<string, unknown> = {}) {
  const res = new MockRes();
  let fell = false;
  await realm.middleware({ tokenDelivery: "body", ...opts } as never)({
    url: path, method: "POST", headers: {}, socket: { remoteAddress: "203.0.113.5" }, body,
  } as never, res as never, (() => { fell = true; }) as never);
  return { res, fell };
}

test("SPEC16_4_opt_in_routes: off without a configured path; on forwards the IP; verify forwards the credential", async () => {
  const { realm, calls } = rig({
    "/auth/passkeys/login/begin": () => ceremony(),
    "/auth/mfa/passkey/begin": () => ceremony({ ceremony_id: "c2" }),
    "/auth/mfa/verify": () => loginBody(),
    "/auth/login": () => loginBody(),
  });
  const off = await mw(realm, "/passkey/login/options", {});
  // Route OFF with no configured path: not served as a passkey route (the issuer is never asked) and the
  // answer is exactly what the same middleware gives an arbitrary unconfigured path. (Not `fell`: the ts
  // middleware answers 401 to any non-exempt unauthenticated request rather than calling next().)
  const control = await mw(realm, "/not-a-route", {});
  const offMfa = await mw(realm, "/mfa/passkey/options", { challengeToken: "chal" });
  const begins = () => calls.filter((c) => c.path === "/auth/passkeys/login/begin" || c.path === "/auth/mfa/passkey/begin").length;
  assert.equal(begins(), 0, "route must be OFF with no configured path");
  for (const r of [off, offMfa]) {
    assert.equal(r.res.statusCode, control.res.statusCode, "route must be OFF with no configured path");
    assert.equal(r.res.body, control.res.body);
    assert.equal(r.fell, control.fell);
  }

  const on = { passkeyLoginOptionsPath: "/passkey/login/options", mfaPasskeyOptionsPath: "/mfa/passkey/options" };
  const a = await mw(realm, "/passkey/login/options", { tenantId: "t1" }, on);
  assert.equal(a.res.statusCode, 200);
  assert.match(a.res.body, /c1/);
  assert.equal(calls.find((c) => c.path === "/auth/passkeys/login/begin")!.headers["x-on-behalf-of-ip"], "203.0.113.5");
  const b = await mw(realm, "/mfa/passkey/options", { challengeToken: "chal" }, on);
  assert.equal(b.res.statusCode, 200);
  const mb = calls.find((c) => c.path === "/auth/mfa/passkey/begin")!;
  assert.equal(mb.body.mfa_challenge_token, "chal");
  assert.equal(mb.headers["x-on-behalf-of-ip"], "203.0.113.5");

  await mw(realm, "/mfa/verify", { challengeToken: "chal", ceremonyId: "c2", credential: CRED, code: "" }, on);
  const v = calls.filter((c) => c.path === "/auth/mfa/verify").pop()!;
  assert.equal(v.body.ceremony_id, "c2");
  assert.equal(v.body.method, "passkey");
  assert.equal("code" in v.body, false);
});

test("SPEC16_4_login_route_passkey: method passkey dispatches to passkeyLogin", async () => {
  const { realm, calls } = rig({ "/auth/login": () => loginBody({ tenants: [{ tenant_id: "t1", role: "member" }] }), "/auth/token": () => ({ access_token: "atok", refresh_token: "rt2", expires_in: 900, subject_type: "user" }) });
  for (const key of ["ceremonyId", "ceremony_id"]) {
    const r = await mw(realm, "/login", { method: "passkey", [key]: "c1", credential: CRED });
    assert.equal(r.res.statusCode, 200, r.res.body);
    const l = calls.filter((c) => c.path === "/auth/login").pop()!;
    assert.equal(l.body.grant_type, "passkey");
    assert.equal(l.body.ceremony_id, "c1");
  }
});
