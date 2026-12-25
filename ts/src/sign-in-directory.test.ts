import { inspect } from "node:util";
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { createMemorySessionStore } from "./session-store.js";
import { createRealm } from "./realm.js";
import { rotatedRefreshToken } from "./session-lock.js";
import { isPlatformMint } from "./auth-mint-helpers.test.js";
import { DirectorySignInRequiredError, LoginMintError, RealmError, isKnownCode } from "./index.js";

interface Seen { method: string; url: string; body?: Record<string, unknown> }

function realmWith(handler: (url: URL, seen: Seen) => Response | undefined) {
  const seen: Seen[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    if (isPlatformMint(url, init)) {
      return json(200, { status: "ok", subject_type: "platform", access_token: "pt", expires_in: 300 });
    }
    const s: Seen = { method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(init.body as string) : undefined };
    seen.push(s);
    return handler(new URL(url), s) ?? json(404, {});
  }) as typeof globalThis.fetch;
  const realm = createRealm({ sessionStore: createMemorySessionStore(), realmId: "r-1", apiKey: "rk_live_x", baseUrl: "https://auth.test", fetch });
  return { realm, seen };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const STATE = {
  available: ["company", "google", "microsoft"],
  domains: [
    { domain: "globex.example", checked: true, accounts: "microsoft", directory_id: "7f3c", since: "x", people: 15, ready: -1, with_password: 3, to_clear: 1, people_only_here: 15 },
    { domain: "de.globex.example", checked: true, ended: { at: "x", side: "platform", from: "google" } },
    { domain: "fr.globex.example", checked: false },
  ],
  members: { ready: 9, other_account: 3, not_known: -1, outside_address: 22, no_address: 1, exceptions: 1 },
};

const serverError = (e: unknown) => e instanceof RealmError && e.code === "server_error";

test("SPEC18_calls: the four calls, their paths and bodies, -1 kept, absent numbers absent", async () => {
  let answer: () => Response = () => json(200, STATE);
  const { realm, seen } = realmWith(() => answer());
  const s = realm.tenants.signIn;
  const got = await s.domains("t 1");
  assert.deepEqual(got.domains[0], STATE.domains[0]);
  assert.deepEqual(got.members, STATE.members);
  assert.equal(got.firebase_sign_in, undefined);
  answer = () => json(200, { ...STATE, firebase_sign_in: true });
  assert.equal((await s.domains("t 1")).firebase_sign_in, true);
  answer = () => json(200, STATE);
  seen.length -= 1;
  assert.equal(got.domains[0]!.ready, -1);
  assert.equal(got.domains[0]!.accounts, "microsoft");
  assert.equal("accounts" in got.domains[1]!, false);
  assert.equal("people" in got.domains[1]!, false);
  assert.deepEqual(got.domains[1]!.ended, { at: "x", side: "platform", from: "google" });
  assert.equal(got.members?.not_known, -1);
  await s.setDomain("t1", "globex.example", { accounts: "google" });
  await s.setDomain("t1", "globex.example", { accounts: "microsoft", directoryId: "7f3c" });
  answer = () => json(200, { available: [], domains: [], owner_notified: false });
  const removed = await s.removeChoice("t1", "globex.example");
  assert.equal(removed.owner_notified, false);
  assert.equal("members" in removed, false);
  assert.deepEqual(seen.map((x) => [x.method, new URL(x.url).pathname, x.body]), [
    ["GET", "/tenants/t%201/sign-in/domains", undefined],
    ["PUT", "/tenants/t1/sign-in/domains/globex.example", { accounts: "google" }],
    ["PUT", "/tenants/t1/sign-in/domains/globex.example", { accounts: "microsoft", directory_id: "7f3c" }],
    ["DELETE", "/tenants/t1/sign-in/domains/globex.example", undefined],
  ]);
  answer = () => json(409, { error: { code: "directory_not_available", message: "m", reason: "directory_moved" } });
  await assert.rejects(() => s.setDomain("t1", "globex.example", { accounts: "microsoft", directoryId: "old" }), (e: unknown) => {
    assert.ok(e instanceof RealmError);
    assert.equal(e.code, "directory_not_available");
    assert.equal(e.details?.reason, "directory_moved");
    return true;
  });
});

test("SPEC18_calls: an answer that is wrapped or lacks a list is an error, never \"nothing is chosen\"", async () => {
  for (const wire of [{ data: STATE }, { domains: [] }, { available: [] }]) {
    const { realm } = realmWith(() => json(200, wire));
    await assert.rejects(() => realm.tenants.signIn.domains("t1"), serverError);
    await assert.rejects(() => realm.tenants.signIn.preview("t1", "globex.example", "google"), serverError);
  }
});

