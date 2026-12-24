// SPEC §18.3 and §18.2: reload, the switch endpoint, the second tab, and what an error may print.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { createRealm, RealmError, memoryStorage } from "./index.js";
import type { RealmConfig } from "./types.js";

const DIRECTORY = { provider: "microsoft", domain: "globex.example" };
const MARK = { directory_sign_in_required: true, directory: DIRECTORY };
const REFUSED = { id: "t-refused", role: "member", ...MARK };
const UNMARKED = { id: "t-refused", role: "member" };
const OPEN = { id: "t-open", role: "member" };
const USER = { id: "u1" };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Sent = { path: string; auth: string | null };
function realmWith(handler: (path: string, auth: string | null) => Response, extra: Partial<RealmConfig> = {}) {
  const sent: Sent[] = [];
  const realm = createRealm({
    baseUrl: "https://bff.test",
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      const auth = new Headers(init?.headers).get("authorization");
      sent.push({ path, auth });
      return handler(path, auth);
    }) as typeof fetch,
    ...extra,
  });
  return { realm, sent };
}

const login = (tenants: unknown[], more: Record<string, unknown> = {}) =>
  json(200, { accessToken: "at-1", expiresIn: 3600, user: USER, tenants, ...more });
const signIn = { method: "google" as const, providerToken: "x" };

test("GET /me: a 200 answer without a user is never authenticated", async () => {
  const answers = [
    () => json(200, {}),
    () => new Response("<html>app</html>", { status: 200, headers: { "content-type": "text/html" } }),
    () => json(200, { error: { code: "internal", message: "m" } }),
    () => json(200, { data: { user: USER, tenants: [OPEN] }, meta: 1 }),
    () => json(200, { user: {}, tenants: [OPEN] }),
  ];
  for (const [i, answer] of answers.entries()) {
    const { realm } = realmWith(answer);
    await realm.ready();
    assert.equal(realm.getState().status, "anonymous", `answer ${i}`);
    realm.close();
  }
});

for (const tokenless of [false, true]) {
  test(`SPEC18_marks: all refused, then the rule is turned off: the session goes on (tokenless=${tokenless})`, async () => {
    let open = false;
    const { realm, sent } = realmWith(
      (p, auth) => {
        if (p === "/login") return login([REFUSED]);
        if (!auth) return json(401, {});
        if (p === "/me") return json(200, { user: USER, tenants: [open ? UNMARKED : REFUSED] });
        return json(200, {});
      },
      { refresh: { tokenless } },
    );
    await realm.ready();
    await realm.login(signIn);
    open = true;
    await realm.restore();
    assert.equal(realm.getState().currentTenantId, "t-refused");
    const res = await realm.fetch("https://bff.test/api");
    assert.equal(res.status, 200);
    assert.equal(sent.at(-1)!.auth, "Bearer at-1");
    assert.equal(realm.getState().status, "authenticated");
    realm.close();
  });
}

test("SPEC18_marks: all refused survives a reload: signed in, no current organization", async () => {
  const storage = memoryStorage();
  const first = realmWith((p) => (p === "/login" ? login([REFUSED]) : json(401, {})), { storage });
  await first.realm.ready();
  await first.realm.login(signIn);
  first.realm.close();
  const next = realmWith((_p, auth) => (auth ? json(200, { user: USER, tenants: [REFUSED] }) : json(401, {})), { storage });
  assert.equal(next.realm.getState().status, "authenticated");
  assert.equal(next.realm.getState().currentTenantId, null);
  await next.realm.ready();
  assert.equal(next.realm.getState().status, "authenticated");
  assert.equal(next.realm.getState().currentTenantId, null);
  assert.equal(next.sent[0]!.auth, "Bearer at-1");
  next.realm.close();
});

test("SPEC18_marks: an organization marked later is not current again after a reload", async () => {
  const storage = memoryStorage();
  const first = realmWith((p) => (p === "/login" ? login([UNMARKED]) : json(401, {})), { storage });
  await first.realm.ready();
  await first.realm.login(signIn);
  first.realm.close();
  const me = () => json(200, { user: USER, tenants: [REFUSED], currentTenantId: "t-refused" });
  const second = realmWith(me, { storage });
  await second.realm.ready();
  assert.equal(second.realm.getState().currentTenantId, null);
  second.realm.close();
  const third = realmWith(me, { storage });
  assert.equal(third.realm.getState().currentTenantId, null);
  await third.realm.ready();
  assert.equal(third.realm.getState().status, "authenticated");
  third.realm.close();
});

