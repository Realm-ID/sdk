/**
 * BFF-SPEC § The browser side, "the one session bearer follows the tenant".
 *
 * A tokenless BFF has ONE opaque bearer for the whole session, but the token
 * manager files bearers per tenant: a tab that followed a sibling to a tenant
 * it never held sent its next call without Authorization, was answered
 * `401 session_missing`, and signed every tab out.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { createRealm } from "./realm.js";
import type { TabMessage } from "./multi-tab.js";
import type { RealmConfig } from "./types.js";

const BEARER = "rsid_session";
const TENANTS = [
  { id: "A", role: "owner" },
  { id: "B", role: "owner" },
];
const USER = { id: "u1" };
const later = () => Math.floor(Date.now() / 1000) + 900;
const settle = () => new Promise((r) => setTimeout(r, 20));

interface Seen {
  path: string;
  auth: string | null;
}

/** Stands in for the BFF, including its `401 session_missing` on a bearerless call. */
function bff(me: () => unknown = () => ({})) {
  const seen: Seen[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    const auth = new Headers(init?.headers).get("authorization");
    seen.push({ path, auth });
    const reply = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (path === "/login") {
      return reply(200, {
        accessToken: BEARER,
        expiresAt: later(),
        user: USER,
        tenants: TENANTS,
        defaultTenantId: "A",
        org_session_mode: "exclusive",
      });
    }
    if (!auth) return reply(401, { error: { code: "session_missing", message: "no bearer" } });
    if (path === "/me") return reply(200, me());
    return reply(200, { expiresAt: later() });
  };
  return {
    fetch: fetchImpl,
    seen,
    paths: () => seen.map((s) => s.path),
  };
}

/** A tab under test plus `sibling`, the channel another tab would post on. */
async function withTab(
  cfg: Partial<RealmConfig> & { fetch: typeof fetch },
  run: (realm: ReturnType<typeof createRealm>, sibling: (m: TabMessage) => Promise<void>, sent: TabMessage[]) => Promise<void>,
) {
  const hadWindow = "window" in globalThis;
  if (!hadWindow) (globalThis as { window?: unknown }).window = {};
  const channelName = `test:${Math.random()}`;
  const realm = createRealm({
    baseUrl: "https://bff.test",
    autoRestore: false,
    channelName,
    endpoints: { switchTenant: "/switch-tenant" },
    ...cfg,
  });
  const other = new BroadcastChannel(channelName);
  const sent: TabMessage[] = [];
  other.onmessage = (ev) => sent.push(ev.data as TabMessage);
  try {
    await run(
      realm,
      async (m) => {
        other.postMessage(m);
        await settle();
      },
      sent,
    );
  } finally {
    other.close();
    realm.close();
    if (!hadWindow) delete (globalThis as { window?: unknown }).window;
  }
}

const TOKENLESS = { refresh: { tokenless: true, sendBearer: true } };
const onA = { accessToken: BEARER, expiresIn: 900, tenantId: "A", user: USER, tenants: TENANTS };

for (const target of ["A", "B"]) {
  test(`tokenless: after a sibling switched to B, switchTenant(${target}) and fetch carry the session bearer`, async () => {
    const srv = bff();
    await withTab({ fetch: srv.fetch, ...TOKENLESS }, async (realm, sibling, sent) => {
      realm.adopt(onA);
      await sibling({ type: "tenant_switched", tenantId: "B" });
      await realm.switchTenant(target);
      const res = await realm.fetch("https://bff.test/thing");
      await settle();
      assert.equal(res.status, 200);
      assert.deepEqual(srv.paths(), ["/switch-tenant", "/thing"]);
      assert.deepEqual(srv.seen.map((s) => s.auth), [`Bearer ${BEARER}`, `Bearer ${BEARER}`]);
      assert.equal(sent.filter((m) => m.type === "logout").length, 0);
    });
  });
}

test("tokenless: fetch right after a sibling switch carries the bearer, with no refresh first", async () => {
  const srv = bff();
  await withTab({ fetch: srv.fetch, ...TOKENLESS }, async (realm, sibling) => {
    realm.adopt(onA);
    await sibling({ type: "tenant_switched", tenantId: "B" });
    await realm.fetch("https://bff.test/thing");
    assert.deepEqual(srv.seen, [{ path: "/thing", auth: `Bearer ${BEARER}` }]);
  });
});

test("tokenless, exclusive mode: the bearer moves before the other tenants are dropped", async () => {
  const srv = bff();
  await withTab({ fetch: srv.fetch, ...TOKENLESS }, async (realm, sibling) => {
    await realm.login({ method: "google", providerToken: "p" });
    await sibling({ type: "tenant_switched", tenantId: "B" });
    assert.equal(realm.peekAccessToken("B"), BEARER);
    assert.equal(realm.peekAccessToken("A"), undefined);
  });
});

test("tokenless: a sibling switch to the tenant already current changes nothing", async () => {
  const srv = bff();
  await withTab({ fetch: srv.fetch, ...TOKENLESS }, async (realm, sibling) => {
    realm.adopt(onA);
    await sibling({ type: "tenant_switched", tenantId: "A" });
    await realm.fetch("https://bff.test/thing");
    assert.deepEqual(srv.seen, [{ path: "/thing", auth: `Bearer ${BEARER}` }]);
  });
});

test("tokenless: a sibling login where /me answers with another tenant keeps the bearer", async () => {
  const srv = bff(() => ({ user: USER, tenants: TENANTS, currentTenantId: "B", expiresAt: later() }));
  await withTab({ fetch: srv.fetch, ...TOKENLESS }, async (realm, sibling) => {
    realm.adopt(onA);
    await sibling({ type: "login" });
    await realm.fetch("https://bff.test/thing");
    assert.deepEqual(srv.paths(), ["/me", "/thing"]);
    assert.equal(srv.seen[1]!.auth, `Bearer ${BEARER}`);
  });
});

test("token per tenant: a sibling switch copies no token; the next call refreshes", async () => {
  const srv = bff();
  await withTab({ fetch: srv.fetch }, async (realm, sibling) => {
    realm.adopt(onA);
    await sibling({ type: "tenant_switched", tenantId: "B" });
    assert.equal(realm.peekAccessToken("B"), undefined);
    await realm.fetch("https://bff.test/thing").catch(() => {});
    assert.deepEqual(srv.seen[0], { path: "/token", auth: null });
  });
});