test("SPEC18_calls: the preview, with a choice and with none", async () => {
  const full = { domain: "globex.example", accounts: "microsoft", directory_id: "91ab", people: 15, ready: 3, with_password: 12, to_clear: -1, shut_out_elsewhere: -1, locks_you_out: true, reason: "locks_you_out" };
  let answer: () => Response = () => json(200, full);
  const { realm, seen } = realmWith(() => answer());
  const s = realm.tenants.signIn;
  assert.deepEqual(await s.preview("t1", "globex.example", "microsoft"), full);
  answer = () => json(200, { domain: "globex.example", people: 15, shut_out_elsewhere: 15 });
  const none = await s.preview("t1", "globex.example", "none");
  assert.equal("ready" in none, false);
  assert.equal(none.shut_out_elsewhere, 15);
  assert.deepEqual(seen.map((x) => [x.method, new URL(x.url).pathname + new URL(x.url).search]), [
    ["GET", "/tenants/t1/sign-in/domains/globex.example/preview?accounts=microsoft"],
    ["GET", "/tenants/t1/sign-in/domains/globex.example/preview?accounts=none"],
  ]);
});

test("SPEC18_calls: the platform clears the owner's old link", async () => {
  let answer: () => Response = () => json(200, { status: "cleared", providers: ["microsoft"], owner_notified: false });
  const { realm, seen } = realmWith(() => answer());
  const s = realm.tenants.signIn;
  assert.deepEqual(await s.clearOwnerLink("t 1"), { status: "cleared", providers: ["microsoft"], owner_notified: false });
  assert.equal(seen[0]!.method, "POST");
  assert.match(seen[0]!.url, /\/tenants\/t%201\/sign-in\/owner-link\/clear$/);
  assert.equal(seen[0]!.body, undefined);
  answer = () => json(200, { status: "nothing_to_clear" });
  assert.deepEqual(await s.clearOwnerLink("t1"), { status: "nothing_to_clear" });
  answer = () => json(409, { error: { code: "owner_link_not_clearable", message: "m", reason: "rule_is_on" } });
  await assert.rejects(() => s.clearOwnerLink("t1"), (e: unknown) => {
    assert.ok(e instanceof RealmError);
    assert.equal(e.code, "owner_link_not_clearable");
    assert.equal(e.details?.reason, "rule_is_on");
    return true;
  });
});

test("SPEC18_calls: exceptions, lists of names, one person", async () => {
  const { realm, seen } = realmWith((url, s) => {
    if (url.pathname.endsWith("/exceptions")) {
      return s.method === "POST"
        ? json(200, { user_id: "u2", other_ways: [] })
        : json(200, { items: [{ user_id: "u1", other_ways: null }], next_cursor: null });
    }
    if (url.pathname.endsWith("/exceptions/u2")) return json(200, { status: "removed" });
    const show = url.searchParams.get("show");
    if (show === "to_clear") return json(200, { items: [{ user_id: "u1", contact_id: "c1", account: "not_known" }], next_cursor: null });
    if (show === "other_ways") return json(200, { items: [{ user_id: "u4", why: "no_choice", domain: "de.globex.example" }], next_cursor: null });
    if (show === "shut_out") return json(200, { items: [{ user_id: "u5", address: "dana@de.globex.example" }], next_cursor: null });
    if (url.searchParams.get("user_id") === "u1") return json(200, { items: [{ user_id: "u1", standing: "ready", covered: true }], next_cursor: null });
    return json(200, { items: [], next_cursor: null });
  });
  const s = realm.tenants.signIn;
  assert.equal((await s.exceptions("t1").page()).items[0]!.other_ways, null);
  assert.deepEqual((await s.addException("t1", "u2")).other_ways, []);
  assert.deepEqual(seen[1]!.body, { user_id: "u2" });
  assert.equal((await s.removeException("t1", "u2")).status, "removed");
  assert.equal((await s.membersToClear("t1").page()).items[0]!.contact_id, "c1");
  await s.membersToClear("t1", { domain: "de.globex.example" }).page();
  await s.membersWithOtherWays("t1", { domain: "de.globex.example" }).page();
  assert.equal((await s.membersWithOtherWays("t1").page()).items[0]!.why, "no_choice");
  assert.equal((await s.membersShutOut("t1", "globex.example", "none").page()).items[0]!.address, "dana@de.globex.example");
  assert.equal((await s.member("t1", "u1"))?.covered, true);
  assert.equal(await s.member("t1", "u9"), undefined);
  const queries = seen.filter((x) => x.url.includes("directory-members")).map((x) => {
    const q = new URL(x.url).searchParams;
    q.delete("limit");
    q.sort();
    return q.toString();
  });
  assert.deepEqual(queries, ["show=to_clear", "domain=de.globex.example&show=to_clear", "domain=de.globex.example&show=other_ways", "show=other_ways",
    "accounts=none&domain=globex.example&show=shut_out", "user_id=u1", "user_id=u9"]);
});