test("SPEC18_marks: a switch endpoint is not asked for a marked organization", async () => {
  const { realm, sent } = realmWith(
    (p) => (p === "/login" ? login([OPEN, REFUSED]) : p === "/switch" ? json(200, { accessToken: "at-2", expiresIn: 900 }) : json(401, {})),
    { endpoints: { switchTenant: "/switch" } },
  );
  await realm.ready();
  await realm.login(signIn);
  await assert.rejects(() => realm.switchTenant("t-refused"), (e: unknown) => {
    assert.ok(e instanceof RealmError);
    assert.equal(e.code, "directory_sign_in_required");
    assert.equal(e.details?.domain, "globex.example");
    return true;
  });
  assert.equal(realm.getState().currentTenantId, "t-open");
  assert.equal(sent.some((s) => s.path === "/switch"), false);
  realm.close();
});

test("SPEC18_marks: another tab's switch never makes a marked organization current here", async () => {
  const hadWindow = "window" in globalThis;
  if (!hadWindow) (globalThis as { window?: unknown }).window = {};
  const channelName = `directory-tabs:${Math.random()}`;
  const other = { id: "t-other", role: "member" };
  const { realm } = realmWith((p) => (p === "/me" ? json(200, { user: USER, tenants: [OPEN, other, REFUSED] }) : json(401, {})), {
    channelName,
    autoRestore: false,
    refresh: { tokenless: true },
  });
  const sibling = new BroadcastChannel(channelName);
  const tell = async (tenantId: string) => {
    sibling.postMessage({ type: "tenant_switched", tenantId });
    await new Promise((r) => setTimeout(r, 30));
  };
  try {
    realm.adopt({
      accessToken: "at-1",
      expiresIn: 3600,
      tenantId: "t-open",
      user: USER,
      tenants: [OPEN, other, { id: "t-refused", role: "member", directorySignInRequired: true }],
    });
    await tell("t-other"); // positive control: this tab does hear the other one
    assert.equal(realm.getState().currentTenantId, "t-other");
    await tell("t-refused");
    assert.notEqual(realm.getState().currentTenantId, "t-refused");
    assert.equal(realm.peekAccessToken(), "at-1");
  } finally {
    sibling.close();
    realm.close();
    if (!hadWindow) delete (globalThis as { window?: unknown }).window;
  }
});

test("SPEC18_refusal: server_code counts only on a 403 beside forbidden", async () => {
  const cases: [number, string, string][] = [
    [401, "session_revoked", "session_revoked"],
    [403, "csrf_failed", "forbidden"],
    [403, "forbidden", "directory_sign_in_required"],
  ];
  for (const [status, code, want] of cases) {
    const { realm } = realmWith((p) =>
      p === "/login" ? json(status, { error: { code, message: code.includes("revoked") ? "revoked" : "m" }, server_code: "directory_sign_in_required" }) : json(401, {}),
    );
    await realm.ready();
    await assert.rejects(() => realm.login(signIn), (e: unknown) => e instanceof RealmError && e.code === want, `${status} ${code}`);
    realm.close();
  }
});

test("SPEC18_refusal: the typed error never prints or serialises a token", async () => {
  const printed = (e: RealmError) => [JSON.stringify(e), inspect(e, { depth: 8 }), String(e), e.message, String(e.cause)].join("\n");
  const tokens = { accessToken: "ACCESS-SECRET", refresh_token: "REFRESH-SECRET" };
  const relayed = realmWith((p) =>
    p === "/login"
      ? json(403, { error: { code: "directory_sign_in_required", message: "m" }, tenant_id: "t-refused", ...DIRECTORY, ...tokens })
      : json(401, {}),
  );
  let calls = 0;
  const switched = realmWith(
    (p) => (p === "/login" ? login([OPEN, calls++ === 0 ? UNMARKED : REFUSED], tokens) : json(401, {})),
    { endpoints: { switchTenant: "" } },
  );
  await relayed.realm.ready();
  await switched.realm.ready();
  await switched.realm.login(signIn);
  for (const call of [() => relayed.realm.login(signIn), () => switched.realm.switchTenant("t-refused")]) {
    await assert.rejects(call, (e: unknown) => {
      assert.ok(e instanceof RealmError);
      assert.equal(e.code, "directory_sign_in_required");
      assert.doesNotMatch(printed(e), /SECRET/);
      return true;
    });
  }
  relayed.realm.close();
  switched.realm.close();
});

