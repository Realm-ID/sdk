import { test } from "node:test";
import { strict as assert } from "node:assert";
import { HttpClient } from "./http.js";
import { PlatformTokenManager } from "./platform-token-manager.js";
import { staticApiKey } from "./credential.js";
import { NOOP_LOGGER } from "./logger.js";

// SPEC §4.0 step 4 (rule 4a, amended 2026-12-21): a call that sent the cached platform token and got
// 401 `invalid_bearer` (or a code-less 401) re-mints (collapsed) and retries ONCE; never on another code, never twice, never for a
// foreign bearer, never when the refused token is under 5 s old.

interface H {
  http: HttpClient;
  mgr: PlatformTokenManager;
  mints: () => number;
  calls: Array<{ method: string; path: string; bearer: string }>;
  advance: (ms: number) => void;
}

function harness(refuse: (bearer: string, path: string) => string | undefined): H {
  let mints = 0;
  let now = 1_700_000_000_000;
  const calls: Array<{ method: string; path: string; bearer: string }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/auth/token") && !new Headers(init?.headers).get("authorization")) {
      mints++;
      return new Response(
        JSON.stringify({ status: "ok", subject_type: "platform", access_token: `pt_${mints}`, expires_in: 300 }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    const bearer = new Headers(init?.headers).get("authorization")?.replace(/^Bearer /, "") ?? "";
    const path = new URL(url).pathname;
    calls.push({ method: init?.method ?? "GET", path, bearer });
    const code = refuse(bearer, path);
    if (code) {
      // "-" = GoFr auth middleware's code-less refusal of an expired bearer.
      // "code|message" states a message too: the message is never a signal (4a).
      const [c, m] = code.split("|");
      const error = code === "-" ? { message: "your session has expired, please log in again" } : { code: c, message: m ?? "refused" };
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

test("platform bearer 401 invalid_bearer: one re-mint, retry with the NEW bearer succeeds", async () => {
  const h = harness((b) => (b === "pt_1" ? "invalid_bearer" : undefined));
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
  const h = harness(() => "invalid_bearer");
  await h.mgr.getToken();
  h.advance(10_000);
  await assert.rejects(() => h.http.request({ path: "/x" }), (e: unknown) => (e as { httpStatus?: number }).httpStatus === 401);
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
  const h = harness(() => "invalid_bearer");
  await h.mgr.getToken();
  h.advance(4_000);
  await assert.rejects(() => h.http.request({ path: "/x" }));
  assert.equal(h.mints(), 1);
  assert.equal(h.calls.length, 1);
});

test("two concurrent calls refused with the same stale token: exactly ONE re-mint", async () => {
  const h = harness((b) => (b === "pt_1" ? "invalid_bearer" : undefined));
  await h.mgr.getToken();
  h.advance(10_000);
  await Promise.all([h.http.request({ path: "/a" }), h.http.request({ path: "/b" })]);
  assert.equal(h.mints(), 2);
  assert.equal(h.calls.filter((c) => c.bearer === "pt_2").length, 2);
});

test("a caller that sent an already-discarded token retries with the current one, no extra mint", async () => {
  const h = harness((b) => (b === "pt_1" ? "invalid_bearer" : undefined));
  await h.mgr.getToken();
  h.advance(10_000);
  await h.http.request({ path: "/a" }); // discards pt_1, mints pt_2
  assert.equal(await h.mgr.refreshAfterRefusal("pt_1"), "pt_2");
  assert.equal(h.mints(), 2);
});

test("a non-platform bearer refused: no re-mint", async () => {
  const h = harness(() => "invalid_bearer");
  await h.mgr.getToken();
  h.advance(10_000);
  await assert.rejects(() => h.http.request({ path: "/x", headers: { authorization: "Bearer someone-else" } }));
  assert.equal(h.mints(), 1);
  assert.equal(h.calls.length, 1);
  assert.equal(await h.mgr.refreshAfterRefusal("someone-else"), undefined);
});

// ---- rule 4a: the code decides, never the message --------------------------------------------

test("4a: 401 unauthorized with message 'invalid bearer' is NOT retried (the message is never read)", async () => {
  for (const msg of ["invalid bearer", "platform_token expired", "anything"]) {
    const h = harness(() => `unauthorized|${msg}`);
    await h.mgr.getToken();
    h.advance(10_000);
    await assert.rejects(() => h.http.request({ path: "/x" }));
    assert.equal(h.calls.length, 1, `'${msg}': requests reaching the server`);
    assert.equal(h.mints(), 1, `'${msg}': the cached platform token must not be discarded`);
  }
});

test("4a: invalid_bearer is retried ONCE on non-listed routes, a code-less 401 too", async () => {
  const routes: Array<[string, string]> = [
    ["GET", "/platforms/p1/roles"], ["GET", "/auth/sessions"], ["POST", "/auth/logout"],
    ["POST", "/auth/mfa/challenge"], ["POST", "/auth/otp/issue"], ["POST", "/auth/mfa/enroll"],
  ];
  for (const [method, path] of routes) {
    for (const code of ["invalid_bearer", "-"]) {
      const h = harness((b) => (b === "pt_1" ? code : undefined));
      await h.mgr.getToken();
      h.advance(10_000);
      await h.http.request({ method: method as "GET" | "POST", path, body: method === "GET" ? undefined : { a: 1 } });
      assert.equal(h.calls.length, 2, `${method} ${path} ${code}: requests`);
      assert.equal(h.mints(), 2, `${method} ${path} ${code}: mints`);
    }
  }
});

// ---- rule 4b: the 18 one-use-secret routes are sent exactly once ------------------------------

const RULE_4B: Array<[string, string]> = [
  ["POST", "/auth/login"], ["POST", "/auth/token"], ["POST", "/auth/token/partial"], ["POST", "/auth/refresh"],
  ["POST", "/auth/mfa/verify"], ["POST", "/auth/mfa/recovery"], ["POST", "/auth/otp/verify"],
  ["POST", "/auth/password/reset"], ["POST", "/auth/invitations/accept"], ["POST", "/auth/passkeys/register/finish"],
  ["POST", "/auth/device-authorizations/approve"], ["PUT", "/me/password"],
  ["POST", "/me/contacts/c1/proof/confirm"], ["DELETE", "/auth/mfa"], ["POST", "/tenants/t1/users/u1/mfa/confirm"],
  ["POST", "/auth/device-authorizations/deny"],
  ["POST", "/platforms/p1/signing-keys/split/k1/handshake/complete"], ["POST", "/platforms/p1/signing-keys/split/downgrade"],
];

test("4b: the list has the 18 rows of SPEC §4.0", () => {
  assert.equal(RULE_4B.length, 18);
});

test("4b: each listed route reaches the server exactly once whatever the 401 says (invalid_bearer included)", async () => {
  let examined = 0;
  for (const [method, path] of RULE_4B) {
    for (const code of ["invalid_bearer", "unauthorized|invalid code", "-", "bff_bearer_expired"]) {
      const h = harness(() => code);
      await h.mgr.getToken();
      h.advance(10_000);
      await assert.rejects(
        () => h.http.request({ method: method as "POST", path, query: { x: "1" }, body: { a: 1 } }),
        (e: unknown) => (e as { httpStatus?: number }).httpStatus === 401,
      );
      assert.equal(h.calls.length, 1, `${method} ${path} ${code}: requests reaching the server`);
      assert.equal(h.mints(), 1, `${method} ${path} ${code}: no re-mint on a 4b route`);
      examined++;
    }
  }
  assert.equal(examined, 18 * 4);
});

test("4b: a wrong MFA code (401 unauthorized 'invalid code') reaches the server once and comes back unchanged", async () => {
  for (const path of ["/auth/mfa/verify", "/auth/mfa/recovery"]) {
    const h = harness(() => "unauthorized|invalid code");
    await h.mgr.getToken();
    h.advance(10_000);
    await assert.rejects(
      () => h.http.request({ method: "POST", path, body: { code: "000000" } }),
      (e: unknown) => (e as { httpStatus?: number; message?: string }).httpStatus === 401
        && /invalid code/.test((e as Error).message),
    );
    assert.equal(h.calls.length, 1, path);
  }
});