test("SPEC18_calls: an invitation of a role that waits", async () => {
  const { realm } = realmWith(() => json(200, { id: "u1", identifier: "dana@globex.example", status: "pending", expires_at: 0, joins_by_domain: true, domain: "globex.example" }));
  const got = await realm.tenants.invitations.create("t1", { identifier: "dana@globex.example" });
  const joins: boolean | undefined = got.joins_by_domain;
  const domain: string | undefined = got.domain;
  assert.deepEqual([joins, domain, got.expires_at], [true, "globex.example", 0]);
});

test("SPEC18_refusal: the codes are registered, the ones of the dropped calls are not", () => {
  for (const code of ["directory_sign_in_required", "directory_not_available", "directory_lookup_failed", "invalid_accounts", "sign_in_choice_set", "admin_organization", "invalid_show", "request_changed", "directory_address_restricted", "owner_link_not_clearable", "joins_by_domain", "not_signed_in_yet", "owner_changed"]) {
    assert.ok(isKnownCode(code), code);
  }
  for (const code of ["directory_changed", "directory_already_named", "directory_not_found", "domain_not_includable", "domain_required"]) {
    assert.equal(isKnownCode(code), false, code);
  }
});

test("SPEC18_refusal: a status write on a role that waits, and a transfer beside another change, keep their code", async () => {
  const { realm } = realmWith((url) =>
    json(409, { error: { code: url.pathname.endsWith("/status") ? "not_signed_in_yet" : "owner_changed", message: "m" } }));
  const code = (want: string) => (e: unknown) => e instanceof RealmError && e.code === want;
  await assert.rejects(realm.tenants.users.updateStatus("t1", "u1", "suspended"), code("not_signed_in_yet"));
  await assert.rejects(realm.tenants.transferOwner("t1", "u2"), code("owner_changed"));
});

test("SPEC18_refusal: typed with its fields, with and without a provider", async () => {
  for (const provider of ["microsoft", undefined]) {
    const { realm } = realmWith(() => json(403, { error: { code: "directory_sign_in_required", message: "m", tenant_id: "t1", provider, domain: "globex.example" } }));
    await assert.rejects(() => realm.tenants.signIn.domains("t1"), (e: unknown) => {
      assert.ok(e instanceof DirectorySignInRequiredError && e instanceof RealmError);
      assert.equal(e.code, "directory_sign_in_required");
      assert.deepEqual([e.tenantId, e.provider, e.domain], ["t1", provider, "globex.example"]);
      return true;
    });
  }
});

test("SPEC18_refusal: the sign-in of a person's only organization throws the typed error, session kept on it", async () => {
  const { realm } = realmWith((url) =>
    url.pathname === "/auth/login"
      ? json(200, { refresh_token: "r", expires_in: 900, user: { id: "u1" }, tenants: [{ tenant_id: "t1", role: "member", directory_sign_in_required: true }] })
      : json(403, { error: { code: "directory_sign_in_required", message: "m", tenant_id: "t1", domain: "globex.example" } }));
  await assert.rejects(() => realm.auth.login({ method: "google", providerToken: "x" }), (e: unknown) => {
    assert.ok(e instanceof DirectorySignInRequiredError, String(e));
    assert.equal(e.tenantId, "t1");
    assert.equal(e.session?.refreshToken, "r");
    return true;
  });
});

test("SPEC18_refusal: a refused mint after MFA still hands the rotated refresh token on", () => {
  const e = new DirectorySignInRequiredError({ message: "m" });
  e.session = { refreshToken: "r2" } as never;
  assert.equal(rotatedRefreshToken(undefined, e), "r2");
});

test("SPEC18_refusal: the typed error never prints or serialises a token", () => {
  const e = new DirectorySignInRequiredError({ message: "m", details: { tenant_id: "t1" } });
  e.session = { refreshToken: "REFRESH-SECRET", accessToken: "ACCESS-SECRET" } as never;
  assert.match(JSON.stringify(e.session), /REFRESH-SECRET/);
  for (const printed of [JSON.stringify(e), inspect(e, { depth: 8 }), String(e), e.message, String(e.cause), JSON.stringify({ ...e })]) {
    assert.doesNotMatch(printed, /SECRET/);
  }
});

