/**
 * RED tests for SPEC §16.10 (web-admin 0.31.0): `tenants.users.revokePasskeys`, `platforms.relatedOrigins` /
 * `setRelatedOrigins` / `checkRelatedOrigins` / `passkeyRpCandidates`, `RealmConfig.passkeys` through `updateConfig`,
 * and `?confirm_orphans=N`. Methods are reached through `any` so each test fails on its own missing member.
 *
 * NAME CHOICES: `updateConfig`'s opts gains `confirmOrphans?: number` (SPEC names only the query parameter);
 * `revokePasskeys` returns camelCase `{revoked, sessionsRevoked}` (the ts sdk's passkeys.test.ts, SPEC §16.10);
 * the platform methods return the raw snake_case wire (`well_known_json`, `checked_at`) as `getConfig` does.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { AdminTenantsClient } from "./tenants.js";
import { PlatformsClient } from "./platforms.js";

type Req = { method?: string; path: string; query?: Record<string, string>; body?: Record<string, unknown> };

function spy(response: unknown) {
  const reqs: Req[] = [];
  const http = { async request<T>(opts: Req): Promise<T> { reqs.push(opts); return response as T; } };
  return { http: http as never, reqs };
}

test("SPEC16_3_revoke_passkeys: tenants.users.revokePasskeys POSTs the revoke path and decodes both counts", async () => {
  const { http, reqs } = spy({ revoked: 2, sessions_revoked: 3 });
  const c = new AdminTenantsClient(http, "p1") as any;
  const out = await c.users.revokePasskeys("t 1", "u/2");
  assert.equal(reqs[0].method, "POST");
  assert.equal(reqs[0].path, "/tenants/t%201/users/u%2F2/passkeys/revoke");
  assert.deepEqual(out, { revoked: 2, sessionsRevoked: 3 });
});

// W2b row G (owner UX Q7, ADR-126 D5, SPEC §16.10): the approved-authenticators picker's model list.
test("SPEC16_10_authenticator_models: platforms.passkeyAuthenticatorModels GETs the models route and decodes {listVersion, models}", async () => {
  const { http, reqs } = spy({ list_version: "2026-11-01", models: [{ aaguid: "00000000-0000-0000-0000-000000000001", name: "iCloud Keychain" }, { aaguid: "00000000-0000-0000-0000-000000000002", name: "YubiKey 5" }] });
  const out = await (new PlatformsClient(http) as any).passkeyAuthenticatorModels("p 1");
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].method ?? "GET", "GET");
  assert.equal(reqs[0].path, "/platforms/p%201/passkeys/authenticator-models");
  assert.equal(out.listVersion, "2026-11-01");
  assert.deepEqual(out.models, [{ aaguid: "00000000-0000-0000-0000-000000000001", name: "iCloud Keychain" }, { aaguid: "00000000-0000-0000-0000-000000000002", name: "YubiKey 5" }]);
});

test("SPEC16_10_related_origins_read: platforms.relatedOrigins GETs the saved list and calls no check", async () => {
  const wire = { origins: [{ origin: "https://a.example", status: "served" }], well_known_json: { origins: ["https://a.example"] } };
  const { http, reqs } = spy(wire);
  const out = await (new PlatformsClient(http) as any).relatedOrigins("p 1");
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].method, "GET");
  assert.equal(reqs[0].path, "/platforms/p%201/passkeys/related-origins");
  assert.deepEqual(out, wire);
});

test("SPEC16_10 platforms.setRelatedOrigins PUTs {origins}; checkRelatedOrigins POSTs the check path", async () => {
  const { http, reqs } = spy({ origins: [], well_known_json: { origins: [] } });
  const c = new PlatformsClient(http) as any;
  await c.setRelatedOrigins("p1", ["https://a.example", "https://b.example"]);
  await c.checkRelatedOrigins("p1");
  assert.equal(reqs[0].method, "PUT");
  assert.equal(reqs[0].path, "/platforms/p1/passkeys/related-origins");
  assert.deepEqual(reqs[0].body, { origins: ["https://a.example", "https://b.example"] });
  assert.equal(reqs[1].method, "POST");
  assert.equal(reqs[1].path, "/platforms/p1/passkeys/related-origins/check");
});

test("SPEC16_10 platforms.passkeyRpCandidates GETs rp-id-candidates and returns the candidates", async () => {
  const cands = [{ rp_id: "example.com", source: "domain_mapping" }, { rp_id: "x.realmid.dev", source: "hosted_subdomain" }];
  const { http, reqs } = spy({ candidates: cands });
  const out = await (new PlatformsClient(http) as any).passkeyRpCandidates("p1");
  assert.equal(reqs[0].method, "GET");
  assert.equal(reqs[0].path, "/platforms/p1/passkeys/rp-id-candidates");
  assert.deepEqual(out, cands);
});

test("SPEC16_10 updateConfig carries a partial passkeys object verbatim, and the RealmConfig type accepts it", async () => {
  const { http, reqs } = spy({ id: "p1", config: {} });
  // No `as never` here: the type check (tsc) must fail until RealmConfigPatch gains `passkeys`.
  const patch: import("./types.js").RealmConfigPatch = { passkeys: { enabled: false } };
  await new PlatformsClient(http).updateConfig("p1", patch);
  assert.equal(reqs[0].method, "PATCH");
  assert.deepEqual(reqs[0].body, { passkeys: { enabled: false } });
  assert.equal(reqs[0].query?.confirm_orphans, undefined);
});

test("SPEC16_10 updateConfig with confirmOrphans sends ?confirm_orphans=N as a QUERY parameter, never in the body", async () => {
  const { http, reqs } = spy({ id: "p1", config: {} });
  await (new PlatformsClient(http) as any).updateConfig("p1", { passkeys: { rp_id: "new.example.com" } }, { confirmOrphans: 3 });
  assert.deepEqual(reqs[0].query, { confirm_orphans: "3" });
  assert.equal(JSON.stringify(reqs[0].body).includes("confirm_orphans"), false);
});

test("SPEC16_10 confirmOrphans 0 is still sent (a count of zero is a count, not absence)", async () => {
  const { http, reqs } = spy({ id: "p1", config: {} });
  await (new PlatformsClient(http) as any).updateConfig("p1", { passkeys: { rp_id: "x.example.com" } }, { confirmOrphans: 0 });
  assert.deepEqual(reqs[0].query, { confirm_orphans: "0" });
});
