/**
 * RED tests for SPEC §16.7-16.14 (passkeys, `@realm-id/web` 0.15.0), written before the implementation (W2, 2026-11-28).
 *
 * RED KIND: runtime. `./webauthn.js` does not exist, so it is imported dynamically INSIDE each test (a static
 * import would fail the whole file under tsx), and everything on `realm` is reached through `any` so each test
 * fails on its own missing member, not on a compile error.
 *
 * NAME CHOICES (SPEC silent or ambiguous; the ts sdk's passkeys.test.ts decides where it speaks):
 *  - the canonical (identity-adapter) wire is camelCase: `{ceremonyId, publicKey, expiresAt}` answers and
 *    `{ceremonyId, credential, name}` / `{method:"passkey", ceremonyId, credential}` requests (SPEC §16.7 "canonical camelCase").
 *  - the passkey list answer is `{passkeys: Passkey[]}` (SPEC §16.8: the BFF wraps its filtered list as `{passkeys}`).
 *  - the step-up options call sends the challenge token as `mfa_challenge_token` OR `challengeToken` (either accepted).
 *  - `realm.passkeys.reenrolSuggested()` is tested through its `list()` fallback only (the flag's source is unstated).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import * as sdk from "./index.js";

const g = globalThis as Record<string, any>;

interface Call { url: string; method: string; body: any; headers: Record<string, string> }

const b64u = (bytes: number[]) => Buffer.from(bytes).toString("base64url");
const rawOf = (bytes: number[]) => new Uint8Array(bytes).buffer;

interface Browser {
  getCalls: any[];
  createCalls: any[];
  restore(): void;
}

/** Install a fake WebAuthn browser. `over.get/create` script the ceremony; `over.noWebauthn` removes it. */
function installBrowser(over: {
  get?: (o: any) => Promise<any>;
  create?: (o: any) => Promise<any>;
  noWebauthn?: boolean;
  insecure?: boolean;
  capabilities?: Record<string, boolean>;
  conditional?: boolean;
  parse?: boolean;
} = {}): Browser {
  const prev = { window: g.window, document: g.document, navigator: g.navigator, PublicKeyCredential: g.PublicKeyCredential };
  const getCalls: any[] = [];
  const createCalls: any[] = [];
  const PKC: any = function PublicKeyCredential() {};
  PKC.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
  PKC.isConditionalMediationAvailable = async () => over.conditional ?? true;
  if (over.capabilities) PKC.getClientCapabilities = async () => over.capabilities;
  const win: any = {
    isSecureContext: !over.insecure,
    location: { search: "", href: "https://app.test/", origin: "https://app.test", pathname: "/", hash: "" },
    history: { replaceState() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  };
  if (!over.noWebauthn) win.PublicKeyCredential = PKC;
  g.window = win;
  g.document = { title: "app" };
  if (over.noWebauthn) delete g.PublicKeyCredential; else g.PublicKeyCredential = PKC;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      credentials: {
        get: async (o: any) => { getCalls.push(o); return over.get ? over.get(o) : fakeCred("get"); },
        create: async (o: any) => { createCalls.push(o); return over.create ? over.create(o) : fakeCred("create"); },
      },
    },
  });
  return {
    getCalls, createCalls,
    restore() {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete g[k];
        else if (k === "navigator") Object.defineProperty(globalThis, "navigator", { configurable: true, value: v });
        else g[k] = v;
      }
      if (prev.navigator === undefined) Object.defineProperty(globalThis, "navigator", { configurable: true, value: undefined });
    },
  };
}

function fakeCred(kind: "get" | "create", json?: any) {
  const j = json ?? {
    id: "AQID", rawId: "AQID", type: "public-key", authenticatorAttachment: "platform", clientExtensionResults: {},
    response: kind === "get"
      ? { clientDataJSON: "e30", authenticatorData: "AA", signature: "AA", userHandle: null }
      : { clientDataJSON: "e30", attestationObject: "AA", transports: ["internal"] },
  };
  return { id: "AQID", rawId: rawOf([1, 2, 3]), type: "public-key", toJSON: () => j, _json: j };
}

const CRED_JSON = fakeCred("get")._json;
const CREATE_JSON = fakeCred("create")._json;
const PK = { id: "p1", name: "Mac", authenticatorName: "iCloud", createdAt: 1700000000, backupEligible: true, backupState: false, transports: ["internal"], state: "active", rpId: "example.com", signIn: true };
const OPTIONS = { ceremonyId: "c1", publicKey: { challenge: b64u([9, 9, 9]), rpId: "example.com", allowCredentials: [{ type: "public-key", id: b64u([1, 2, 3]) }] }, expiresAt: "2099-01-01T00:00:00Z" };
const LOGIN_OK = { accessToken: "at-1", expiresIn: 3600, user: { id: "u1" }, tenants: [{ id: "t1", role: "owner" }], defaultTenantId: "t1" };

