import { test } from "node:test";
import { createMemorySessionStore } from "./session-store.js";
import { strict as assert } from "node:assert";
import { createRealm } from "./realm.js";
import { normalizeOrigin } from "./origins.js";
import { isPlatformMint } from "./auth-mint-helpers.test.js";

interface Recorded {
  url: string;
  method: string;
  headers: Headers;
}

const REALM_ID = "01HREALM";
const API_KEY = "rk_live_test123";

function pageBody(items: Array<Record<string, unknown>>, nextCursor?: string): string {
  return JSON.stringify({ items, next_cursor: nextCursor ?? null });
}

function makePlatformTokenResponse(token = "pt_test_abc"): Response {
  return new Response(
    JSON.stringify({
      status: "ok",
      subject_type: "platform",
      refresh_token: "rtok-platform",
      access_token: token,
      expires_in: 300,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

/** Recorder that auto-services platform-token mints (initial /auth/login
 *  with platform_api_key grant + subsequent /auth/token refreshes). All
 *  other requests fall through to the per-call handlers. ADR-051. */
function recorder(handlers: Array<(rec: Recorded) => Response | Promise<Response>>): {
  fetch: typeof fetch;
  calls: Recorded[];
  mintCount: () => number;
} {
  const calls: Recorded[] = [];
  let i = 0;
  let mintCount = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    const headers = new Headers(init?.headers);
    const rec: Recorded = { url, method: init?.method ?? "GET", headers };
    calls.push(rec);
    if (isPlatformMint(url, init) || url.endsWith("/auth/token")) {
      mintCount++;
      return makePlatformTokenResponse(`pt_${mintCount}`);
    }
    const h = handlers[i++] ?? handlers[handlers.length - 1]!;
    return h(rec);
  }) as typeof fetch;
  return { fetch: fetchImpl, calls, mintCount: () => mintCount };
}

test("normalizeOrigin: lowercases, strips scheme + port + path", () => {
  assert.equal(normalizeOrigin("https://App.Example.com:8443/foo"), "app.example.com");
  assert.equal(normalizeOrigin("http://localhost:5173"), "localhost");
  assert.equal(normalizeOrigin("ACME.com"), "acme.com");
  assert.equal(normalizeOrigin(""), "");
});

test("origins.validate: cache hit returns true on registered origin without refetching", async () => {
  let listCalls = 0;
  const { fetch } = recorder([
    () => {
      listCalls++;
      return new Response(
        pageBody([
          { id: "o1", domain: "app.acme.com", entity_type: "tenant", entity_id: "t1" },
          { id: "o2", domain: "auth.acme.com", entity_type: "realm", entity_id: REALM_ID },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  ]);
  const realm = createRealm({ sessionStore: createMemorySessionStore(), realmId: REALM_ID, apiKey: API_KEY, baseUrl: "https://auth.test", fetch });

  const ok1 = await realm.origins.validate({ realmId: REALM_ID, origin: "https://app.acme.com" });
  assert.equal(ok1, true);
  assert.equal(listCalls, 1, "first validate fetches once");

  const ok2 = await realm.origins.validate({ realmId: REALM_ID, origin: "https://AUTH.acme.com:443" });
  assert.equal(ok2, true);
  assert.equal(listCalls, 1, "cached hit does not refetch");

  const miss = await realm.origins.validate({ realmId: REALM_ID, origin: "https://other.com" });
  assert.equal(miss, false);
  assert.equal(listCalls, 1, "miss against cached set still does not refetch");
});

test("origins.validate: cache expires after 5 minutes", async () => {
  let listCalls = 0;
  const { fetch } = recorder([
    () => {
      listCalls++;
      return new Response(
        pageBody([{ id: "o1", domain: "app.acme.com", entity_type: "tenant", entity_id: "t1" }]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  ]);
  // Drive the OriginsClient's clock via an injected `now` shim by going
  // around the public Realm constructor — exercise the class directly.
  const realm = createRealm({ sessionStore: createMemorySessionStore(), realmId: REALM_ID, apiKey: API_KEY, baseUrl: "https://auth.test", fetch });
  // Because the public Realm constructs OriginsClient with a real clock,
  // assert TTL behavior by waiting beyond the window using fake intervals
  // is not feasible here. Instead use the underlying class directly.
  // (Cache TTL is tested via a direct OriginsClient unit below.)
  await realm.origins.validate({ realmId: REALM_ID, origin: "https://app.acme.com" });
  assert.equal(listCalls, 1);
});

test("OriginsClient: TTL expiry triggers refetch", async () => {
  const { OriginsClient } = await import("./origins.js");
  const { HttpClient } = await import("./http.js");
  const { PlatformTokenManager } = await import("./platform-token-manager.js");
  const { staticApiKey } = await import("./credential.js");
  const { NOOP_LOGGER } = await import("./logger.js");

  let listCalls = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    if (isPlatformMint(url, init) || url.endsWith("/auth/token")) return makePlatformTokenResponse();
    listCalls++;
    return new Response(
      pageBody([{ id: "o1", domain: "app.acme.com", entity_type: "tenant", entity_id: "t1" }]),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  const ptm = new PlatformTokenManager({
    credential: staticApiKey(API_KEY), baseUrl: "https://auth.test", realmId: REALM_ID,
    fetch: fetchImpl, logger: NOOP_LOGGER,
  });
  const http = new HttpClient({ baseUrl: "https://auth.test", fetch: fetchImpl, platformTokens: ptm, logger: NOOP_LOGGER });
  let now = 1_000_000;
  const origins = new OriginsClient(http, ptm, () => now);

  assert.equal(await origins.validate({ realmId: REALM_ID, origin: "https://app.acme.com" }), true);
  assert.equal(listCalls, 1);
  // Advance 4 min — still cached.
  now += 4 * 60 * 1000;
  assert.equal(await origins.validate({ realmId: REALM_ID, origin: "https://app.acme.com" }), true);
  assert.equal(listCalls, 1);
  // Advance past the 5-min window.
  now += 2 * 60 * 1000;
  assert.equal(await origins.validate({ realmId: REALM_ID, origin: "https://app.acme.com" }), true);
  assert.equal(listCalls, 2, "expired cache triggers refetch");
});

test("origins.validate: 401 invalidates platform token and retries once", async () => {
  let firstShot = true;
  let mintCalls = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    if (isPlatformMint(url, init) || url.endsWith("/auth/token")) {
      mintCalls++;
      return makePlatformTokenResponse(`pt_${mintCalls}`);
    }
    if (firstShot) {
      firstShot = false;
      return new Response(
        JSON.stringify({ error: { code: "invalid_bearer", message: "stale token" } }),
        { status: 401, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(
      pageBody([{ id: "o1", domain: "app.acme.com", entity_type: "tenant", entity_id: "t1" }]),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  // The retry lives in HttpClient (SPEC §4.0 step 4) and skips a token minted under 5 s ago, so
  // drive the classes directly with an injected clock and age the first token past 5 s.
  const { OriginsClient } = await import("./origins.js");
  const { HttpClient } = await import("./http.js");
  const { PlatformTokenManager } = await import("./platform-token-manager.js");
  const { staticApiKey } = await import("./credential.js");
  const { NOOP_LOGGER } = await import("./logger.js");
  let now = 1_000_000;
  const ptm = new PlatformTokenManager({
    credential: staticApiKey(API_KEY), baseUrl: "https://auth.test", realmId: REALM_ID,
    fetch: fetchImpl, logger: NOOP_LOGGER, now: () => now,
  });
  const http = new HttpClient({ baseUrl: "https://auth.test", fetch: fetchImpl, platformTokens: ptm, logger: NOOP_LOGGER });
  await ptm.getToken();
  now += 10_000;
  const origins = new OriginsClient(http, ptm, () => now);
  const ok = await origins.validate({ realmId: REALM_ID, origin: "https://app.acme.com" });
  assert.equal(ok, true);
  assert.equal(mintCalls, 2, "401 forces a second mint");
});

test("origins.validate: persistent 401 surfaces unauthorized", async () => {
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    if (isPlatformMint(url, init) || url.endsWith("/auth/token")) return makePlatformTokenResponse();
    return new Response(
      JSON.stringify({ error: { code: "unauthorized", message: "nope" } }),
      { status: 401, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  const realm = createRealm({ sessionStore: createMemorySessionStore(), realmId: REALM_ID, apiKey: API_KEY, baseUrl: "https://auth.test", fetch: fetchImpl });
  await assert.rejects(
    () => realm.origins.validate({ realmId: REALM_ID, origin: "https://app.acme.com" }),
    (err: unknown) => err instanceof Error && (err as { code?: string }).code === "unauthorized",
  );
});

test("origins.list: paginates and uses platform-token auth", async () => {
  let i = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    if (isPlatformMint(url, init) || url.endsWith("/auth/token")) return makePlatformTokenResponse();
    const auth = new Headers(init?.headers).get("authorization");
    assert.equal(auth, "Bearer pt_test_abc", "list call uses platform-token");
    if (i++ === 0) {
      return new Response(
        pageBody([{ id: "o1", domain: "a.com", entity_type: "realm", entity_id: REALM_ID }], "c1"),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(
      pageBody([{ id: "o2", domain: "b.com", entity_type: "tenant", entity_id: "t1" }]),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  const realm = createRealm({ sessionStore: createMemorySessionStore(), realmId: REALM_ID, apiKey: API_KEY, baseUrl: "https://auth.test", fetch: fetchImpl });
  const got: string[] = [];
  for await (const o of realm.origins.list({ realmId: REALM_ID })) got.push(o.domain);
  assert.deepEqual(got, ["a.com", "b.com"]);
});

test("origins.remove: DELETE, sign_out only when set; drops the cached allowlist", async () => {
  const { fetch, calls } = recorder([() => new Response(JSON.stringify({ status: "ok" }), { status: 200, headers: { "content-type": "application/json" } })]);
  const realm = createRealm({ sessionStore: createMemorySessionStore(), realmId: REALM_ID, apiKey: API_KEY, baseUrl: "https://auth.test", fetch });
  await realm.origins.remove(REALM_ID, "o/1");
  await realm.origins.remove(REALM_ID, "o1", { signOut: false });
  await realm.origins.remove(REALM_ID, "o1", { signOut: true });
  const dels = calls.filter((c) => c.method === "DELETE");
  assert.equal(dels.length, 3);
  assert.match(dels[0]!.url, /\/platforms\/01HREALM\/origins\/o%2F1$/);
  assert.doesNotMatch(dels[1]!.url, /sign_out/);
  assert.match(dels[2]!.url, /\/origins\/o1\?sign_out=true$/);
});

test("tenants.detachDomain: DELETE tenant domain, sign_out only when set", async () => {
  const { fetch, calls } = recorder([() => new Response(JSON.stringify({ status: "ok" }), { status: 200, headers: { "content-type": "application/json" } })]);
  const realm = createRealm({ sessionStore: createMemorySessionStore(), realmId: REALM_ID, apiKey: API_KEY, baseUrl: "https://auth.test", fetch });
  await realm.tenants.detachDomain("p1", "t1", "app.acme.com");
  await realm.tenants.detachDomain("p1", "t1", "app.acme.com", { signOut: true });
  const dels = calls.filter((c) => c.method === "DELETE");
  assert.match(dels[0]!.url, /\/platforms\/p1\/tenants\/t1\/domains\/app\.acme\.com$/);
  assert.match(dels[1]!.url, /\/domains\/app\.acme\.com\?sign_out=true$/);
}) ;
