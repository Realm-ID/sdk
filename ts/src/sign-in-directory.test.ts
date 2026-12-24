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
  items: [{ id: "d1", provider: "microsoft", directory_id: "7f3c", domain: "globex.example", added_at: "x", added_by: { id: "u1", name: "Priya" } }],
  yours: { can_add: false, reason: "already_named" },
  accepted_domains: [],
  members: { ready: 9, other_account: 3, not_known: -1, outside_address: 4, no_address: 1, exceptions: 1 },
  domains: [{ domain: "de.globex.example", checked: false, people_only_here: 3 }],
};

test("SPEC18_calls: a checked domain is included; -1 and absence stay visible", async () => {
  const waiting = { people: -1, ready: -1, with_password: -1, to_clear: -1, locks_you_out: true };
  let answer = () => json(200, { items: [], accepted_domains: [], domains: [
    { domain: "de.globex.example", checked: true, included: false, people_only_here: 15, waiting },
    { domain: "fr.globex.example", checked: false, people_only_here: 3 },
  ] });
  const { realm, seen } = realmWith(() => answer());
  const s = realm.tenants.signIn;
  const got = await s.includeDomain("t1", "d 1", "de.globex.example");
  assert.equal(seen[0]!.method, "POST");
  assert.match(seen[0]!.url, /\/tenants\/t1\/sign-in\/directories\/d%201\/domains$/);
  assert.deepEqual(seen[0]!.body, { domain: "de.globex.example" });
  assert.equal(got.domains![0]!.included, false);
  assert.deepEqual(got.domains![0]!.waiting, waiting);
  assert.equal("included" in got.domains![1]!, false);
  assert.equal("waiting" in got.domains![1]!, false);
  await s.addDirectory("t1", { provider: "microsoft", directoryId: "7f3c", includeDomains: [] });
  assert.deepEqual(seen[1]!.body, { provider: "microsoft", directory_id: "7f3c" });
  await s.addDirectory("t1", { provider: "microsoft", directoryId: "7f3c", includeDomains: ["de.globex.example"] });
  assert.deepEqual(seen[2]!.body, { provider: "microsoft", directory_id: "7f3c", include_domains: ["de.globex.example"] });
  answer = () => json(409, { error: { code: "domain_not_includable", message: "m", domain: "de.globex.example", reason: "rule_is_off" } });
  await assert.rejects(() => s.includeDomain("t1", "d1", "de.globex.example"), (e: unknown) => {
    assert.ok(e instanceof RealmError);
    assert.equal(e.code, "domain_not_includable");
    assert.deepEqual([e.details?.domain, e.details?.reason], ["de.globex.example", "rule_is_off"]);
    return true;
  });
  for (const code of ["domain_not_includable", "domain_required", "directory_not_found"]) assert.ok(isKnownCode(code), code);
});

test("SPEC18_calls: the platform clears the owner's old link", async () => {
  let answer: () => Response = () => json(200, { status: "cleared", provider: "microsoft", owner_notified: false });
  const { realm, seen } = realmWith(() => answer());
  const s = realm.tenants.signIn;
  assert.deepEqual(await s.clearOwnerLink("t 1"), { status: "cleared", provider: "microsoft", owner_notified: false });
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
  assert.ok(isKnownCode("owner_link_not_clearable"));
});

test("SPEC18_calls: directories, keeps -1", async () => {
  for (const wire of [STATE]) {
    const { realm, seen } = realmWith(() => json(200, wire));
    const got = await realm.tenants.signIn.directories("t 1");
    assert.equal(got.members?.not_known, -1);
    assert.equal(got.items[0]!.directory_id, "7f3c");
    assert.match(seen[0]!.url, /\/tenants\/t%201\/sign-in\/directories$/);
    await realm.tenants.signIn.addDirectory("t1", { provider: "microsoft", directoryId: "7f3c" });
    assert.deepEqual(seen[1]!.body, { provider: "microsoft", directory_id: "7f3c" });
    await realm.tenants.signIn.removeDirectory("t1", "d1");
    assert.equal(seen[2]!.method, "DELETE");
    assert.match(seen[2]!.url, /\/sign-in\/directories\/d1$/);
  }
});

test("SPEC18_calls: the platform's side has no counts, absent not zero", async () => {
  const { realm } = realmWith(() => json(200, { items: [], accepted_domains: [], last_removed: { at: "x", side: "platform" }, owner_notified: false }));
  const got = await realm.tenants.signIn.removeDirectory("t1", "d1");
  assert.equal(got.members, undefined);
  assert.equal(got.yours, undefined);
  assert.equal(got.owner_notified, false);
});

