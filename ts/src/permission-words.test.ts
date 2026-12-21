import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PERMISSION_GROUPS,
  PERMISSION_WORDS,
  describePermissions,
  permissionSentence,
  type PermissionPhrase,
} from "./permission-words.js";
import { ISSUER_CATALOG } from "./issuer-catalog-fixture.test.js";

// SPEC §6.3 "Permission words" (ADDED 2026-12-21, plan console-fixes-audit-v2 item 12).
// RED FIRST: ./permission-words.js does not exist yet, so this file fails at import (the language
// forces that: an ES import of a missing module fails the whole file, not one test).
// The copy is a DRAFT for the owner, so the tests pin STRUCTURE (groups, keys, order, the grouping
// rule, no-drop) and only the two phrases the SPEC itself names verbatim.

const CATALOG_KEYS = ISSUER_CATALOG.map((c) => c.key);
let examined = 0;

const union = (ps: PermissionPhrase[]): string[] => [...new Set(ps.flatMap((p) => p.keys))].sort();
const dedup = (ks: readonly string[]): string[] => [...new Set(ks)].sort();
function assertNoDrop(input: readonly string[], label: string): PermissionPhrase[] {
  const out = describePermissions(input);
  assert.deepEqual(union(out), dedup(input), `no-drop invariant: ${label}`);
  examined++;
  return out;
}

test("drift 1: PERMISSION_WORDS keys equal the pinned issuer catalog, as a SET", () => {
  assert.deepEqual(Object.keys(PERMISSION_WORDS).sort(), [...CATALOG_KEYS].sort());
  assert.equal(CATALOG_KEYS.length, 32);
  examined += 32;
});

function findIssuerDir(): string | null {
  const explicit = process.env["REALMID_ISSUER_DIR"];
  if (explicit) return existsSync(resolve(explicit, "internal")) ? resolve(explicit) : null;
  const p = resolve(dirname(fileURLToPath(import.meta.url)), "../../../issuer");
  return existsSync(resolve(p, "internal/realmrole")) ? p : null;
}

test("drift 2: PERMISSION_WORDS keys equal the LIVE issuer catalogKeys (catalog_test.go)", (t) => {
  const dir = findIssuerDir();
  if (!dir) {
    const msg = "issuer checkout not reachable — the live-catalog half did NOT run. Set REALMID_ISSUER_DIR=<path to Realm-ID/issuer>.";
    if (process.env["REALMID_DRIFT_STRICT"]) assert.fail(msg);
    t.diagnostic(msg);
    return;
  }
  const src = readFileSync(resolve(dir, "internal/realmrole/catalog_test.go"), "utf8");
  const block = src.match(/var catalogKeys = \[\]string\{([\s\S]*?)\n\}/);
  assert.ok(block, "could not locate `var catalogKeys` in catalog_test.go");
  const live = [...(block[1] as string).matchAll(/"([a-z_]+:[a-z_]+)"/g)].map((m) => m[1] as string).sort();
  assert.ok(live.length > 0, "parsed zero catalog keys: the regex stopped matching");
  assert.deepEqual(Object.keys(PERMISSION_WORDS).sort(), live, "a catalog key has no words (or a word has no key): give the key words");
  examined += live.length;
});

test("drift 3: the groups partition the keys; view is present exactly when a group has a read and a non-read key", () => {
  const seen = new Map<string, string>();
  for (const g of PERMISSION_GROUPS) {
    assert.ok(g.keys.length > 0, `group ${g.id} is empty`);
    assert.ok(g.id && g.title && g.full, `group ${g.id} lacks id/title/full`);
    for (const k of g.keys) {
      assert.equal(seen.has(k), false, `${k} is in two groups (${seen.get(k)} and ${g.id})`);
      seen.set(k, g.id);
      assert.equal(PERMISSION_WORDS[k]?.group, g.id, `PERMISSION_WORDS[${k}].group`);
      assert.ok(PERMISSION_WORDS[k]?.sentence, `${k} has no sentence`);
    }
    const reads = g.keys.filter((k) => k.endsWith(":read"));
    const hasView = reads.length > 0 && reads.length < g.keys.length;
    assert.equal(g.view !== undefined, hasView, `group ${g.id}: view must be present exactly when it has a read and a non-read key`);
    examined++;
  }
  assert.deepEqual([...seen.keys()].sort(), [...CATALOG_KEYS].sort(), "every catalog key is in exactly one group");
  assert.deepEqual(PERMISSION_GROUPS.map((g) => g.id).slice(0, 3), ["people", "sessions", "roles"]);
  assert.equal(PERMISSION_GROUPS.length, 15);
});

