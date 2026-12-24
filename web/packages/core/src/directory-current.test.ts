// SPEC §18.3 / §18.4: a refused organization is never the current one, and the marks are read on
// every answer that lists organizations.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRealm, RealmError } from "./index.js";

const DIRECTORY = { provider: "microsoft", domain: "globex.example" };
const MARK = { directory_sign_in_required: true, directory: DIRECTORY };
const REFUSED = { id: "t-refused", role: "member", ...MARK };
const OPEN = { id: "t-open", role: "member" };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function realmWith(handler: (path: string) => Response, extra: Record<string, unknown> = {}) {
  const sent: { path: string; auth: string | null }[] = [];
  const realm = createRealm({
    baseUrl: "https://bff.test",
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      sent.push({ path, auth: new Headers(init?.headers).get("authorization") });
      return handler(path);
    }) as typeof fetch,
    ...extra,
  });
  return { realm, sent };
}

const login = (tenants: unknown[], more: Record<string, unknown> = {}) =>
  json(200, { accessToken: "at-1", expiresIn: 3600, user: { id: "u1" }, tenants, ...more });
const signIn = { method: "google" as const, providerToken: "x" };

test("SPEC18_marks: the current organization is never a refused one, whatever the list order", async () => {
  for (const more of [{}, { defaultTenantId: "t-refused" }]) {
    const { realm } = realmWith((p) => (p === "/login" ? login([REFUSED, OPEN], more) : json(401, {})));
    await realm.ready();
    await realm.login(signIn);
    assert.equal(realm.getState().currentTenantId, "t-open");
    realm.close();
  }
});

test("SPEC18_marks: all refused: no current organization, the marks say why, logout still sends the bearer", async () => {
  const { realm, sent } = realmWith((p) => (p === "/login" ? login([REFUSED]) : p === "/logout" ? json(200, {}) : json(401, {})));
  await realm.ready();
  await realm.login(signIn);
  const s = realm.getState();
  assert.equal(s.status, "authenticated");
  assert.equal(s.currentTenantId, null);
  assert.equal(s.tenants[0]!.directorySignInRequired, true);
  await realm.logout();
  assert.equal(sent.at(-1)!.auth, "Bearer at-1");
  realm.close();
});

test("SPEC18_marks: GET /me without an adapter reads the mark and skips the refused organization", async () => {
  const { realm } = realmWith(() => json(200, { user: { id: "u1" }, tenants: [REFUSED, OPEN], currentTenantId: "t-refused" }));
  await realm.ready();
  const s = realm.getState();
  assert.equal(s.tenants[0]!.directorySignInRequired, true);
  assert.deepEqual(s.tenants[0]!.directory, DIRECTORY);
  assert.equal(s.currentTenantId, "t-open");
  realm.close();
});

test("SPEC18_marks: switching without a switch endpoint never lands on a marked organization", async () => {
  let calls = 0;
  const { realm } = realmWith(
    (p) => (p === "/login" ? (calls++ === 0 ? login([OPEN, { id: "t-refused", role: "member" }]) : login([OPEN, REFUSED])) : json(401, {})),
    { endpoints: { switchTenant: "" } },
  );
  await realm.ready();
  await realm.login(signIn);
  await assert.rejects(() => realm.switchTenant("t-refused"), (e: unknown) => e instanceof RealmError && e.code === "directory_sign_in_required");
  assert.equal(realm.getState().currentTenantId, "t-open");
  realm.close();
});

test("SPEC18_refusal: an older backend SDK names the code in server_code", async () => {
  const fields = { server_code: "directory_sign_in_required", tenant_id: "t-refused", ...DIRECTORY };
  for (const body of [
    { error: { code: "forbidden", message: "m" }, ...fields },
    { error: { code: "forbidden", message: "m", ...fields } },
  ]) {
    const { realm } = realmWith((p) => (p === "/login" ? json(403, body) : json(401, {})));
    await realm.ready();
    await assert.rejects(() => realm.login(signIn), (e: unknown) => {
      assert.ok(e instanceof RealmError);
      assert.equal(e.code, "directory_sign_in_required");
      assert.equal(e.details?.tenant_id, "t-refused");
      assert.equal(e.details?.domain, "globex.example");
      return true;
    });
    realm.close();
  }
});

test("SPEC18_marks: a picker's organizations carry the two directory fields and nothing else new", async () => {
  const { realm } = realmWith((p) =>
    p === "/login" ? json(412, { code: "tenants_required", tenants: [{ tenant_id: "t-refused", role: "member", secret_extra: 1, ...MARK }] }) : json(401, {}),
    { gates: [{ status: 412, code: "tenants_required", gate: "tenants_required", extract: (b: unknown) => ({ raw: b }) }] },
  );
  await realm.ready();
  await assert.rejects(() => realm.login(signIn));
  assert.deepEqual(realm.getState().pendingTenants, [
    { id: "t-refused", role: "member", displayName: undefined, directorySignInRequired: true, directory: DIRECTORY },
  ]);
  realm.close();
});
