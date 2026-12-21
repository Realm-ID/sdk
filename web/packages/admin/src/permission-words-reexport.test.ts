import { test } from "node:test";
import { strict as assert } from "node:assert";
import * as sdk from "@realm-id/sdk";
import * as admin from "./index.js";

// SPEC §6.3 "Permission words": @realm-id/web-admin RE-EXPORTS the helpers from @realm-id/sdk (one
// source, no copy), next to confersAuthority. RED FIRST: neither package exports them yet.

test("web-admin re-exports the permission words from @realm-id/sdk, the same objects", () => {
  const a = admin as Record<string, unknown>;
  const s = sdk as Record<string, unknown>;
  for (const name of ["PERMISSION_GROUPS", "PERMISSION_WORDS", "describePermissions", "permissionSentence"]) {
    assert.ok(s[name] !== undefined, `@realm-id/sdk does not export ${name}`);
    assert.equal(a[name], s[name], `web-admin must re-export ${name} (identity), not copy it`);
  }
});

test("web-admin's describePermissions words a group in plain language", () => {
  const out = admin.describePermissions(["users:read", "users:manage", "invitations:read", "invitations:manage"]);
  assert.deepEqual(out.map((p) => p.text), ["Manage members and invitations"]);
});