test("drift 4: describePermissions drops nothing (each key, each group full and read set, whole catalog, unknowns, duplicates)", () => {
  for (const k of CATALOG_KEYS) assertNoDrop([k], `key ${k}`);
  for (const g of PERMISSION_GROUPS) {
    assertNoDrop(g.keys, `group ${g.id} full`);
    assertNoDrop(g.keys.filter((k) => k.endsWith(":read")), `group ${g.id} read set`);
  }
  assertNoDrop(CATALOG_KEYS, "whole catalog");
  const mixed = assertNoDrop([...CATALOG_KEYS, "widgets:fly", "Users:Read", ""], "catalog + two unknown keys + empty string");
  assert.ok(mixed.some((p) => p.keys.includes("")), "the empty string is its own phrase");
  assertNoDrop(["users:read", "users:read", "audit:read", "audit:read"], "duplicates");
});

test("drift 5: rules 2-4 pinned by named cases", () => {
  const people = describePermissions(["users:read", "users:manage", "invitations:read", "invitations:manage"]);
  assert.deepEqual(people.map((p) => p.text), ["Manage members and invitations"]);
  assert.deepEqual([...people[0]!.keys].sort(), ["invitations:manage", "invitations:read", "users:manage", "users:read"]);

  const partial = describePermissions(["users:read", "users:manage", "invitations:read"]);
  assert.equal(partial.length, 3, "a partial hold is never rounded up to the group phrase");
  assert.ok(partial.every((p) => p.text !== "Manage members and invitations"));
  assert.deepEqual(partial.map((p) => p.keys), [["users:read"], ["users:manage"], ["invitations:read"]], "group key order");
  assert.deepEqual(partial.map((p) => p.text), ["users:read", "users:manage", "invitations:read"].map(permissionSentence));
  examined += 2;
});

test("rule 3: every read key of a group and nothing else gives the group's view phrase", () => {
  const view = describePermissions(["users:read", "invitations:read"]);
  assert.deepEqual(view.map((p) => p.text), ["See members and invitations"]);
  // a one-key group has no view phrase: its single key gets its own sentence
  const one = describePermissions(["audit:read"]);
  assert.deepEqual(one.map((p) => p.text), ["Read the audit log"]);
  // read set plus one non-read key is rule 4, not rule 3
  assert.equal(describePermissions(["users:read", "invitations:read", "users:manage"]).length, 3);
  examined += 3;
});

test("groups come in PERMISSION_GROUPS order whatever the input order; unknown keys come last, in input order", () => {
  const out = describePermissions(["zzz:unknown", "audit:read", "aaa:unknown", "users:read"]);
  assert.deepEqual(out.map((p) => p.keys[0]), ["users:read", "audit:read", "zzz:unknown", "aaa:unknown"]);
  assert.deepEqual(out.map((p) => p.unknown === true), [false, false, true, true]);
  examined++;
});

test("an unknown key is returned RAW and flagged; known keys are not flagged; keys are used exactly as given", () => {
  const out = describePermissions(["widgets:fly", " users:read", "USERS:READ", ""]);
  assert.equal(out.length, 4, "no trim, no case folding: all four are unknown");
  for (const p of out) {
    assert.equal(p.unknown, true);
    assert.equal(p.text, p.keys[0], "text is the key verbatim");
  }
  assert.deepEqual(out.map((p) => p.text), ["widgets:fly", " users:read", "USERS:READ", ""]);
  assert.equal(describePermissions(["users:read"])[0]!.unknown, undefined);
  examined += 2;
});

test("describePermissions([]) is []; permissionSentence gives the sentence or the key itself", () => {
  assert.deepEqual(describePermissions([]), []);
  assert.equal(permissionSentence("users:read"), PERMISSION_WORDS["users:read"]!.sentence);
  assert.equal(permissionSentence("widgets:fly"), "widgets:fly");
  assert.equal(permissionSentence(""), "");
  examined += 3;
});

test("a duplicate counts once", () => {
  const out = describePermissions(["audit:read", "audit:read"]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0]!.keys, ["audit:read"]);
});

test("drift 6: the test says how many keys and cases it examined, and zero is a failure", () => {
  console.log(`permission-words: examined ${examined} keys and cases`);
  assert.ok(examined > 0);
});