test("SPEC18_marks: a step-up whose every organization is refused is not a failed code", async () => {
  const { realm } = realmWith(
    (p, auth) => {
      if (p === "/login") return login([OPEN]);
      if (p === "/auth/mfa/verify" || p === "/mfa/verify") {
        return json(200, { session_token: "NEW", expires_at: 9999999999, user: USER, tenants: [{ ...REFUSED, id: "t-open" }] });
      }
      if (p === "/api" && auth === "Bearer at-1") {
        return json(412, { error: { code: "mfa_required", message: "step up" }, mfa_challenge_token: "CHAL", methods: ["totp"], reason: "stale_mfa", max_age_seconds: 300 });
      }
      return json(p === "/api" ? 200 : 401, {});
    },
    { stepUpPrompt: async () => "123456" } as Partial<RealmConfig>,
  );
  await realm.ready();
  await realm.login(signIn);
  const res = await realm.fetch("https://bff.test/api");
  assert.equal(res.status, 200);
  assert.equal(realm.getState().status, "authenticated");
  assert.equal(realm.getState().currentTenantId, null);
  assert.equal(realm.getState().tenants[0]!.directorySignInRequired, true);
  realm.close();
});

test("GET /me: a user with any identifying field is signed in; an empty or null user is not", async () => {
  const signedIn = [{ id: "u1" }, { email: "a@globex.example" }, { displayName: "Asha" }, { user_id: "u1", email: "a@globex.example" }, { id: 7 }];
  for (const user of signedIn) {
    const { realm } = realmWith(() => json(200, { user, tenants: [OPEN] }));
    await realm.ready();
    assert.equal(realm.getState().status, "authenticated", JSON.stringify(user));
    realm.close();
  }
  for (const user of [null, {}, { id: "" }, { id: "", email: "" }, "u1", []]) {
    const { realm } = realmWith(() => json(200, { user, tenants: [OPEN] }));
    await realm.ready();
    assert.equal(realm.getState().status, "anonymous", JSON.stringify(user));
    realm.close();
  }
});

test("a stored session without a current organization paints none before /me", () => {
  const storage = memoryStorage();
  storage.write({ accessToken: "at-1", expiresAt: Math.floor(Date.now() / 1000) + 3600, user: USER, tenants: [OPEN] });
  const { realm } = realmWith(() => json(401, {}), { storage });
  assert.equal(realm.getState().currentTenantId, null);
  assert.equal(realm.getState().status === "authenticated", false);
  realm.close();
});

test("SPEC18_marks: a step-up with every organization refused and no expiry leaves no older session stored", async () => {
  const storage = memoryStorage();
  const { realm } = realmWith(
    (p, auth) => {
      if (p === "/login") return login([OPEN]);
      if (p === "/auth/mfa/verify" || p === "/mfa/verify") return json(200, { session_token: "NEW", user: USER, tenants: [{ ...REFUSED, id: "t-open" }] });
      if (p === "/api" && auth === "Bearer at-1") {
        return json(412, { error: { code: "mfa_required", message: "step up" }, mfa_challenge_token: "CHAL", methods: ["totp"], reason: "stale_mfa", max_age_seconds: 300 });
      }
      return json(p === "/api" ? 200 : 401, {});
    },
    { storage, stepUpPrompt: async () => "123456" } as Partial<RealmConfig>,
  );
  await realm.ready();
  await realm.login(signIn);
  await realm.fetch("https://bff.test/api");
  assert.equal(realm.getState().currentTenantId, null);
  assert.equal(storage.read(), null);
  realm.close();
});
