/**
 * `RealmConfig.stepUpPrompt` stacked on a `fetch` that is ALREADY a `withStepUpRetry` wrapper (the RealmID
 * console does this). Two wrappers must not stack: the marker must survive and at most one replay happens.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { createRealm } from "./index.js";
import { withStepUpRetry } from "./stepup.js";

type Call = { path: string; body: any };

const GATE = {
  status: 412,
  body: { error: { code: "mfa_required", message: "step up" }, mfa_challenge_token: "CHAL", methods: ["totp"], reason: "stale_mfa", max_age_seconds: 300 },
};
const VERIFIED = { session_token: "NEW", expires_at: 9999999999, user: { id: "u1" }, tenants: [{ id: "t1", role: "owner" }] };

function stack(handler: (path: string) => { status?: number; body?: unknown }) {
  const calls: Call[] = [];
  const raw = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    calls.push({ path, body: init?.body ? JSON.parse(init.body as string) : undefined });
    const r = handler(path);
    return new Response(r.body !== undefined ? JSON.stringify(r.body) : null, { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  let hostPrompts = 0;
  let realmPrompts = 0;
  // The console's own wrapper, exactly as ui/web/src/realm.ts wires it.
  const host = withStepUpRetry(raw, {
    baseUrl: () => "https://bff.test",
    currentBearer: () => "at-1",
    adopt: () => {},
    prompt: async () => { hostPrompts += 1; return "000000"; },
  });
  const realm = createRealm({
    baseUrl: "https://bff.test",
    fetch: host as typeof fetch,
    stepUpPrompt: async () => { realmPrompts += 1; return "123456"; },
  } as any) as any;
  return { realm, calls, hostPrompts: () => hostPrompts, realmPrompts: () => realmPrompts };
}

const base = (path: string) => {
  if (path === "/me") return { status: 401 };
  if (path === "/login") return { body: { accessToken: "at-1", expiresIn: 3600, user: { id: "u1" }, tenants: [{ id: "t1", role: "owner" }], defaultTenantId: "t1" } };
  if (path === "/mfa/verify") return { body: VERIFIED };
  return undefined;
};

test("stacked: a device call keeps the caller marker, so NO host modal prompt fires (R41)", async () => {
  const s = stack((p) => base(p) ?? (p === "/device/approve" ? GATE : { status: 404 }));
  try {
    await s.realm.login({ method: "google", providerToken: "g" });
    await assert.rejects(() => s.realm.device.approve({ userCode: "ABCD-EFGH" }), (e: any) => e.code === "mfa_required");
    assert.equal(s.hostPrompts(), 0, "the host wrapper's prompt fired for a device call");
    assert.equal(s.realmPrompts(), 0, "stepUpPrompt fired for a device call");
    assert.equal(s.calls.filter((c) => c.path === "/mfa/verify").length, 0);
  } finally { s.realm.close(); }
});

test("stacked: a gate that keeps refusing is replayed AT MOST ONCE, and the second 412 comes back as is", async () => {
  const s = stack((p) => base(p) ?? (p === "/op" ? GATE : { status: 404 }));
  try {
    await s.realm.login({ method: "google", providerToken: "g" });
    const res = await s.realm.fetch("https://bff.test/op", { method: "POST" });
    assert.equal(res.status, 412);
    assert.equal(s.calls.filter((c) => c.path === "/op").length, 2, "one original + exactly one replay");
    assert.equal(s.calls.filter((c) => c.path === "/mfa/verify").length, 1);
    assert.equal(s.hostPrompts(), 0, "the host prompt must not also run");
  } finally { s.realm.close(); }
});

// ---- stepUpPrompt failure paths (OWNER RULING 2026-12-02)

function plain(prompt: (c: any) => Promise<unknown>, handler: (p: string) => { status?: number; body?: unknown } | undefined) {
  const calls: Call[] = [];
  const raw = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    calls.push({ path, body: init?.body ? JSON.parse(init.body as string) : undefined });
    const r = handler(path) ?? { status: 404 };
    return new Response(r.body !== undefined ? JSON.stringify(r.body) : null, { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const realm = createRealm({ baseUrl: "https://bff.test", fetch: raw, stepUpPrompt: prompt } as any) as any;
  return { realm, calls };
}
const errCode = (code: string) => Object.assign(new Error(code), { name: "RealmError", code });

for (const code of ["passkey_cancelled", "passkey_aborted"]) {
  test(`a prompt that throws ${code} is a null answer: the ORIGINAL 412 comes back, no verify, no replay`, async () => {
    const s = plain(async () => { throw errCode(code); }, (p) => base(p) ?? (p === "/op" ? GATE : undefined));
    try {
      await s.realm.login({ method: "google", providerToken: "g" });
      const res = await s.realm.fetch("https://bff.test/op", { method: "POST" });
      assert.equal(res.status, 412);
      assert.equal(s.calls.filter((c) => c.path === "/op").length, 1);
      assert.equal(s.calls.filter((c) => c.path === "/mfa/verify").length, 0);
    } finally { s.realm.close(); }
  });
}

test("a prompt that throws any other error propagates it", async () => {
  const s = plain(async () => { throw errCode("boom"); }, (p) => base(p) ?? (p === "/op" ? GATE : undefined));
  try {
    await s.realm.login({ method: "google", providerToken: "g" });
    await assert.rejects(() => s.realm.fetch("https://bff.test/op", { method: "POST" }), (e: any) => e.code === "boom");
  } finally { s.realm.close(); }
});

test("a failed adopt AFTER a successful verify throws mfa_failed, never the 412", async () => {
  // The verified answer carries no user, so adopt cannot build a session context.
  const s = plain(async () => "123456", (p) => (p === "/mfa/verify" ? { body: { session_token: "NEW" } } : base(p) ?? (p === "/op" ? GATE : undefined)));
  try {
    await s.realm.login({ method: "google", providerToken: "g" });
    await assert.rejects(() => s.realm.fetch("https://bff.test/op", { method: "POST" }), (e: any) => e.code === "mfa_failed");
  } finally { s.realm.close(); }
});
