/**
 * The login request adapter and the organization code: `tenantCode` goes out as
 * `tenant_code`, and only when it is a non-empty string.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import type { LoginRequest } from "@realm-id/web";
import { realmidBffRequestAdapters } from "./index.js";

const base: LoginRequest = { method: "password", identifier: "a@b.c", presented: "p" };

function loginBody(extra: Record<string, unknown>): Record<string, unknown> {
  return realmidBffRequestAdapters.login!({ ...base, ...extra }) as Record<string, unknown>;
}

test("realmid preset: login forwards tenantCode as tenant_code", () => {
  const body = loginBody({ tenantCode: "acme" });
  assert.equal(body.tenant_code, "acme");
  assert.ok(!("tenantCode" in body), "no camelCase leakage");
});

test("realmid preset: login sends tenantCode as given, without trimming", () => {
  assert.equal(loginBody({ tenantCode: " Acme " }).tenant_code, " Acme ");
});

test("realmid preset: login sends both tenant_id and tenant_code when both are given", () => {
  const body = loginBody({ tenantId: "t1", tenantCode: "acme" });
  assert.equal(body.tenant_id, "t1");
  assert.equal(body.tenant_code, "acme");
});

test("realmid preset: login without a tenantCode sends no tenant_code key", () => {
  for (const extra of [{}, { tenantCode: "" }, { tenantCode: undefined }, { tenantCode: 7 }]) {
    assert.ok(!("tenant_code" in loginBody(extra)), JSON.stringify(extra));
  }
});
