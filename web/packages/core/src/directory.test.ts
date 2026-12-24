// SPEC §18: the refusal keeps its name and fields, the session stays, the marks are read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRealm, RealmError } from "./index.js";

function mockFetch(handler: (url: string) => { status: number; body?: unknown }) {
  const fn: typeof fetch = async (input) => {
    const { status, body } = handler(String(input));
    return new Response(body !== undefined ? JSON.stringify(body) : null, { status, headers: { "Content-Type": "application/json" } });
  };
  return fn;
}

const LOGIN = {
  accessToken: "at-1",
  expiresIn: 3600,
  user: { id: "u1" },
  defaultTenantId: "t2",
  tenants: [
    { id: "t2", role: "member" },
    { id: "t1", role: "member", directory_sign_in_required: true, directory: { provider: "microsoft", domain: "globex.example" } },
  ],
  not_opened: [{ tenant_id: "t3", display_name: "Initech", code: "contact_admin_required" }],
};

test("SPEC18_marks: the login answer's marks and notOpened are read", async () => {
  const realm = createRealm({ baseUrl: "https://bff.test", fetch: mockFetch((u) => (u.endsWith("/login") ? { status: 200, body: LOGIN } : { status: 401 })) });
  await realm.ready();
  const out = await realm.login({ method: "google", providerToken: "x" });
  const marked = realm.getState().tenants[1]!;
  assert.equal(marked.directorySignInRequired, true);
  assert.deepEqual(marked.directory, { provider: "microsoft", domain: "globex.example" });
  assert.equal(realm.getState().tenants[0]!.directorySignInRequired, undefined);
  assert.deepEqual(out.notOpened, [{ tenantId: "t3", displayName: "Initech", code: "contact_admin_required" }]);
  realm.close();
});

test("SPEC18_marks: only the wire's snake_case spelling is read from not_opened", async () => {
  const body = { ...LOGIN, not_opened: [{ tenantId: "t3", displayName: "Initech", code: "contact_admin_required" }] };
  const realm = createRealm({ baseUrl: "https://bff.test", fetch: mockFetch((u) => (u.endsWith("/login") ? { status: 200, body } : { status: 401 })) });
  await realm.ready();
  const out = await realm.login({ method: "google", providerToken: "x" });
  assert.deepEqual(out.notOpened, [{ tenantId: "", code: "contact_admin_required" }]);
  realm.close();
});

test("SPEC18_refusal: a refused switch keeps its code and fields and keeps the session", async () => {
  const realm = createRealm({
    baseUrl: "https://bff.test",
    fetch: mockFetch((u) => {
      if (u.endsWith("/login")) return { status: 200, body: LOGIN };
      if (u.endsWith("/me")) return { status: 401 };
      return { status: 403, body: { error: { code: "directory_sign_in_required", message: "m", tenant_id: "t1", provider: "microsoft", domain: "globex.example" } } };
    }),
  });
  await realm.ready();
  await realm.login({ method: "google", providerToken: "x" });
  await assert.rejects(() => realm.switchTenant("t1"), (e: unknown) => {
    assert.ok(e instanceof RealmError);
    assert.equal(e.code, "directory_sign_in_required");
    assert.equal(e.details?.tenant_id, "t1");
    assert.equal(e.details?.provider, "microsoft");
    assert.equal(e.details?.domain, "globex.example");
    return true;
  });
  assert.equal(realm.getState().status, "authenticated");
  assert.equal(realm.getState().currentTenantId, "t2");
  realm.close();
});

test("SPEC18_marks: a mark for any company account has no provider, and none is made up", async () => {
  const body = {
    ...LOGIN,
    tenants: [{ id: "t2", role: "member" }, { id: "t1", role: "member", directory_sign_in_required: true, directory: { domain: "globex.example" } }],
    not_opened: [{ tenant_id: "t3", code: "directory_sign_in_required", domain: "initech.example" }],
  };
  const realm = createRealm({ baseUrl: "https://bff.test", fetch: mockFetch((u) => (u.endsWith("/login") ? { status: 200, body } : { status: 401 })) });
  await realm.ready();
  const out = await realm.login({ method: "google", providerToken: "x" });
  const directory: { provider?: string; domain: string } | undefined = realm.getState().tenants[1]!.directory;
  assert.deepEqual(directory, { domain: "globex.example" });
  assert.deepEqual(out.notOpened, [{ tenantId: "t3", code: "directory_sign_in_required", domain: "initech.example" }]);
  await assert.rejects(() => realm.switchTenant("t1"), (e: unknown) => {
    assert.ok(e instanceof RealmError);
    assert.equal(e.code, "directory_sign_in_required");
    assert.equal("provider" in (e.details ?? {}), false);
    assert.equal(e.details?.domain, "globex.example");
    return true;
  });
  realm.close();
});
