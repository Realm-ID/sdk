import { test } from "node:test";
import { strict as assert } from "node:assert";
import { RealmError, isKnownCode } from "./errors.js";
import * as sdk from "./index.js";
import { createSplitRealm } from "./split.js";
import { FakeIssuer, jsonReply, MemShares, SplitKey, TEST_REALM, fromB64u, userClaims, verifyRS256 } from "./split-testutil.test.js";

// SPEC §17 (issuer ADR-057 § Amendment 2026-12-23): customer workload links and sign-in.

const GITHUB = "https://token.actions.githubusercontent.com";
const GRANT = "urn:ietf:params:oauth:grant-type:token-exchange";
const SUBJECT = "header.workload-identity-secret.sig";
const LINK = "11111111-2222-3333-4444-555555555555";

const catching = async (p: Promise<unknown>): Promise<unknown> => p.then(() => undefined, (e) => e);

function asRealmError(e: unknown): RealmError {
  assert.ok(e instanceof RealmError, `not a RealmError: ${String(e)}`);
  return e;
}

const minted = () => jsonReply(200, { status: "ok", subject_type: "service", access_token: "wt", expires_in: 900 });
const refusal = (status: number, code?: string, extra: Record<string, unknown> = {}) =>
  jsonReply(status, { error: { ...(code ? { code } : {}), message: "refused", ...extra } });

/** The requests the method itself made: everything but the platform mint. */
const exchanges = (f: FakeIssuer) => f.seen.filter((r) => r.body?.grant_type !== "platform_api_key");

test("SPEC17_1_target: create sends target in wire spelling, and no target key when none was given", async () => {
  const f = new FakeIssuer();
  f.on("/platforms/r1/federation-bindings", () => jsonReply(201, { id: LINK, status: "active" }));
  const r = f.realm();
  await r.federationBindings.create({
    issuer: GITHUB, matchClaims: { repository_id: "1" },
    target: { kind: "service_account", tenantId: "t1", userId: "u1" },
  });
  await r.federationBindings.create({ issuer: GITHUB, matchClaims: { repository_id: "1" } });
  const sent = f.reqs("/platforms/r1/federation-bindings");
  assert.deepEqual(sent[0]!.body?.target, { kind: "service_account", tenant_id: "t1", user_id: "u1" });
  assert.equal("target" in sent[1]!.body!, false);
});

test("SPEC17_1_target: a listed row decodes target and re-encodes it", async () => {
  const target = { kind: "service_account", tenant_id: "t1", user_id: "u1" } as const;
  const f = new FakeIssuer();
  f.on("/platforms/r1/federation-bindings", () => jsonReply(200, { items: [{ id: LINK, target }], next_cursor: null }));
  const page = await f.realm().federationBindings.list().page();
  const row: sdk.FederationBinding = page.items[0]!;
  assert.equal(row.target?.tenant_id, "t1");
  assert.deepEqual(JSON.parse(JSON.stringify(row)).target, target);
});

test("SPEC17_2_org_links: list pages the organization's path with has_more and the actor", async () => {
  const f = new FakeIssuer();
  f.on("/tenants/t1/federation-bindings", () => jsonReply(200, { items: [{ id: LINK }], next_cursor: "c2", has_more: true }));
  const r = f.realm().withUserToken("person-jwt");
  const page = await r.tenants.federationBindings.list("t1", { limit: 1 }).page();
  assert.equal(page.hasMore, true);
  assert.equal(page.items[0]!.id, LINK);
  const req = f.reqs("/tenants/t1/federation-bindings")[0]!;
  assert.equal(req.method, "GET");
  assert.equal(req.userToken, "person-jwt");
  assert.equal(typeof sdk.TenantFederationBindingsClient, "function");
  // A server that states has_more:false beside a cursor has said stop.
  f.on("/tenants/t1/federation-bindings", () => jsonReply(200, { items: [], next_cursor: "c3", has_more: false }));
  const last = await r.tenants.federationBindings.list("t1").page();
  assert.equal(last.hasMore, false);
  assert.equal(last.nextCursor, "c3");
});