test("SPEC18_refusal: the error that carries the session never prints or serialises a token", () => {
  const session = { refreshToken: "REFRESH-SECRET", accessToken: "ACCESS-SECRET" };
  const e = new LoginMintError(session, "t1", new RealmError({ code: "forbidden", message: "m" }));
  assert.equal(e.session, session);
  assert.equal(e.tenantId, "t1");
  for (const printed of [JSON.stringify(e), inspect(e, { depth: 8, showHidden: true }), String(e), e.message, String(e.cause), JSON.stringify({ ...e })]) {
    assert.doesNotMatch(printed, /SECRET/);
  }
});

test("SPEC18_refusal: typed also from a stored refresh outcome", async () => {
  const { realm, seen } = realmWith(() => json(403, { error: { code: "directory_sign_in_required", message: "m", tenant_id: "t1", provider: "microsoft", domain: "globex.example" } }));
  for (let i = 0; i < 2; i++) {
    await assert.rejects(() => realm.auth.token({ refreshToken: "rt", tenantId: "t1" }), (e: unknown) => {
      assert.ok(e instanceof DirectorySignInRequiredError, `call ${i}: ${String(e)}`);
      assert.equal(e.domain, "globex.example");
      return true;
    });
  }
  assert.equal(seen.filter((x) => x.url.endsWith("/auth/token")).length, 1, "the second answer must come from the stored outcome");
});

test("SPEC18_marks: the sign-in answer's marks and not_opened", async () => {
  const { realm } = realmWith(() => json(200, {
    refresh_token: "r", expires_in: 900, user: { id: "u1" },
    tenants: [
      { tenant_id: "t1", role: "member", directory_sign_in_required: true, directory: { provider: "microsoft", domain: "globex.example" } },
      { tenant_id: "t2", role: "member" },
      { tenant_id: "t4", role: "member", directory_sign_in_required: true, directory: { domain: "globex.example" } },
    ],
    not_opened: [{ tenant_id: "t3", display_name: "Initech", code: "contact_admin_required" }],
  }));
  const out = await realm.auth.login({ method: "google", providerToken: "x" });
  assert.equal(out.tenants[0]!.directorySignInRequired, true);
  assert.deepEqual(out.tenants[0]!.directory, { provider: "microsoft", domain: "globex.example" });
  assert.equal("directorySignInRequired" in out.tenants[1]!, false);
  assert.deepEqual(out.tenants[2]!.directory, { domain: "globex.example" });
  assert.deepEqual(out.notOpened, [{ tenantId: "t3", displayName: "Initech", code: "contact_admin_required" }]);
});

test("SPEC18_calls: the preview's other_ways, and the names after a choice not made yet", async () => {
  let preview: unknown = { domain: "globex.example", accounts: "google", people: 15, shut_out_elsewhere: 0, other_ways: 9 };
  const row = { user_id: "u1", name: "Hans", address: "hans@globex.example", with_password: true, exception: true };
  const { realm, seen } = realmWith((url) =>
    url.pathname.endsWith("/preview") ? json(200, preview)
      : json(200, { items: url.searchParams.get("show") === "not_ready" ? [row] : [], next_cursor: null }));
  const s = realm.tenants.signIn;
  assert.equal((await s.preview("t1", "globex.example", "google")).other_ways, 9);
  preview = { domain: "globex.example", people: 15, shut_out_elsewhere: 0 };
  assert.equal((await s.preview("t1", "globex.example", "none")).other_ways, undefined);
  assert.deepEqual((await s.membersNotReady("t1", "globex.example").page()).items, [row]);
  await s.membersNotReady("t1", "globex.example", { accounts: "google" }).page();
  await s.membersToClear("t1", { domain: "globex.example", accounts: "google" }).page();
  await s.membersWithOtherWays("t1", { domain: "globex.example", accounts: "google" }).page();
  const queries = seen.filter((x) => x.url.includes("directory-members")).map((x) => {
    const q = new URL(x.url).searchParams;
    q.delete("limit");
    q.sort();
    return q.toString();
  });
  assert.deepEqual(queries, ["domain=globex.example&show=not_ready", "accounts=google&domain=globex.example&show=not_ready",
    "accounts=google&domain=globex.example&show=to_clear", "accounts=google&domain=globex.example&show=other_ways"]);
});
