// SPEC §18.4: the preset rebuilds tenant entries, so it must carry the marks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRealm } from "@realm-id/web";
import { realmidBffAdapters, realmidBffPreset } from "./index.js";

const DIRECTORY = { provider: "microsoft", domain: "globex.example" };
const MARK = { directory_sign_in_required: true, directory: DIRECTORY };
const NOT_OPENED = [{ tenant_id: "t3", display_name: "Initech", code: "contact_admin_required" }];
const ctx = { status: 200, headers: new Headers() };

test("SPEC18_marks: sign-in answers keep the mark and not_opened, the picker's too", () => {
  for (const status of ["ok", "tenants_required"]) {
    const out = realmidBffAdapters.login!(
      { status, session_token: "s", user: { id: "u1" }, tenants: [{ id: "t1", ...MARK }, { id: "t2" }], not_opened: NOT_OPENED },
      ctx,
    );
    assert.equal(out.tenants![0]!.directorySignInRequired, true);
    assert.deepEqual(out.tenants![0]!.directory, DIRECTORY);
    assert.equal("directorySignInRequired" in out.tenants![1]!, false);
    assert.equal("directory" in out.tenants![1]!, false);
    assert.deepEqual(out.notOpened, [{ tenantId: "t3", displayName: "Initech", code: "contact_admin_required" }]);
  }
  assert.equal("notOpened" in realmidBffAdapters.login!({ status: "ok" }, ctx), false);
});

test("GET /me through the preset: a 200 page without a user is never authenticated", async () => {
  const realm = createRealm({
    baseUrl: "https://bff.test",
    ...realmidBffPreset(),
    fetch: (async () => new Response("<html>app</html>", { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch,
  });
  await realm.ready();
  assert.equal(realm.getState().status, "anonymous");
  realm.close();
});

test("SPEC18_marks: the preset's default organization is never a refused one", () => {
  const out = realmidBffAdapters.login!(
    { status: "ok", session_token: "s", user: { id: "u1" }, tenants: [{ id: "t1", ...MARK }, { id: "t2" }] },
    ctx,
  );
  assert.equal(out.defaultTenantId, "t2");
  const none = realmidBffAdapters.login!({ status: "ok", user: { id: "u1" }, tenants: [{ id: "t1", ...MARK }] }, ctx);
  assert.equal(none.defaultTenantId, undefined);
});

test("SPEC18_marks: GET /me memberships keep the mark", () => {
  const out = realmidBffAdapters.me!({ user_id: "u1", memberships: [{ tenant_id: "t1", ...MARK }, { tenant_id: "t2" }] }, ctx);
  assert.equal(out.tenants[0]!.directorySignInRequired, true);
  assert.deepEqual(out.tenants[0]!.directory, DIRECTORY);
  assert.equal("directorySignInRequired" in out.tenants[1]!, false);
});

test("SPEC18_marks: notOpened reaches the caller of login()", async () => {
  const fetchImpl: typeof fetch = async (input) =>
    String(input).endsWith("/login")
      ? new Response(JSON.stringify({ status: "ok", session_token: "s", expires_at: 4000000000, user: { id: "u1" }, tenants: [{ id: "t2" }], not_opened: NOT_OPENED }), { status: 200 })
      : new Response(null, { status: 401 });
  const realm = createRealm({ baseUrl: "https://bff.test", fetch: fetchImpl, ...realmidBffPreset() });
  await realm.ready();
  const out = await realm.login({ method: "google", providerToken: "x" });
  assert.deepEqual(out.notOpened, [{ tenantId: "t3", displayName: "Initech", code: "contact_admin_required" }]);
  realm.close();
});

test("SPEC18_marks: a mark for any company account keeps its provider absent", () => {
  const directory = { domain: "globex.example" };
  const out = realmidBffAdapters.me!({ user_id: "u1", memberships: [{ tenant_id: "t1", directory_sign_in_required: true, directory }] }, ctx);
  const got: { provider?: string; domain: string } | undefined = out.tenants[0]!.directory;
  assert.deepEqual(got, directory);
});