test("SPEC17_2_org_links: revoke DELETEs the organization's path, and a 412 keeps its challenge", async () => {
  const f = new FakeIssuer();
  let n = 0;
  f.on(`/tenants/t1/federation-bindings/${LINK}`, () =>
    n++ === 0
      ? refusal(412, "mfa_required", { mfa_challenge_token: "ch", methods: ["totp"] })
      : jsonReply(200, { status: "revoked", id: LINK }));
  const r = f.realm().withUserToken("person-jwt");
  const err = asRealmError(await catching(r.tenants.federationBindings.revoke("t1", LINK)));
  assert.equal(err.code, "mfa_required");
  assert.deepEqual(err.mfaChallenge(), { mfaChallengeToken: "ch", methods: ["totp"] });
  assert.equal(n, 1, "the SDK must not run the step-up loop itself");
  const out = await r.tenants.federationBindings.revoke("t1", LINK);
  assert.equal(out.status, "revoked");
  const req = f.reqs(`/tenants/t1/federation-bindings/${LINK}`)[0]!;
  assert.equal(req.method, "DELETE");
  assert.equal(req.userToken, "person-jwt");
});

test("SPEC17_2_org_links: without an actor both calls are sent and the issuer's 403 reaches the caller", async () => {
  const f = new FakeIssuer();
  f.on("/tenants/t1/federation-bindings", () => refusal(403, "actor_required"));
  f.on(`/tenants/t1/federation-bindings/${LINK}`, () => refusal(403, "actor_required"));
  const r = f.realm();
  for (const call of [
    () => r.tenants.federationBindings.list("t1").page(),
    () => r.tenants.federationBindings.revoke("t1", LINK),
  ]) {
    const err = asRealmError(await catching(call()));
    assert.equal(err.code, "actor_required");
    assert.equal(err.httpStatus, 403);
  }
  assert.equal(exchanges(f).length, 2);
});

test("SPEC17_4_exchange: neither the identity token nor the minted token is logged", async () => {
  const f = new FakeIssuer();
  f.on("/auth/token", minted);
  const lines: string[] = [];
  const log = (msg: string, meta?: Record<string, unknown>) => { lines.push(`${msg} ${JSON.stringify(meta ?? {})}`); };
  const r = f.realm((c) => { c.logger = { debug: log, info: log, warn: log, error: log }; });
  await r.auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK });
  const all = lines.join("\n");
  assert.ok(all.includes('"/auth/token"'), `the exchange was not logged, so this proves nothing: ${all}`);
  assert.equal(all.includes(SUBJECT), false, "identity token logged");
  assert.equal(all.includes('"wt"'), false, "minted token logged");
  assert.equal(/\bwt\b/.test(all), false, "minted token logged");
});

for (const [name, req, serverCode] of [
  ["empty link id", { subjectToken: SUBJECT, bindingId: "" }, "missing_binding_id"],
  ["absent link id", { subjectToken: SUBJECT }, "missing_binding_id"],
  ["both empty, link id checked first", { subjectToken: "", bindingId: "" }, "missing_binding_id"],
  ["empty subject token", { subjectToken: "", bindingId: LINK }, "missing_subject_token"],
] as const) {
  test(`SPEC17_4_missing_link_id: ${name} is refused before anything is sent`, async () => {
    const f = new FakeIssuer();
    const err = asRealmError(await catching(f.realm().auth.workloadLogin(req as { subjectToken: string; bindingId: string })));
    assert.equal(err.code, "bad_request");
    assert.equal(err.httpStatus, 400);
    assert.equal(err.details?.["server_code"], serverCode);
    assert.equal(f.seen.length, 0, "the platform mint included");
  });
}

