/**
 * End-to-end test of the realmid-bff preset against a mock that mirrors
 * the realmid.dev BFF wire shape (snake_case, status-discriminated login,
 * 412 gates, tokenless /token rotation, flat /me).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRealm, RealmError } from "@realm-id/web";
import { realmidBffPreset } from "./index.js";

interface MockCall {
  url: string;
  method: string;
  body: unknown;
  headers: Record<string, string>;
}

function mockFetch(handler: (call: MockCall) => { status: number; body?: unknown }) {
  const calls: MockCall[] = [];
  const fn: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : (input as URL).toString();
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    const call = { url, method, body, headers };
    calls.push(call);
    const res = handler(call);
    return new Response(res.body !== undefined ? JSON.stringify(res.body) : null, {
      status: res.status,
      headers: { "Content-Type": "application/json" },
    });
  };
  return { fetch: fn, calls };
}

test("realmid preset: request adapter rewrites /login body to snake_case", async () => {
  const { fetch, calls } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    if (call.url.endsWith("/login")) {
      return {
        status: 200,
        body: {
          status: "ok",
          session_token: "sid-1",
          expires_at: Math.floor((Date.now() + 3600_000) / 1000),
          user: { id: "u1" },
          tenants: [{ id: "t1", role: "owner" }],
        },
      };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  await realm.login({ method: "google", providerToken: "g-id", tenantId: "t1" });
  const loginBody = calls.find((c) => c.url.endsWith("/login"))!.body as Record<string, unknown>;
  // The web SDK speaks the BFF's own contract: { method, token, tenant_id }.
  // (The ADR-051 method→grant_type migration is on the BFF→issuer hop, not here.)
  assert.equal(loginBody.method, "google");
  assert.equal(loginBody.token, "g-id", "providerToken → token");
  assert.equal(loginBody.tenant_id, "t1", "tenantId → tenant_id");
  assert.equal(loginBody.providerToken, undefined, "no camelCase leakage");
  assert.equal(loginBody.tenantId, undefined, "no camelCase leakage");
  realm.close();
});

// Regression (2026-07-05): the web SDK must send `method` to the BFF, whose
// /login handler requires `method` + `token` (api handlers.go). A brief change
// to send grant_type instead broke login with `method and token are required`.
test("realmid preset: microsoft login sends the BFF `method` field", async () => {
  const { fetch, calls } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    if (call.url.endsWith("/login")) {
      return {
        status: 200,
        body: {
          status: "ok",
          session_token: "sid-1",
          expires_at: Math.floor((Date.now() + 3600_000) / 1000),
          user: { id: "u1" },
          tenants: [{ id: "t1", role: "owner" }],
        },
      };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  await realm.login({ method: "microsoft", providerToken: "ms-id-token", tenantId: "t1" });
  const body = calls.find((c) => c.url.endsWith("/login"))!.body as Record<string, unknown>;
  assert.equal(body.method, "microsoft", "BFF requires the `method` field");
  assert.equal(body.token, "ms-id-token");
  realm.close();
});

test("realmid preset: full login → /me → tokenless refresh round-trip", async () => {
  const future = () => Math.floor((Date.now() + 3600_000) / 1000);
  const nearFuture = () => Math.floor((Date.now() + 1000) / 1000);

  const { fetch, calls } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    if (call.url.endsWith("/login")) {
      return {
        status: 200,
        body: {
          status: "ok",
          session_token: "sid-1",
          expires_at: nearFuture(),
          realm_id: "r1",
          user: { id: "u1", email: "u@x", display_name: "User" },
          tenants: [{ id: "t1", role: "owner", display_name: "Acme" }],
        },
      };
    }
    if (call.url.endsWith("/token")) {
      return { status: 200, body: { expires_at: future() } };
    }
    if (call.url.includes("/api/orders")) {
      return { status: 200, body: { ok: true } };
    }
    return { status: 404 };
  });

  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  await realm.login({ method: "google", providerToken: "g" });

  const s = realm.getState();
  assert.equal(s.status, "authenticated");
  assert.equal(s.user?.id, "u1");
  assert.equal(s.user?.displayName, "User");
  assert.equal(s.currentTenantId, "t1");
  assert.equal(s.tenants[0]?.displayName, "Acme");

  const res = await realm.fetch("https://api.test/api/orders");
  assert.equal(res.status, 200);

  // Token rotation kept the same bearer.
  const apiCall = calls.find((c) => c.url.includes("/api/orders"))!;
  assert.equal(apiCall.headers["authorization"], "Bearer sid-1");
  const tokenCall = calls.find((c) => c.url.endsWith("/token"))!;
  assert.equal(tokenCall.headers["authorization"], "Bearer sid-1");
  realm.close();
});

test("realmid preset: 412 mfa_required surfaces challengeToken via gate", async () => {
  const { fetch } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    if (call.url.endsWith("/login")) {
      return {
        status: 412,
        body: { code: "mfa_required", mfa_challenge_token: "ch-1", method: "totp" },
      };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  await assert.rejects(
    () => realm.login({ method: "google", providerToken: "g" }),
    (e) => {
      if (!(e instanceof RealmError)) return false;
      if (e.code !== "mfa_required") return false;
      const body = e.body as { challengeToken?: string };
      return body.challengeToken === "ch-1";
    },
  );
  realm.close();
});

async function mfaBody(extra: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { fetch } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    if (call.url.endsWith("/login")) {
      return { status: 412, body: { code: "mfa_required", mfa_challenge_token: "ch-1", ...extra } };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  let body: Record<string, unknown> = {};
  await assert.rejects(() => realm.login({ method: "google", providerToken: "g" }), (e) => {
    body = (e as RealmError).body as Record<string, unknown>;
    return e instanceof RealmError && e.code === "mfa_required";
  });
  realm.close();
  return body;
}

test("realmid preset: 412 mfa_required relays methods (passkey offered)", async () => {
  const body = await mfaBody({ methods: ["totp", "passkey"] });
  assert.deepEqual(body.methods, ["totp", "passkey"]);
});

test("realmid preset: 412 mfa_required without methods omits the key", async () => {
  const body = await mfaBody({});
  assert.equal("methods" in body, false);
});

test("realmid preset: 412 mfa_required ignores a non-string-array methods", async () => {
  assert.equal("methods" in (await mfaBody({ methods: "passkey" })), false);
  assert.equal("methods" in (await mfaBody({ methods: ["totp", 3] })), false);
});

test("realmid preset: 412 session_limit_reached gate exposes revocation_token", async () => {
  const { fetch } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    if (call.url.endsWith("/login")) {
      return {
        status: 412,
        body: {
          code: "session_limit_reached",
          revocation_token: "rev-1",
          sessions: [{ id: "s1" }, { id: "s2" }],
        },
      };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  let captured: RealmError | null = null;
  try {
    await realm.login({ method: "google", providerToken: "g" });
  } catch (e) {
    captured = e as RealmError;
  }
  assert.ok(captured && captured.code === "session_limit_reached");
  const body = captured.body as { revocationToken?: string; sessions?: unknown[] };
  assert.equal(body.revocationToken, "rev-1");
  assert.equal(body.sessions?.length, 2);
  realm.close();
});

test("realmid preset: tenants_required gate populates pendingTenants", async () => {
  const { fetch } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    if (call.url.endsWith("/login")) {
      return {
        status: 200,
        body: {
          status: "tenants_required",
          tenants: [
            { id: "t1", role: "owner", display_name: "Acme" },
            { id: "t2", role: "member", display_name: "Beta" },
          ],
          realm_id: "r1",
        },
      };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  await assert.rejects(
    () => realm.login({ method: "google", providerToken: "g" }),
    (e) => e instanceof RealmError && e.code === "tenants_required",
  );
  const pending = realm.getState().pendingTenants;
  assert.equal(pending?.length, 2);
  assert.equal(pending?.[0]?.displayName, "Acme");
  realm.close();
});

test("realmid preset: /me restore populates from flat snake_case shape", async () => {
  const { fetch } = mockFetch((call) => {
    if (call.url.endsWith("/me")) {
      return {
        status: 200,
        body: {
          user_id: "u1",
          realm_id: "r1",
          tenant_id: "t1",
          role: "owner",
          email: "u@x",
          display_name: "User",
          expires_at: Math.floor((Date.now() + 3600_000) / 1000),
        },
      };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  const s = realm.getState();
  assert.equal(s.status, "authenticated");
  assert.equal(s.user?.id, "u1");
  assert.equal(s.user?.email, "u@x");
  assert.equal(s.currentTenantId, "t1");
  realm.close();
});

test("realmid preset: /me restore populates the full switchable set from memberships[]", async () => {
  const { fetch } = mockFetch((call) => {
    if (call.url.endsWith("/me")) {
      return {
        status: 200,
        body: {
          user_id: "u1",
          realm_id: "r1",
          // current pinned tenant (injected by the BFF from the session record)
          tenant_id: "t1",
          role: "owner",
          email: "u@x",
          display_name: "User",
          memberships: [
            { tenant_id: "t1", display_name: "Acme", role: "owner" },
            { tenant_id: "t2", display_name: "Globex", role: "member" },
          ],
          expires_at: Math.floor((Date.now() + 3600_000) / 1000),
        },
      };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  const s = realm.getState();
  assert.equal(s.status, "authenticated");
  assert.equal(s.currentTenantId, "t1", "current tenant from tenant_id, not memberships[0]");
  assert.equal(s.tenants.length, 2, "full membership set surfaces for the switcher");
  assert.deepEqual(
    s.tenants.map((t) => t.id).sort(),
    ["t1", "t2"],
  );
  assert.equal(s.tenants.find((t) => t.id === "t2")?.displayName, "Globex");
  realm.close();
});

test("realmid preset: switchTenant re-pins via POST /switch-tenant (no re-login)", async () => {
  const { fetch, calls } = mockFetch((call) => {
    if (call.url.endsWith("/me")) {
      return {
        status: 200,
        body: {
          user_id: "u1",
          tenant_id: "t1",
          role: "owner",
          memberships: [
            { tenant_id: "t1", display_name: "Acme", role: "owner" },
            { tenant_id: "t2", display_name: "Globex", role: "member" },
          ],
          expires_at: Math.floor((Date.now() + 3600_000) / 1000),
        },
      };
    }
    if (call.url.endsWith("/switch-tenant")) {
      // BFF re-pins server-side; session_token unchanged, only expiry advances.
      return { status: 200, body: { expires_at: Math.floor((Date.now() + 3600_000) / 1000) } };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  await realm.switchTenant("t2");
  const switchCall = calls.find((c) => c.url.endsWith("/switch-tenant"));
  assert.ok(switchCall, "hit /switch-tenant, not /login");
  assert.equal(switchCall!.method, "POST");
  assert.deepEqual(switchCall!.body, { tenant_id: "t2" }, "tenantId → tenant_id");
  assert.equal(realm.getState().currentTenantId, "t2");
  assert.equal(calls.filter((c) => c.url.endsWith("/login")).length, 0, "no re-login round-trip");
  realm.close();
});

test("realmid preset: providers query uses platform=", async () => {
  const seen: string[] = [];
  const { fetch } = mockFetch((call) => {
    if (call.url.includes("/identity-providers")) {
      seen.push(call.url);
      return {
        status: 200,
        body: {
          providers: [
            { id: "p1", provider: "google", client_type: "web", client_id: "abc", enabled: true },
          ],
          signup_mode: "open",
        },
      };
    }
    if (call.url.endsWith("/me")) return { status: 401 };
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  const out = await realm.providers({ clientType: "web" });
  assert.ok(seen[0]?.includes("platform=web"), "uses 'platform' query param");
  assert.equal(out.providers[0]?.clientId, "abc");
  assert.equal(out.signupMode, "open");
  realm.close();
});

// Regression (2026-07-05): the BFF's public providers response names the
// provider field `type` (e.g. {"type":"microsoft"}), not `provider`. The
// adapter must read `type` so `resolveProvider` (used by the OIDC signIn path,
// i.e. Microsoft) can find the row — otherwise `provider` maps to "" and
// signIn throws `no <type> provider configured for this realm`. Google/Firebase
// never hit this path, so it stayed latent until the first Microsoft login.
test("realmid preset: providers adapter maps wire `type` → `provider`", async () => {
  const { fetch } = mockFetch((call) => {
    if (call.url.includes("/identity-providers")) {
      return {
        status: 200,
        body: {
          // Real wire shape from the BFF/issuer: `type`, no `provider`.
          providers: [{ type: "microsoft", client_type: "web", client_id: "5076b28d" }],
        },
      };
    }
    if (call.url.endsWith("/me")) return { status: 401 };
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  const out = await realm.providers({ clientType: "web" });
  assert.equal(out.providers[0]?.provider, "microsoft", "wire `type` must map to `provider`");
  assert.equal(out.providers[0]?.clientId, "5076b28d");
  realm.close();
});

// ADR-115 (SPEC §4.1.4a): the providers adapter builds the result field by
// field, so an unmapped key is silently dropped. phone_channels must survive,
// and `[]` ("no working phone channel") must stay different from absent
// ("the server did not say").
test("SPEC4_1_4a realmid preset: providers adapter keeps phone_channels, [] distinct from absent", async () => {
  const run = async (extra: Record<string, unknown>) => {
    const { fetch } = mockFetch((call) => {
      if (call.url.includes("/identity-providers")) {
        return { status: 200, body: { providers: [], credential_methods: ["otp"], ...extra } };
      }
      if (call.url.endsWith("/me")) return { status: 401 };
      return { status: 404 };
    });
    const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
    await realm.ready();
    const out = await realm.providers({ clientType: "web" });
    realm.close();
    return out;
  };
  const listed = await run({ phone_channels: ["whatsapp", "sms"] });
  assert.deepEqual(listed.phoneChannels, ["whatsapp", "sms"]);
  const empty = await run({ phone_channels: [] });
  assert.deepEqual(empty.phoneChannels, []);
  const absent = await run({});
  assert.equal("phoneChannels" in absent, false, "absent must stay absent, not become []");
  const junk = await run({ phone_channels: ["whatsapp", "carrier-pigeon", 3] });
  assert.deepEqual(junk.phoneChannels, ["whatsapp"], "unknown channel names are dropped, known ones kept");
});

// ADR-111 (SPEC §4.1.8): the login request adapter builds the body field by
// field, so an unlisted key is silently dropped. Without new_password the
// must-change step re-sends the temporary password alone and loops forever.
test("realmid preset: login forwards newPassword as new_password", async () => {
  const { fetch, calls } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    if (call.url.endsWith("/login")) return { status: 403, body: { code: "password_must_change" } };
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  // The error CODE is core's concern (core/src/password.test.ts): this package's
  // dev install resolves a registry core, not the workspace one, so only the
  // adapter's own output is asserted here.
  await assert.rejects(
    realm.login({ method: "password", identifier: "a@b.c", presented: "tmp", newPassword: "a-much-longer-one" }),
    (e: unknown) => e instanceof RealmError && e.status === 403,
  );
  const body = calls.find((c) => c.url.endsWith("/login"))!.body as Record<string, unknown>;
  assert.equal(body.new_password, "a-much-longer-one");
  assert.equal(body.newPassword, undefined, "no camelCase leakage");
  realm.close();
});

test("realmid preset: login without newPassword sends no new_password key", async () => {
  const { fetch, calls } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    return { status: 403, body: {} };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  await realm.login({ method: "password", identifier: "a", presented: "p" }).catch(() => {});
  const body = calls.find((c) => c.url.endsWith("/login"))!.body as Record<string, unknown>;
  assert.ok(!("new_password" in body));
  realm.close();
});

test("realmid preset: providers maps password_policy.require_verified_email", async () => {
  for (const flag of [true, false]) {
    const { fetch } = mockFetch((call) => {
      if (call.url.includes("/identity-providers")) {
        return { status: 200, body: { providers: [], password_policy: { require_verified_email: flag } } };
      }
      return { status: 401 };
    });
    const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
    await realm.ready();
    const out = await realm.providers({ clientType: "web" });
    assert.deepEqual(out.passwordPolicy, { requireVerifiedEmail: flag });
    realm.close();
  }
});

test("realmid preset: providers without password_policy leaves passwordPolicy absent", async () => {
  const { fetch } = mockFetch((call) =>
    call.url.includes("/identity-providers") ? { status: 200, body: { providers: [] } } : { status: 401 },
  );
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  const out = await realm.providers({ clientType: "web" });
  assert.ok(!("passwordPolicy" in out), "absent means the server did not say");
  realm.close();
});

test("realmid preset: mfa.recover posts { mfa_challenge_token, code } to the typed recovery route", async () => {
  const { fetch, calls } = mockFetch((call) => {
    if (call.url.endsWith("/me")) return { status: 401 };
    if (call.url.endsWith("/login")) {
      return { status: 412, body: { code: "mfa_required", mfa_challenge_token: "ch-1", method: "totp" } };
    }
    if (call.url.endsWith("/api/auth/mfa/recovery")) {
      return { status: 200, body: { session_token: "sid-1", expires_at: 4102444800, user: { id: "u1" }, reenroll_required: true } };
    }
    return { status: 404 };
  });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch, ...realmidBffPreset() });
  await realm.ready();
  await assert.rejects(() => realm.login({ method: "google", providerToken: "g" }));
  const out = await realm.mfa.recover("abcd-efgh");
  const sent = calls.find((c) => c.url.endsWith("/api/auth/mfa/recovery"));
  assert.deepEqual(sent?.body, { mfa_challenge_token: "ch-1", code: "abcd-efgh" });
  assert.equal(out.reenrollRequired, true);
  realm.close();
});