test("SPEC18_calls: exceptions, lists of names, one person", async () => {
  const { realm, seen } = realmWith((url, s) => {
    if (url.pathname.endsWith("/exceptions")) {
      return s.method === "POST"
        ? json(200, { user_id: "u2", other_ways: [] })
        : json(200, { items: [{ user_id: "u1", other_ways: null }], next_cursor: null });
    }
    if (url.pathname.endsWith("/exceptions/u2")) return json(200, { status: "removed" });
    if (url.searchParams.get("show") === "to_clear") return json(200, { items: [{ user_id: "u1", contact_id: "c1", account: "not_known" }], next_cursor: null });
    if (url.searchParams.get("show") === "other_ways") return json(200, { items: [{ user_id: "u4", why: "no_address" }], next_cursor: null });
    if (url.searchParams.get("user_id") === "u1") return json(200, { items: [{ user_id: "u1", standing: "ready", covered: true }], next_cursor: null });
    return json(200, { items: [], next_cursor: null });
  });
  const s = realm.tenants.signIn;
  assert.equal((await s.exceptions("t1").page()).items[0]!.other_ways, null);
  assert.deepEqual((await s.addException("t1", "u2")).other_ways, []);
  assert.deepEqual(seen[1]!.body, { user_id: "u2" });
  assert.equal((await s.removeException("t1", "u2")).status, "removed");
  assert.equal((await s.membersToClear("t1").page()).items[0]!.contact_id, "c1");
  assert.equal((await s.membersWithOtherWays("t1").page()).items[0]!.why, "no_address");
  assert.equal((await s.member("t1", "u1"))?.covered, true);
  assert.equal(await s.member("t1", "u9"), undefined);
});

test("SPEC18_refusal: typed with its three fields", async () => {
  const { realm } = realmWith(() => json(403, { error: { code: "directory_sign_in_required", message: "m", tenant_id: "t1", provider: "microsoft", domain: "globex.example" } }));
  await assert.rejects(() => realm.tenants.signIn.directories("t1"), (e: unknown) => {
    assert.ok(e instanceof DirectorySignInRequiredError && e instanceof RealmError);
    assert.equal(e.code, "directory_sign_in_required");
    assert.deepEqual([e.tenantId, e.provider, e.domain], ["t1", "microsoft", "globex.example"]);
    return true;
  });
  for (const code of ["directory_sign_in_required", "directory_not_available", "directory_changed", "directory_already_named", "admin_organization", "directory_not_found", "directory_address_restricted"]) {
    assert.ok(isKnownCode(code), code);
  }
});

test("SPEC18_refusal: the sign-in of a person's only organization throws the typed error, session kept on it", async () => {
  const { realm } = realmWith((url) =>
    url.pathname === "/auth/login"
      ? json(200, { refresh_token: "r", expires_in: 900, user: { id: "u1" }, tenants: [{ tenant_id: "t1", role: "member", directory_sign_in_required: true }] })
      : json(403, { error: { code: "directory_sign_in_required", message: "m", tenant_id: "t1", provider: "microsoft", domain: "globex.example" } }));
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

test("SPEC18_calls: a state without items is an error, never \"the rule is off\"", async () => {
  const { realm } = realmWith(() => json(200, { data: STATE }));
  await assert.rejects(() => realm.tenants.signIn.directories("t1"), (e: unknown) => e instanceof RealmError && e.code === "server_error");
});

test("SPEC18_marks: the sign-in answer's marks and not_opened", async () => {
  const { realm } = realmWith(() => json(200, {
    refresh_token: "r", expires_in: 900, user: { id: "u1" },
    tenants: [
      { tenant_id: "t1", role: "member", directory_sign_in_required: true, directory: { provider: "microsoft", domain: "globex.example" } },
      { tenant_id: "t2", role: "member" },
    ],
    not_opened: [{ tenant_id: "t3", display_name: "Initech", code: "contact_admin_required" }],
  }));
  const out = await realm.auth.login({ method: "google", providerToken: "x" });
  assert.equal(out.tenants[0]!.directorySignInRequired, true);
  assert.deepEqual(out.tenants[0]!.directory, { provider: "microsoft", domain: "globex.example" });
  assert.equal("directorySignInRequired" in out.tenants[1]!, false);
  assert.deepEqual(out.notOpened, [{ tenantId: "t3", displayName: "Initech", code: "contact_admin_required" }]);
});