test("SPEC17_4_exchange: the exact body goes to /auth/token, and the answer has no refresh token", async () => {
  const f = new FakeIssuer();
  f.on("/auth/token", minted);
  const out = await f.realm().auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK, onBehalfOfIp: "203.0.113.7" });
  assert.deepEqual(out, { accessToken: "wt", expiresIn: 900, idleTtl: undefined, subjectType: "service" });
  const sent = exchanges(f);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.path, "/auth/token");
  assert.equal(sent[0]!.auth, "Bearer ptok");
  assert.equal(sent[0]!.userToken, "");
  assert.deepEqual(sent[0]!.body, {
    grant_type: GRANT,
    subject_token: SUBJECT,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    binding_id: LINK,
    platform_id: "r1",
  });
});

test("SPEC17_4_exchange: onBehalfOfIp rides in X-On-Behalf-Of-IP", async () => {
  const f = new FakeIssuer();
  const ips: Array<string | null> = [];
  f.on("/auth/token", minted);
  const inner = f.fetch;
  const fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    ips.push(new Headers(init?.headers).get("x-on-behalf-of-ip"));
    return inner(i, init);
  }) as typeof f.fetch;
  await f.realm((c) => { c.fetch = fetch; }).auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK, onBehalfOfIp: "203.0.113.7" });
  assert.equal(ips.at(-1), "203.0.113.7");
});

test("SPEC17_4_split: a split handle calls /auth/token/partial and returns a finished token", async () => {
  const k = await SplitKey.make("split-1");
  const f = new FakeIssuer();
  const claims = userClaims(f.issuer);
  f.on("/auth/token/partial", async () => jsonReply(200, { ...(await k.partialAnswer(claims)), subject_type: "service" }));
  f.on("/auth/token", () => refusal(409, "split_signing_required"));
  const realm = createSplitRealm({ ...f.cfg(), shareSource: new MemShares(k.bundle(TEST_REALM)) });
  const out = await realm.auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK });
  const parts = out.accessToken.split(".");
  assert.ok(await verifyRS256(k.n, k.e, `${parts[0]}.${parts[1]}`, fromB64u(parts[2]!)));
  assert.equal(out.subjectType, "service");
  const sent = exchanges(f);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.path, "/auth/token/partial");
  assert.equal(sent[0]!.body?.binding_id, LINK);
});

// The clock moves past the 5s floor under which a platform token is never re-minted, so only the
// never-resent list keeps the identity token from being sent twice (SPEC §4.0 rule 4b).
for (const path of ["/auth/token", "/auth/token/partial"] as const) {
  for (const [status, code] of [
    [401, "invalid_bearer"], [401, undefined], [401, "binding_refused"], [409, "assertion_replayed"],
  ] as const) {
    test(`SPEC17_4_once: ${path} ${status} ${code ?? "code-less"} reaches the server once and the caller unchanged`, async (t) => {
      const f = new FakeIssuer();
      f.on(path, () => refusal(status, code));
      f.on("/platforms/r1/federation-bindings", () => jsonReply(200, { items: [] }));
      let now = Date.now();
      t.mock.method(Date, "now", () => now);
      const realm = path === "/auth/token"
        ? f.realm()
        : createSplitRealm({ ...f.cfg(), shareSource: new MemShares((await SplitKey.make("split-1")).bundle(TEST_REALM)) });
      await realm.federationBindings.list().page(); // mints the platform token
      now += 10_000;
      const err = asRealmError(await catching(realm.auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK })));
      assert.equal(f.reqs(path).filter((r) => r.body?.grant_type === GRANT).length, 1);
      assert.equal(f.seen.filter((r) => r.body?.grant_type === "platform_api_key").length, 1, "one mint");
      assert.equal(err.httpStatus, status);
      assert.equal(err.message, "refused");
      assert.equal(JSON.stringify(err.details ?? {}).includes(SUBJECT), false);
    });
  }
}

