/**
 * RED tests for SPEC §3.4 (`@realm-id/web` 0.16.0): the generic non-2xx path fills `RealmError.details`
 * the same way the server SDKs do, plus the `tenant_mismatch` registration (§3.1 amendment, ruling A).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { Transport } from "./transport.js";
import { RealmError, classifyKeepingServerCode } from "./errors.js";
import type { ErrorCode } from "./errors.js";
import { errorDetails, parseErrorEnvelope } from "./envelope.js";
import { parseErrorEnvelope as sdkParseErrorEnvelope } from "@realm-id/sdk";

function transportAnswering(status: number, body: string): Transport {
  const fetchImpl = (async () => new Response(body, { status })) as typeof fetch;
  return new Transport({ baseUrl: "https://x.test", fetch: fetchImpl } as never);
}

async function fail(status: number, body: string, keepServerCode = false): Promise<RealmError> {
  try {
    await transportAnswering(status, body).request("POST", "/p", { keepServerCode });
  } catch (e) {
    assert.ok(e instanceof RealmError);
    return e;
  }
  assert.fail("expected a RealmError");
}

test("nested siblings land in details; envelope keys are never copied", async () => {
  const e = await fail(400, JSON.stringify({ error: { code: "x", message: "m", server_code: "y", tenant_id: "t" } }));
  assert.deepEqual(e.details, { server_code: "y", tenant_id: "t" });
});

test("a body-level sibling is swept too, and the parsed body stays on .body", async () => {
  const e = await fail(400, JSON.stringify({ error: { code: "x", message: "m" }, foo: 1 }));
  assert.equal(e.details?.foo, 1);
  assert.deepEqual(e.body, { error: { code: "x", message: "m" }, foo: 1 });
});

test("on a name clash the nested key wins", async () => {
  const e = await fail(400, JSON.stringify({ error: { code: "x", message: "m", k: "inner" }, k: "outer" }));
  assert.equal(e.details?.k, "inner");
});

test("an unregistered code is kept as details.server_code (put-if-absent)", async () => {
  const body = JSON.stringify({ error: { code: "zzz_unknown", message: "m" } });
  assert.equal((await fail(400, body, true)).details?.server_code, "zzz_unknown");
  const plain = await fail(400, body);
  assert.equal(plain.code, "bad_request");
  assert.equal(plain.details?.server_code, "zzz_unknown");
  const stated = await fail(400, JSON.stringify({ error: { code: "zzz", message: "m", server_code: "mine" } }), true);
  assert.equal(stated.details?.server_code, "mine");
});

test("a registered code is never duplicated into details", async () => {
  const e = await fail(401, JSON.stringify({ error: { code: "token_stale", message: "m" } }));
  assert.equal(e.code, "token_stale");
  assert.equal(e.details, undefined);
});

test("a non-JSON body leaves details undefined", async () => {
  assert.equal((await fail(502, "<html>bad gateway</html>")).details, undefined);
});

test("tenant_mismatch is a registered code: kept as code on a 400", async () => {
  const c: ErrorCode = "tenant_mismatch";
  const body = { error: { code: "tenant_mismatch", message: "m" } };
  assert.equal(classifyKeepingServerCode(400, body), c);
  const e = await fail(400, JSON.stringify(body), true);
  assert.equal(e.code, "tenant_mismatch");
  assert.equal(e.details, undefined, "registered, so no server_code duplicate");
});

test("PARITY: the sweep gives the same sibling details as @realm-id/sdk parseErrorEnvelope", () => {
  const bodies: unknown[] = [
    { error: { code: "x", message: "m", server_code: "y", tenant_id: "t" } },
    { error: { code: "x", message: "m" }, foo: 1 },
    { error: { code: "x", message: "m", k: "in" }, k: "out" },
    { error: { code: "mfa_required", message: "m", mfa_challenge_token: "c", methods: ["totp"] } },
    { error: "boom", code: "flat", extra: 1 },
    { error: "Unauthenticated" },
    { code: "top", message: "m", extra: 1 },
    "<html>", undefined, [], { error: {} },
  ];
  let n = 0;
  for (const b of bodies) {
    for (const s of [400, 412, 500]) {
      // `errorDetails` = the sdk's siblings + put-if-absent server_code for an unregistered wire code.
      const got = errorDetails(b, s);
      const want = sdkParseErrorEnvelope(b, s).details;
      const wire = parseErrorEnvelope(b, s).code;
      const expected = wire && !["mfa_required", "bad_request"].includes(wire) && !(want && "server_code" in want)
        ? { ...(want ?? {}), server_code: wire }
        : want;
      assert.deepEqual(got, expected, `drift on ${JSON.stringify(b)} @ ${s}`);
      n++;
    }
  }
  assert.ok(n >= 30, `only ${n} comparisons`);
});