function mkFetch(handler: (c: Call) => { status?: number; body?: unknown } | undefined) {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    const call: Call = { url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body as string) : undefined, headers };
    calls.push(call);
    const r = handler(call) ?? { status: 404 };
    return new Response(r.body !== undefined ? JSON.stringify(r.body) : null, { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { fetch: fn, calls };
}
const pathOf = (c: Call) => new URL(c.url).pathname;

function realmWith(handler: Parameters<typeof mkFetch>[0], extra: Record<string, unknown> = {}) {
  const { fetch, calls } = mkFetch(handler);
  const realm = sdk.createRealm({ baseUrl: "https://bff.test", fetch, ...extra } as any) as any;
  return { realm, calls };
}

/** The standard BFF answers for the canonical (identity) adapter wire. */
function std(c: Call): { status?: number; body?: unknown } | undefined {
  const p = pathOf(c);
  if (p === "/me") return { status: 401 };
  if (p === "/passkey/login/options" || p === "/mfa/passkey/options" || p === "/passkeys/register/options") return { body: OPTIONS };
  if (p === "/passkeys/register/finish") return { body: { ...PK, recoveryCodes: ["rc-1"], recoveryCodesEmailed: true } };
  if (p === "/passkeys" && c.method === "GET") return { body: { passkeys: [PK] } };
  if (p.startsWith("/passkeys/") && c.method === "PATCH") return { body: { ...PK, name: c.body?.name } };
  if (p.startsWith("/passkeys/") && c.method === "DELETE") return { body: { status: "ok" } };
  if (p === "/login") return { body: LOGIN_OK };
  return undefined;
}

async function web(): Promise<any> {
  return import("./webauthn.js");
}

// ---------------------------------------------------------------- core/src/webauthn.ts

test("passkeySupport: webauthn needs a secure context AND PublicKeyCredential; platform + conditional are read", async () => {
  const b = installBrowser();
  try {
    const s = await (await web()).passkeySupport();
    assert.equal(s.webauthn, true);
    assert.equal(s.platform, true);
    assert.equal(s.conditional, true);
    assert.equal(s.relatedOrigins, undefined, "a browser that does not say is undefined, never false");
  } finally { b.restore(); }
  const ins = installBrowser({ insecure: true });
  try { assert.equal((await (await web()).passkeySupport()).webauthn, false); } finally { ins.restore(); }
  const none = installBrowser({ noWebauthn: true });
  try { assert.equal((await (await web()).passkeySupport()).webauthn, false); } finally { none.restore(); }
});

test("passkeySupport: relatedOrigins is read from getClientCapabilities, true and false both pass through", async () => {
  for (const v of [true, false]) {
    const b = installBrowser({ capabilities: { relatedOrigins: v } });
    try { assert.equal((await (await web()).passkeySupport()).relatedOrigins, v); } finally { b.restore(); }
  }
});

test("toCreationOptions / toRequestOptions: without parse*FromJSON the base64url fields are decoded by hand", async () => {
  const b = installBrowser();
  try {
    const m = await web();
    const c = m.toCreationOptions({ challenge: b64u([1, 2, 3]), rp: { name: "x" }, user: { id: b64u([7, 8]), name: "n", displayName: "n" }, pubKeyCredParams: [], excludeCredentials: [{ type: "public-key", id: b64u([4, 5]) }] });
    assert.deepEqual([...new Uint8Array(c.challenge)], [1, 2, 3]);
    assert.deepEqual([...new Uint8Array(c.user.id)], [7, 8]);
    assert.deepEqual([...new Uint8Array(c.excludeCredentials[0].id)], [4, 5]);
    const r = m.toRequestOptions({ challenge: b64u([1, 2, 3]), allowCredentials: [{ type: "public-key", id: b64u([6]) }] });
    assert.deepEqual([...new Uint8Array(r.challenge)], [1, 2, 3]);
    assert.deepEqual([...new Uint8Array(r.allowCredentials[0].id)], [6]);
  } finally { b.restore(); }
});

test("toRequestOptions prefers PublicKeyCredential.parseRequestOptionsFromJSON when the browser has it", async () => {
  const b = installBrowser();
  const seen: unknown[] = [];
  g.PublicKeyCredential.parseRequestOptionsFromJSON = (j: unknown) => { seen.push(j); return { parsed: true }; };
  g.window.PublicKeyCredential = g.PublicKeyCredential;
  try {
    const out = (await web()).toRequestOptions({ challenge: "abc" });
    assert.deepEqual(out, { parsed: true });
    assert.equal(seen.length, 1);
  } finally { b.restore(); }
});

test("credentialToJSON: uses cred.toJSON(); when it throws or is absent a manual encoder produces the same fields", async () => {
  const b = installBrowser();
  try {
    const m = await web();
    assert.deepEqual(m.credentialToJSON(fakeCred("get")), CRED_JSON);
    const manual = {
      id: "AQID", type: "public-key", rawId: rawOf([1, 2, 3]), authenticatorAttachment: "platform",
      getClientExtensionResults: () => ({}),
      response: { clientDataJSON: rawOf([123, 125]), authenticatorData: rawOf([0]), signature: rawOf([0]), userHandle: null },
      toJSON() { throw new Error("not implemented"); },
    };
    const out = m.credentialToJSON(manual);
    assert.equal(out.id, "AQID");
    assert.equal(out.rawId, "AQID");
    assert.equal(out.type, "public-key");
    assert.equal(out.response.clientDataJSON, "e30");
    assert.equal(out.response.userHandle, null);
  } finally { b.restore(); }
});

// ---------------------------------------------------------------- realm.passkeys.signIn / errors

test("SPEC16_3 realm.passkeys.signIn: options, get, then the login tail with method passkey, ceremonyId, credential byte for byte", async () => {
  const b = installBrowser();
  const { realm, calls } = realmWith(std);
  try {
    const out = await realm.passkeys.signIn({ tenantId: "t1" });
    assert.equal(out.user.id, "u1");
    const opt = calls.find((c) => pathOf(c) === "/passkey/login/options")!;
    assert.equal(opt.method, "POST");
    assert.equal(opt.body.tenantId ?? opt.body.tenant_id, "t1");
    assert.equal(b.getCalls.length, 1);
    const login = calls.find((c) => pathOf(c) === "/login")!;
    assert.equal(login.body.method, "passkey");
    assert.equal(login.body.ceremonyId, "c1");
    assert.deepEqual(login.body.credential, CRED_JSON);
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7 realm.passkeys.signIn: mediation conditional reaches navigator.credentials.get", async () => {
  const b = installBrowser();
  const { realm } = realmWith(std);
  try {
    await realm.passkeys.signIn({ mediation: "conditional" });
    assert.equal(b.getCalls[0].mediation, "conditional");
    assert.ok(b.getCalls[0].publicKey, "the options ride under publicKey");
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7_errors: each DOMException maps to its RealmError code", async () => {
  const cases: Array<[string, string]> = [
    ["NotAllowedError", "passkey_cancelled"],
    ["AbortError", "passkey_aborted"],
    ["SecurityError", "passkey_origin_mismatch"],
    ["NotSupportedError", "passkey_unsupported"],
    ["ConstraintError", "passkey_unsupported"],
    ["UnknownError", "passkey_failed"],
  ];
  for (const [name, code] of cases) {
    const b = installBrowser({ get: async () => { throw new DOMException("x", name); } });
    const { realm } = realmWith(std);
    try {
      await assert.rejects(() => realm.passkeys.signIn(), (e: any) => e instanceof sdk.RealmError && e.code === code, `${name} -> ${code}`);
    } finally { realm.close(); b.restore(); }
  }
});

// W2b rows C and D (ADR-126 D1.6, D1.7): server refusals of the LOGIN call surface under their own code.
test("SPEC16_7_errors: the login call's passkey_sign_in_disabled and passkey_second_factor_only keep their codes", async () => {
  for (const [code, extra] of [["passkey_sign_in_disabled", {}], ["passkey_second_factor_only", { tenant_id: "t2" }]] as const) {
    const b = installBrowser();
    const { realm } = realmWith((c) => pathOf(c) === "/login"
      ? { status: 403, body: { error: { code, message: "m", ...extra } } }
      : std(c));
    try {
      await assert.rejects(() => realm.passkeys.signIn(), (e: any) => e instanceof sdk.RealmError && e.code === code, code);
    } finally { realm.close(); b.restore(); }
  }
});

// W2b row W3 (ADR-126 D1.7, SPEC §3.1/§16.12): passkey_wrong_org keeps its code and names NO org.
test("SPEC16_12_wrong_org: a passkey sign-in refused passkey_wrong_org maps to its code with no org on the error", async () => {
  const b = installBrowser();
  const { realm } = realmWith((c) => pathOf(c) === "/login"
    ? { status: 403, body: { error: { code: "passkey_wrong_org", message: "This passkey can't be used here." } } }
    : std(c));
  try {
    await assert.rejects(() => realm.passkeys.signIn({ tenantId: "t9" }), (e: any) =>
      e instanceof sdk.RealmError && e.code === "passkey_wrong_org" && e.status === 403
      && e.details?.tenant_id === undefined && e.details?.tenantId === undefined
      && !/t9/.test(JSON.stringify(e.details ?? {})));
  } finally { realm.close(); b.restore(); }
});

// W2b row W4 (ADR-126 D3 label, SPEC §16.7): the issuer's `<identifier> · <org name>` label (U+00B7) in
// user.name / user.displayName reaches navigator.credentials.create untouched (no trim, re-case or ASCII-fold).
test("SPEC16_7 register: creation options' user.name and displayName reach navigator.credentials.create untouched", async () => {
  const label = "alice@example.com · Acme Corp";
  const b = installBrowser();
  const { realm, calls } = realmWith((c) => {
    if (pathOf(c) === "/passkeys/register/options") {
      return { body: { ...OPTIONS, publicKey: { challenge: b64u([9, 9, 9]), rp: { id: "example.com", name: "Example" }, user: { id: b64u([7, 7]), name: label, displayName: label }, pubKeyCredParams: [{ type: "public-key", alg: -7 }] } } };
    }
    return std(c);
  });
  try {
    await realm.login({ method: "google", providerToken: "g" });
    await realm.passkeys.register({ name: "Work Mac" });
    assert.equal(calls.some((c) => pathOf(c) === "/passkeys/register/options"), true);
    const u = b.createCalls[0].publicKey.user;
    assert.equal(u.name, label);
    assert.equal(u.displayName, label);
    assert.ok(u.name.includes("·"));
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7_errors: InvalidStateError on create is passkey_already_registered; on get it is passkey_failed", async () => {
  const b = installBrowser({ create: async () => { throw new DOMException("x", "InvalidStateError"); }, get: async () => { throw new DOMException("x", "InvalidStateError"); } });
  const { realm } = realmWith(std);
  try {
    await assert.rejects(() => realm.passkeys.register(), (e: any) => e instanceof sdk.RealmError && e.code === "passkey_already_registered");
    await assert.rejects(() => realm.passkeys.signIn(), (e: any) => e instanceof sdk.RealmError && e.code === "passkey_failed");
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7 a cancelled ceremony makes no login call (the credential never existed)", async () => {
  const b = installBrowser({ get: async () => { throw new DOMException("x", "NotAllowedError"); } });
  const { realm, calls } = realmWith(std);
  try {
    await assert.rejects(() => realm.passkeys.signIn(), (e: any) => e.code === "passkey_cancelled");
    assert.equal(calls.filter((c) => pathOf(c) === "/login").length, 0);
  } finally { realm.close(); b.restore(); }
});

// ---------------------------------------------------------------- management

test("SPEC16_7 realm.passkeys.register: options, create, finish with ceremonyId + credential + name; carries the bearer; recoveryCodes returned", async () => {
  const b = installBrowser();
  const { realm, calls } = realmWith(std);
  try {
    await realm.login({ method: "google", providerToken: "g" });
    const p = await realm.passkeys.register({ name: "Work Mac" });
    assert.equal(p.id, "p1");
    assert.deepEqual(p.recoveryCodes, ["rc-1"]);
    // W2b rows F and C: the answer exposes recoveryCodesEmailed and signIn; the opt-in is sent only when set.
    assert.equal(p.recoveryCodesEmailed, true);
    assert.equal(p.signIn, true);
    assert.equal("emailRecoveryCodes" in calls.find((c) => pathOf(c) === "/passkeys/register/finish")!.body, false, "never defaulted on");
    await realm.passkeys.register({ name: "Second", emailRecoveryCodes: true });
    const fins = calls.filter((c) => pathOf(c) === "/passkeys/register/finish");
    assert.equal(fins[fins.length - 1]!.body.emailRecoveryCodes, true);
    assert.equal(b.createCalls.length, 2);
    assert.ok(b.createCalls[0].publicKey);
    const fin = calls.find((c) => pathOf(c) === "/passkeys/register/finish")!;
    assert.equal(fin.body.ceremonyId, "c1");
    assert.equal(fin.body.name, "Work Mac");
    assert.deepEqual(fin.body.credential, CREATE_JSON);
    assert.equal(fin.headers["authorization"], "Bearer at-1");
    assert.equal(calls.find((c) => pathOf(c) === "/passkeys/register/options")!.headers["authorization"], "Bearer at-1");
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7 realm.passkeys list / rename / remove hit passkeyList and passkeyItem", async () => {
  const b = installBrowser();
  const { realm, calls } = realmWith(std);
  try {
    await realm.login({ method: "google", providerToken: "g" });
    const l = await realm.passkeys.list();
    assert.deepEqual(l.map((x: any) => x.id), ["p1"]);
    assert.equal((await realm.passkeys.rename("p/1", "New")).name, "New");
    await realm.passkeys.remove("p/1");
    const ren = calls.find((c) => c.method === "PATCH")!;
    assert.equal(pathOf(ren), "/passkeys/p%2F1");
    assert.deepEqual(ren.body, { name: "New" });
    const del = calls.find((c) => c.method === "DELETE")!;
    assert.equal(pathOf(del), "/passkeys/p%2F1");
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_14_unsupported: register, signIn and mfa.verifyPasskey refuse locally with passkey_unsupported and make NO network call", async () => {
  const b = installBrowser({ noWebauthn: true });
  const { realm, calls } = realmWith(std);
  try {
    await realm.ready();
    const before = calls.length;
    for (const run of [() => realm.passkeys.register(), () => realm.passkeys.signIn(), () => realm.mfa.verifyPasskey()]) {
      await assert.rejects(run, (e: any) => e instanceof sdk.RealmError && e.code === "passkey_unsupported");
    }
    assert.equal(calls.length, before, "no ceremony may be minted for a browser that cannot run it");
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_14_unsupported: list, rename and remove still work without WebAuthn", async () => {
  const b = installBrowser({ noWebauthn: true });
  const { realm } = realmWith(std);
  try {
    await realm.login({ method: "google", providerToken: "g" });
    assert.equal((await realm.passkeys.list()).length, 1);
    assert.equal((await realm.passkeys.rename("p1", "X")).name, "X");
    await realm.passkeys.remove("p1");
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_13_reenrol: reenrolSuggested falls back to list() — an orphaned entry and no active one", async () => {
  const cases: Array<[any[], boolean]> = [
    [[{ ...PK, state: "orphaned" }], true],
    [[{ ...PK, state: "orphaned" }, { ...PK, id: "p2", state: "active" }], false],
    [[], false],
  ];
  for (const [list, want] of cases) {
    const b = installBrowser();
    const { realm } = realmWith((c) => (pathOf(c) === "/passkeys" ? { body: { passkeys: list } } : std(c)));
    try {
      await realm.login({ method: "google", providerToken: "g" });
      assert.equal(await realm.passkeys.reenrolSuggested(), want);
    } finally { realm.close(); b.restore(); }
  }
});

// ---------------------------------------------------------------- autofill + single ceremony

test("SPEC16_7_single_ceremony: a modal signIn aborts a pending conditional get first, and autofill stays silent about it", async () => {
  const signals: Array<AbortSignal | undefined> = [];
  const b = installBrowser({
    get: (o) => {
      signals.push(o.signal);
      if (o.mediation === "conditional") {
        return new Promise((_res, rej) => o.signal?.addEventListener("abort", () => rej(new DOMException("x", "AbortError"))));
      }
      return Promise.resolve(fakeCred("get"));
    },
  });
  const { realm } = realmWith(std);
  const errors: any[] = [];
  const signedIn: any[] = [];
  try {
    const h = realm.passkeys.autofill({ onSignedIn: (r: any) => signedIn.push(r), onError: (e: any) => errors.push(e) });
    for (let i = 0; i < 20 && signals.length < 1; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(signals.length, 1, "autofill must start a conditional get");
    assert.equal(b.getCalls[0].mediation, "conditional");
    await realm.passkeys.signIn(); // modal
    assert.equal(signals[0]?.aborted, true, "the conditional ceremony was not aborted");
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(errors, [], "passkey_aborted must never reach onError");
    assert.equal(signedIn.length, 0);
    h.stop();
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7 autofill: success calls onSignedIn; passkey_cancelled is never passed to onError; stop() aborts the pending get", async () => {
  const b = installBrowser({ get: async () => fakeCred("get") });
  const { realm } = realmWith(std);
  const signedIn: any[] = [];
  try {
    const h = realm.passkeys.autofill({ onSignedIn: (r: any) => signedIn.push(r) });
    for (let i = 0; i < 40 && signedIn.length < 1; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(signedIn.length, 1);
    h.stop();
  } finally { realm.close(); b.restore(); }

  const errs: any[] = [];
  const c = installBrowser({ get: async () => { throw new DOMException("x", "NotAllowedError"); } });
  const { realm: r2 } = realmWith(std);
  try {
    const h = r2.passkeys.autofill({ onSignedIn() {}, onError: (e: any) => errs.push(e) });
    await new Promise((r) => setTimeout(r, 60));
    h.stop();
    assert.deepEqual(errs, []);
  } finally { r2.close(); c.restore(); }

  let signal: AbortSignal | undefined;
  const d = installBrowser({ get: (o) => { signal = o.signal; return new Promise(() => {}); } });
  const { realm: r3 } = realmWith(std);
  try {
    const h = r3.passkeys.autofill({ onSignedIn() {} });
    for (let i = 0; i < 20 && !signal; i++) await new Promise((r) => setTimeout(r, 5));
    h.stop();
    assert.equal(signal?.aborted, true);
  } finally { r3.close(); d.restore(); }
});

// ---------------------------------------------------------------- MFA verify + enrol

const MFA_412 = { status: 412, body: { error: { code: "mfa_required", message: "mfa" }, mfa_challenge_token: "CHAL", methods: ["totp", "passkey"] } };

test("SPEC16_3_mfa_credential: realm.mfa.verifyPasskey fetches options with the pending token, gets, posts mfaVerify {challengeToken, method, ceremonyId, credential}", async () => {
  const b = installBrowser();
  const { realm, calls } = realmWith((c) => (pathOf(c) === "/login" && c.body?.method === "google" ? MFA_412 : pathOf(c) === "/mfa/verify" ? { body: LOGIN_OK } : std(c)));
  try {
    await assert.rejects(() => realm.login({ method: "google", providerToken: "g" }), (e: any) => e.code === "mfa_required");
    const out = await realm.mfa.verifyPasskey();
    assert.equal(out.user.id, "u1");
    const opt = calls.find((c) => pathOf(c) === "/mfa/passkey/options")!;
    assert.equal(opt.body.challengeToken ?? opt.body.mfa_challenge_token, "CHAL");
    const v = calls.find((c) => pathOf(c) === "/mfa/verify")!;
    assert.equal(v.body.challengeToken, "CHAL");
    assert.equal(v.body.method, "passkey");
    assert.equal(v.body.ceremonyId, "c1");
    assert.deepEqual(v.body.credential, CRED_JSON);
    assert.equal(realm.mfa.pending(), null);
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7 verifyPasskey failure leaves mfaPending set, exactly as mfa.verify does", async () => {
  const b = installBrowser({ get: async () => { throw new DOMException("x", "NotAllowedError"); } });
  const { realm } = realmWith((c) => (pathOf(c) === "/login" && c.body?.method === "google" ? MFA_412 : std(c)));
  try {
    await assert.rejects(() => realm.login({ method: "google", providerToken: "g" }), (e: any) => e.code === "mfa_required");
    await assert.rejects(() => realm.mfa.verifyPasskey(), (e: any) => e.code === "passkey_cancelled");
    assert.equal(realm.mfa.pending()?.challengeToken, "CHAL");
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7_enrol_passkey: options with the session bearer, create, verify with the same bearer; recoveryCodes returned, session NOT written", async () => {
  const b = installBrowser();
  const { realm, calls } = realmWith((c) => {
    const p = pathOf(c);
    if (p === "/mfa/enroll/passkey/options") return { body: { ...OPTIONS, ceremonyId: "ce", challengeToken: "enrol-chal" } };
    if (p === "/mfa/verify") return { body: { ...LOGIN_OK, recoveryCodes: ["a-b", "c-d"], recoveryCodesEmailed: true } };
    return std(c);
  });
  try {
    await realm.ready();
    const before = realm.getState().status;
    const out = await realm.mfa.enrollPasskey({ sessionToken: "PENDING", tenantId: "t1", emailRecoveryCodes: true });
    assert.deepEqual(out.recoveryCodes, ["a-b", "c-d"]);
    // W2b row F: the opt-in rides the enrol-scoped verify; the answer's recoveryCodesEmailed is exposed.
    assert.equal(calls.find((c) => pathOf(c) === "/mfa/verify")!.body.emailRecoveryCodes, true);
    assert.equal(out.recoveryCodesEmailed, true);
    const o = calls.find((c) => pathOf(c) === "/mfa/enroll/passkey/options")!;
    assert.equal(o.headers["authorization"], "Bearer PENDING");
    assert.equal(o.body.tenantId ?? o.body.tenant_id, "t1");
    assert.equal(b.createCalls.length, 1);
    const v = calls.find((c) => pathOf(c) === "/mfa/verify")!;
    assert.equal(v.headers["authorization"], "Bearer PENDING");
    assert.equal(v.body.challengeToken, "enrol-chal");
    assert.equal(v.body.method, "passkey");
    assert.equal(v.body.ceremonyId, "ce");
    assert.deepEqual(v.body.credential, CREATE_JSON);
    assert.equal(realm.getState().status, before, "enrollPasskey must not write the session");
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7_enrol_passkey: no WebAuthn refuses locally with passkey_unsupported and no network call", async () => {
  const b = installBrowser({ noWebauthn: true });
  const { realm, calls } = realmWith(std);
  try {
    await realm.ready();
    const before = calls.length;
    await assert.rejects(() => realm.mfa.enrollPasskey({ sessionToken: "PENDING" }), (e: any) => e instanceof sdk.RealmError && e.code === "passkey_unsupported");
    assert.equal(calls.length, before);
  } finally { realm.close(); b.restore(); }
});

test("register: a step-up 412 on finish is NEVER replayed (the ceremony is single-use): zero replays, one create, the step-up error surfaces", async () => {
  const b = installBrowser();
  let prompted = 0;
  const { realm, calls } = realmWith(
    (c) => {
      const p = pathOf(c);
      if (p === "/passkeys/register/finish") return gate412(["totp"]);
      if (p === "/mfa/verify") return { body: { session_token: "NEW", expires_at: 9999999999, user: { id: "u1" }, tenants: [{ id: "t1", role: "owner" }] } };
      return std(c);
    },
    { stepUpPrompt: async () => { prompted += 1; return "123456"; } },
  );
  try {
    await realm.login({ method: "google", providerToken: "g" });
    await assert.rejects(() => realm.passkeys.register({ name: "Mac" }), (e: any) => e instanceof sdk.RealmError && e.status === 412 && e.code === "mfa_required");
    assert.equal(calls.filter((c) => pathOf(c) === "/passkeys/register/finish").length, 1, "finish was replayed");
    assert.equal(calls.filter((c) => pathOf(c) === "/passkeys/register/options").length, 1);
    assert.equal(b.createCalls.length, 1, "a second create was started");
    assert.equal(prompted, 0);
    assert.equal(calls.filter((c) => pathOf(c) === "/mfa/verify").length, 0);
  } finally { realm.close(); b.restore(); }
});

test("enrol_passkey: a missing or empty tenantId is refused locally (bad_request) before any request (Q-W3c-1)", async () => {
  const b = installBrowser();
  const { realm, calls } = realmWith(std);
  try {
    await realm.ready();
    const before = calls.length;
    for (const tenantId of [undefined, ""]) {
      await assert.rejects(() => realm.mfa.enrollPasskey({ sessionToken: "PENDING", tenantId }), (e: any) => e instanceof sdk.RealmError && e.code === "bad_request");
    }
    assert.equal(calls.length, before);
    assert.equal(b.createCalls.length, 0);
  } finally { realm.close(); b.restore(); }
});

test("enrol_passkey: the camelCase mfaChallengeToken (what the Go/ts middleware emits) is accepted", async () => {
  const b = installBrowser();
  const { realm, calls } = realmWith((c) => {
    const p = pathOf(c);
    if (p === "/mfa/enroll/passkey/options") return { body: { ceremony_id: "ce", public_key: OPTIONS.publicKey, mfaChallengeToken: "mw-chal" } };
    if (p === "/mfa/verify") return { body: LOGIN_OK };
    return std(c);
  });
  try {
    await realm.ready();
    await realm.mfa.enrollPasskey({ sessionToken: "PENDING", tenantId: "t1" });
    assert.equal(calls.find((c) => pathOf(c) === "/mfa/verify")!.body.challengeToken, "mw-chal");
  } finally { realm.close(); b.restore(); }
});

test("enrol_passkey: an options answer with NO challenge token refuses BEFORE navigator.credentials.create", async () => {
  const b = installBrowser();
  const { realm, calls } = realmWith((c) => {
    if (pathOf(c) === "/mfa/enroll/passkey/options") return { body: { ...OPTIONS, ceremonyId: "ce" } };
    return std(c);
  });
  try {
    await realm.ready();
    await assert.rejects(() => realm.mfa.enrollPasskey({ sessionToken: "PENDING", tenantId: "t1" }), (e: any) => e instanceof sdk.RealmError && e.code === "server_error");
    assert.equal(b.createCalls.length, 0, "a passkey was created on the device for a ceremony that cannot be verified");
    assert.equal(calls.filter((c) => pathOf(c) === "/mfa/verify").length, 0);
  } finally { realm.close(); b.restore(); }
});

// ---------------------------------------------------------------- step-up answer

function gate412(methods: string[]) {
  return { status: 412, body: { error: { code: "mfa_required", message: "step up" }, mfa_challenge_token: "CHAL", methods, reason: "stale_mfa", max_age_seconds: 300 } };
}

test("SPEC16_7 step-up: challenge.passkey is attached ONLY when methods has passkey AND the browser has WebAuthn", async () => {
  const cases: Array<[string[], boolean, boolean]> = [
    [["totp", "passkey"], false, true],
    [["totp"], false, false],
    [["totp", "passkey"], true, false],
  ];
  for (const [methods, noWebauthn, want] of cases) {
    const b = installBrowser({ noWebauthn });
    let seen: any;
    let gated = 0;
    const { realm } = realmWith(
      (c) => {
        if (pathOf(c) === "/op") { gated += 1; return gated === 1 ? gate412(methods) : { body: { ok: true } }; }
        return std(c);
      },
      { stepUpPrompt: async (ch: any) => { seen = ch; return null; } },
    );
    try {
      await realm.login({ method: "google", providerToken: "g" });
      await realm.fetch("https://bff.test/op", { method: "POST" });
      assert.ok(seen, "prompt never ran");
      assert.equal(typeof seen.passkey === "function", want, `methods=${methods} noWebauthn=${noWebauthn}`);
    } finally { realm.close(); b.restore(); }
  }
});

test("SPEC16_7 step-up: challenge.passkey fetches options lazily, runs get, returns a passkey answer; verify sends method/ceremony_id/credential", async () => {
  const b = installBrowser();
  let gated = 0;
  const { realm, calls } = realmWith(
    (c) => {
      const p = pathOf(c);
      if (p === "/op") { gated += 1; return gated === 1 ? gate412(["totp", "passkey"]) : { body: { ok: true } }; }
      if (p === "/mfa/verify") return { body: { session_token: "NEW", expires_at: 9999999999, user: { id: "u1" }, tenants: [{ id: "t1", role: "owner" }] } };
      return std(c);
    },
    { stepUpPrompt: async (ch: any) => {
      assert.equal(calls.filter((x) => pathOf(x) === "/mfa/passkey/options").length, 0, "options must be lazy: a person who picks a code never starts a ceremony");
      return ch.passkey();
    } },
  );
  try {
    await realm.login({ method: "google", providerToken: "g" });
    await realm.fetch("https://bff.test/op", { method: "POST" });
    const v = calls.find((c) => pathOf(c) === "/mfa/verify")!;
    assert.deepEqual(v.body, { mfa_challenge_token: "CHAL", method: "passkey", ceremony_id: "c1", credential: CRED_JSON });
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7_stepup_bytes: a string answer and a {method, code} answer send byte-identical-shape bodies to today", async () => {
  const mk = async (answer: unknown) => {
    let gated = 0;
    const { realm, calls } = realmWith(
      (c) => {
        const p = pathOf(c);
        if (p === "/op") { gated += 1; return gated === 1 ? gate412(["totp"]) : { body: { ok: true } }; }
        if (p === "/mfa/verify") return { body: { session_token: "NEW", expires_at: 9999999999, user: { id: "u1" }, tenants: [{ id: "t1", role: "owner" }] } };
        return std(c);
      },
      { stepUpPrompt: async () => answer },
    );
    try {
      await realm.login({ method: "google", providerToken: "g" });
      await realm.fetch("https://bff.test/op", { method: "POST" });
      return calls.find((c) => pathOf(c) === "/mfa/verify")!;
    } finally { realm.close(); }
  };
  const str = await mk("123456");
  assert.equal(JSON.stringify(str.body), JSON.stringify({ mfa_challenge_token: "CHAL", code: "123456" }));
  const obj = await mk({ method: "totp", code: "123456" });
  assert.deepEqual(obj.body, { mfa_challenge_token: "CHAL", method: "totp", code: "123456" });
  const pk = await mk({ method: "passkey", ceremonyId: "c1", credential: { id: "x" } });
  assert.deepEqual(pk.body, { mfa_challenge_token: "CHAL", method: "passkey", ceremony_id: "c1", credential: { id: "x" } });
});

test("SPEC16_7 realm.device.completeStepUp accepts a passkey answer and sends it to mfa verify", async () => {
  const { realm, calls } = realmWith((c) => {
    if (pathOf(c) === "/mfa/verify") return { body: { session_token: "NEW", expires_at: 9999999999, user: { id: "u1" }, tenants: [{ id: "t1", role: "owner" }] } };
    return std(c);
  });
  try {
    const challenge = { kind: "verify", challengeToken: "CHAL", methods: ["totp", "passkey"], reason: "stale_mfa", maxAgeSeconds: 300 };
    await realm.device.completeStepUp(challenge, { method: "passkey", ceremonyId: "c1", credential: { id: "x" } });
    const v = calls.find((c) => pathOf(c).endsWith("/mfa/verify"))!;
    assert.equal(v.body.method, "passkey");
    assert.equal(v.body.ceremony_id, "c1");
    assert.deepEqual(v.body.credential, { id: "x" });
    assert.equal("code" in v.body, false);
  } finally { realm.close(); }
});

// ---------------------------------------------------------------- related origins + errors

test("SPEC16_10 related origin: a SecurityError during signIn maps to passkey_origin_mismatch (the copy names the RP ID)", async () => {
  const b = installBrowser({ capabilities: { relatedOrigins: true }, get: async () => { throw new DOMException("rp id mismatch", "SecurityError"); } });
  const { realm } = realmWith(std);
  try {
    await assert.rejects(() => realm.passkeys.signIn(), (e: any) => e.code === "passkey_origin_mismatch");
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_wire_error_codes: the passkey codes are known to the web errors module", async () => {
  for (const code of ["passkey_cancelled", "passkey_aborted", "passkey_origin_mismatch", "passkey_unsupported", "passkey_failed", "passkey_already_registered", "passkey_second_factor_only", "passkey_sign_in_disabled", "passkey_wrong_org"]) {
    const e = new sdk.RealmError(code as any, "m");
    assert.equal(e.code, code);
  }
  const known = (sdk as any).PASSKEY_CODES as string[] | undefined;
  assert.ok(Array.isArray(known), "web core must export PASSKEY_CODES (SPEC §3.1: browser-only codes live in errors.ts only)");
  // W2b rows C and D: the server codes the login can answer are known too.
  for (const code of ["passkey_sign_in_disabled", "passkey_second_factor_only", "passkey_wrong_org"]) {
    assert.ok(known!.includes(code), code);
  }
  for (const code of ["passkey_cancelled", "passkey_aborted", "passkey_origin_mismatch", "passkey_unsupported", "passkey_failed"]) {
    assert.ok(known!.includes(code), code);
  }
});

test("SPEC16_7 Endpoints: DEFAULT_ENDPOINTS gains the seven per-call passkey keys with the §16.7 default paths", async () => {
  const d = sdk.DEFAULT_ENDPOINTS as unknown as Record<string, string>;
  assert.equal(d.passkeyLoginOptions, "/passkey/login/options");
  assert.equal(d.mfaPasskeyOptions, "/mfa/passkey/options");
  assert.equal(d.mfaEnrollPasskeyOptions, "/mfa/enroll/passkey/options");
  assert.equal(d.passkeyRegisterOptions, "/passkeys/register/options");
  assert.equal(d.passkeyRegisterFinish, "/passkeys/register/finish");
  assert.equal(d.passkeyList, "/passkeys");
  assert.equal(d.passkeyItem, "/passkeys");
});

// ---------------------------------------------------------------- server code kept (SPEC §16.7, owner ruling 2026-12-02)

const kept = (code: string, status: number) => ({ status, body: { error: { code, message: "m" } } });

for (const [code, status] of [["passkey_needs_fresh_sign_in", 403], ["passkeys_disabled", 403], ["passkey_rp_id_unset", 409], ["passkey_origins_unset", 409], ["passkey_not_offered", 400]] as const) {
  test(`SPEC16_7_server_code_kept: passkeys.signIn options refusal ${code} (${status}) keeps the server's code`, async () => {
    const b = installBrowser();
    const { realm } = realmWith((c) => (pathOf(c) === "/passkey/login/options" ? kept(code, status) : std(c)));
    try {
      await assert.rejects(() => realm.passkeys.signIn(), (e: any) => e instanceof sdk.RealmError && e.code === code && e.status === status);
    } finally { realm.close(); b.restore(); }
  });
}

test("SPEC16_7_server_code_kept: passkeys.signIn login-tail refusal keeps an unlisted server code", async () => {
  const b = installBrowser();
  const { realm } = realmWith((c) => (pathOf(c) === "/login" ? kept("passkeys_disabled", 403) : std(c)));
  try {
    await assert.rejects(() => realm.passkeys.signIn(), (e: any) => e.code === "passkeys_disabled" && e.status === 403);
  } finally { realm.close(); b.restore(); }
});

test("SPEC16_7_server_code_kept: mfa.verifyPasskey options and verify refusals keep an unlisted server code", async () => {
  for (const at of ["/mfa/passkey/options", "/mfa/verify"]) {
    const b = installBrowser();
    const { realm } = realmWith((c) => (pathOf(c) === "/login" && c.body?.method === "google" ? MFA_412 : pathOf(c) === at ? kept("passkey_needs_fresh_sign_in", 403) : std(c)));
    try {
      await assert.rejects(() => realm.login({ method: "google", providerToken: "g" }), (e: any) => e.code === "mfa_required");
      await assert.rejects(() => realm.mfa.verifyPasskey(), (e: any) => e.code === "passkey_needs_fresh_sign_in" && e.status === 403, at);
    } finally { realm.close(); b.restore(); }
  }
});

test("SPEC16_7_server_code_kept: mfa.enrollPasskey options and verify refusals keep an unlisted server code", async () => {
  for (const at of ["/mfa/enroll/passkey/options", "/mfa/verify"]) {
    const b = installBrowser();
    const { realm } = realmWith((c) => {
      const p = pathOf(c);
      if (p === at) return kept("passkey_needs_fresh_sign_in", 403);
      if (p === "/mfa/enroll/passkey/options") return { body: { ...OPTIONS, ceremonyId: "ce", challengeToken: "enrol-chal" } };
      return std(c);
    });
    try {
      await realm.ready();
      await assert.rejects(() => realm.mfa.enrollPasskey({ sessionToken: "PENDING", tenantId: "t1" }), (e: any) => e.code === "passkey_needs_fresh_sign_in" && e.status === 403, at);
    } finally { realm.close(); b.restore(); }
  }
});

test("SPEC16_7_server_code_kept: codes the SDK already maps are unchanged (token_stale, session_expired, passkey_wrong_org, bare 403)", async () => {
  const cases: Array<[number, unknown, string]> = [
    [401, { error: { code: "token_stale", message: "m" } }, "token_stale"],
    [401, { error: { code: "whatever", message: "session expired" } }, "session_expired"],
    [403, { error: { code: "passkey_wrong_org", message: "m" } }, "passkey_wrong_org"],
    [403, { error: { message: "no code" } }, "forbidden"],
  ];
  for (const [status, body, want] of cases) {
    const b = installBrowser();
    const { realm } = realmWith((c) => (pathOf(c) === "/passkey/login/options" ? { status, body } : std(c)));
    try {
      await assert.rejects(() => realm.passkeys.signIn(), (e: any) => e.code === want, want);
    } finally { realm.close(); b.restore(); }
  }
});

test("SPEC16_7_server_code_kept: a non-passkey call keeps the status classification (provider login, 403 unlisted code)", async () => {
  const { realm } = realmWith((c) => (pathOf(c) === "/login" ? kept("some_other_code", 403) : std(c)));
  try {
    await assert.rejects(() => realm.login({ method: "google", providerToken: "g" }), (e: any) => e.code === "forbidden");
  } finally { realm.close(); }
});