for (const code of ["invalid_bearer", "platform_bearer_required", "bff_bearer_invalid_tenant", "binding_requires_repository_ids"]) {
  test(`SPEC17_4_whose_fault: ${code} arrives as unauthorized with the name in details.server_code`, async () => {
    const f = new FakeIssuer();
    f.on("/auth/token", () => refusal(401, code));
    const err = asRealmError(await catching(f.realm().auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK })));
    assert.equal(err.code, "unauthorized");
    assert.equal(err.details?.["server_code"], code);
  });
}

for (const [name, answer, serverCode] of [
  ["a platform key refused as invalid_credentials", () => refusal(401, "invalid_credentials"), "invalid_credentials"],
  ["a bare unauthorized from the platform mint", () => refusal(401, "unauthorized"), "platform_token_unavailable"],
  ["a code-less 401 from the platform mint", () => refusal(401), "platform_token_unavailable"],
] as const) {
  test(`SPEC17_4_whose_fault: ${name}`, async () => {
    const f = new FakeIssuer();
    f.override = () => answer();
    const err = asRealmError(await catching(f.realm().auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK })));
    assert.equal(err.code, "unauthorized");
    assert.equal(err.details?.["server_code"], serverCode);
    assert.equal(exchanges(f).length, 0, "the identity token was never sent");
  });
}

for (const [status, code] of [
  [410, "realm_suspended"], [403, "user_suspended"], [403, "tenant_disabled"], [429, "rate_limited"],
] as const) {
  test(`SPEC17_4_whose_fault: the platform mint's registered ${code} arrives on code`, async () => {
    const f = new FakeIssuer();
    f.override = () => refusal(status, code);
    const err = asRealmError(await catching(f.realm().auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK })));
    assert.equal(err.code, code);
    assert.equal(err.httpStatus, status);
    assert.equal(err.details?.["server_code"], undefined);
  });
}

test("SPEC17_4_whose_fault: a bare unauthorized from the exchange has no server_code", async () => {
  const f = new FakeIssuer();
  f.on("/auth/token", () => refusal(401, "unauthorized"));
  const err = asRealmError(await catching(f.realm().auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK })));
  assert.equal(err.code, "unauthorized");
  assert.equal(err.details?.["server_code"], undefined);
});

test("SPEC17_5_confirm_links: 409 carries active_links and the query is sent only when confirmed", async () => {
  const queries: string[] = [];
  const f = new FakeIssuer();
  f.on("/tenants/t1/users/u1/role", () => refusal(409, "service_account_has_links", { active_links: 2 }));
  const inner = f.fetch;
  const fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(i));
    if (u.pathname.endsWith("/role")) queries.push(u.search);
    return inner(i, init);
  }) as typeof f.fetch;
  const r = f.realm((c) => { c.fetch = fetch; });
  const err = asRealmError(await catching(r.tenants.updateUserRole("t1", "u1", "admin")));
  assert.equal(err.code, "service_account_has_links");
  assert.equal(err.details?.["active_links"], 2);
  await catching(r.tenants.updateUserRole("t1", "u1", "admin", { confirmLinks: false }));
  await catching(r.tenants.updateUserRole("t1", "u1", "admin", { confirmLinks: true }));
  assert.deepEqual(queries, ["", "", "?confirm_links=true"]);
});

test("SPEC17_6_codes: the four codes land on code", async () => {
  for (const [status, code] of [
    [401, "binding_refused"], [403, "binding_owner_only"], [403, "binding_managers_only"], [409, "service_account_has_links"],
  ] as const) {
    assert.equal(isKnownCode(code), true, code);
    const f = new FakeIssuer();
    f.on("/auth/token", () => refusal(status, code));
    const err = asRealmError(await catching(f.realm().auth.workloadLogin({ subjectToken: SUBJECT, bindingId: LINK })));
    assert.equal(err.code, code);
    assert.equal(err.details?.["server_code"], undefined);
  }
});
