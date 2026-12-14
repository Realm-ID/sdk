import { test } from "node:test";
import { strict as assert } from "node:assert";
import { HttpClient } from "./http.js";
import { PlatformTokenManager } from "./platform-token-manager.js";
import { staticApiKey } from "./credential.js";
import { NOOP_LOGGER } from "./logger.js";

// SPEC §4.0 step 4: a call that sent the cached platform token and got 401 `unauthorized`
// re-mints (collapsed) and retries ONCE; never on another code, never twice, never for a
// foreign bearer, never when the refused token is under 5 s old.

interface H {
  http: HttpClient;
  mgr: PlatformTokenManager;
  mints: () => number;
  calls: Array<{ path: string; bearer: string }>;
  advance: (ms: number) => void;
}

function harness(refuse: (bearer: string, path: string) => string | undefined): H {
  let mints = 0;
  let now = 1_700_000_000_000;
  const calls: Array<{ path: string; bearer: string }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/auth/token")) {
      mints++;
      return new Response(
        JSON.stringify({ status: "ok", subject_type: "platform", access_token: `pt_${mints}`, expires_in: 300 }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    const bearer = new Headers(init?.headers).get("authorization")?.replace(/^Bearer /, "") ?? "";
    const path = new URL(url).pathname;
    calls.push({ path, bearer });
    const code = refuse(bearer, path);
    if (code) {
      // "-" = GoFr auth middleware's code-less refusal of an expired bearer.
      const error = code === "-" ? { message: "your session has expired, please log in again" } : { code, message: "refused" };
      return new Response(JSON.stringify({ error }), {
        status: 401, headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const mgr = new PlatformTokenManager({
    credential: staticApiKey("rk_live_x"), baseUrl: "https://auth.test", fetch: fetchImpl,
    logger: NOOP_LOGGER, now: () => now,
  });
  const http = new HttpClient({ baseUrl: "https://auth.test", fetch: fetchImpl, platformTokens: mgr });
  return { http, mgr, mints: () => mints, calls, advance: (ms) => { now += ms; } };
}

test("platform bearer 401 unauthorized: one re-mint, retry with the NEW bearer succeeds", async () => {
  const h = harness((b) => (b === "pt_1" ? "unauthorized" : undefined));
  await h.mgr.getToken();
  h.advance(10_000);
  await h.http.request({ path: "/x" });
  assert.equal(h.mints(), 2);
  assert.deepEqual(h.calls.map((c) => c.bearer), ["pt_1", "pt_2"]);
});

test("platform bearer code-less 401 (GoFr middleware shape) is generic: one re-mint, retry succeeds", async () => {
  const h = harness((b) => (b === "pt_1" ? "-" : undefined));
  await h.mgr.getToken();
  h.advance(10_000);
  await h.http.request({ path: "/x" });
  assert.equal(h.mints(), 2);
  assert.deepEqual(h.calls.map((c) => c.bearer), ["pt_1", "pt_2"]);
});

test("platform bearer 401 persists after the retry: surfaces, exactly one retry", async () => {
  const h = harness(() => "unauthorized");
  await h.mgr.getToken();
  h.advance(10_000);
  await assert.rejects(() => h.http.request({ path: "/x" }), (e: unknown) => (e as { code?: string }).code === "unauthorized");
  assert.equal(h.calls.length, 2);
  assert.equal(h.mints(), 2);
});

test("401 x_user_token_invalid: no re-mint, no retry", async () => {
  const h = harness(() => "x_user_token_invalid");
  await h.mgr.getToken();
  h.advance(10_000);
  await assert.rejects(() => h.http.request({ path: "/x" }));
  assert.equal(h.mints(), 1);
  assert.equal(h.calls.length, 1);
});

test("401 platform_bearer_required: no retry", async () => {
  const h = harness(() => "platform_bearer_required");
  await h.mgr.getToken();
  h.advance(10_000);
  await assert.rejects(() => h.http.request({ path: "/x" }));
  assert.equal(h.mints(), 1);
  assert.equal(h.calls.length, 1);
});

test("refused token minted under 5 s ago: no re-mint", async () => {
  const h = harness(() => "unauthorized");
  await h.mgr.getToken();
  h.advance(4_000);
  await assert.rejects(() => h.http.request({ path: "/x" }));
  assert.equal(h.mints(), 1);
  assert.equal(h.calls.length, 1);
});

test("two concurrent calls refused with the same stale token: exactly ONE re-mint", async () => {
  const h = harness((b) => (b === "pt_1" ? "unauthorized" : undefined));
  await h.mgr.getToken();
  h.advance(10_000);
  await Promise.all([h.http.request({ path: "/a" }), h.http.request({ path: "/b" })]);
  assert.equal(h.mints(), 2);
  assert.equal(h.calls.filter((c) => c.bearer === "pt_2").length, 2);
});

test("a caller that sent an already-discarded token retries with the current one, no extra mint", async () => {
  const h = harness((b) => (b === "pt_1" ? "unauthorized" : undefined));
  await h.mgr.getToken();
  h.advance(10_000);
  await h.http.request({ path: "/a" }); // discards pt_1, mints pt_2
  assert.equal(await h.mgr.refreshAfterRefusal("pt_1"), "pt_2");
  assert.equal(h.mints(), 2);
});

test("a non-platform bearer refused: no re-mint", async () => {
  const h = harness(() => "unauthorized");
  await h.mgr.getToken();
  h.advance(10_000);
  await assert.rejects(() => h.http.request({ path: "/x", headers: { authorization: "Bearer someone-else" } }));
  assert.equal(h.mints(), 1);
  assert.equal(h.calls.length, 1);
  assert.equal(await h.mgr.refreshAfterRefusal("someone-else"), undefined);
});
