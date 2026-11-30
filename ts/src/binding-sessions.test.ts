import { test } from "node:test";
import { createMemorySessionStore } from "./session-store.js";
import { strict as assert } from "node:assert";
import { createRealm } from "./realm.js";
import { RealmError } from "./errors.js";
import { isPlatformMint } from "./auth-mint-helpers.test.js";

// Records the last non-login request's method/url/body so each test can assert
// the wire. The /auth/login leg always mints the platform token "pt_x".
function mkFetch(status: number, body: unknown, sink?: { method?: string; url?: string; body?: unknown }): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    if (isPlatformMint(url, init)) {
      return new Response(JSON.stringify({ status: "ok", subject_type: "platform", refresh_token: "rtok-platform", access_token: "pt_x", expires_in: 300 }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    if (sink) {
      sink.method = init?.method;
      sink.url = url;
      sink.body = init?.body ? JSON.parse(init.body as string) : undefined;
    }
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

const cfg = { realmId: "r", apiKey: "rk_live_x", baseUrl: "https://auth.test" };

test("sessions.revokeUser: POST /tenants/{id}/users/{uid}/sessions/revoke", async () => {
  const sink: { method?: string; url?: string } = {};
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, { status: "ok", revoked: 3 }, sink) });
  const out = await realm.sessions.revokeUser("t1", "u9");
  assert.equal(sink.method, "POST");
  assert.match(sink.url!, /\/tenants\/t1\/users\/u9\/sessions\/revoke$/);
  assert.equal(out.revoked, 3);
});

test("sessions.revokeAll: POST /platforms/{realmId}/sessions/revoke-all", async () => {
  const sink: { url?: string } = {};
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, { status: "ok", revoked: 42 }, sink) });
  const out = await realm.sessions.revokeAll();
  assert.match(sink.url!, /\/platforms\/r\/sessions\/revoke-all$/);
  assert.equal(out.revoked, 42);
});

test("users.delinkContact: POST .../contacts/{contactId}/delink", async () => {
  const sink: { method?: string; url?: string; body?: unknown } = {};
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, {
    status: "delinked", contact_id: "c7", revoked_bindings: 1, reason: "not_this_person",
    passkeys_revoked: 2, sessions_revoked: 3, disowned: { method: "microsoft", provider_uid: "ms-uid-9" },
  }, sink) });
  // ADR-126 O-9 / P1 (SPEC §16): reason and method are REQUIRED and sent as the body.
  const out = await realm.tenants.users.delinkContact("t1", "u1", "c7", { reason: "not_this_person", method: "microsoft" });
  assert.equal(sink.method, "POST");
  assert.match(sink.url!, /\/tenants\/t1\/users\/u1\/contacts\/c7\/delink$/);
  assert.deepEqual(sink.body, { reason: "not_this_person", method: "microsoft" });
  assert.equal(out.status, "delinked");
  assert.equal(out.revoked_bindings, 1);
  assert.equal(out.reason, "not_this_person");
  assert.equal(out.passkeysRevoked, 2);
  assert.equal(out.sessionsRevoked, 3);
  assert.deepEqual(out.disowned, { method: "microsoft", providerUid: "ms-uid-9" });
});

// S8 (ADR-126 R3-Q3 / RQ-B): the no-op answer decodes disowned to null, counts 0.
test("users.delinkContact: the no-op answer decodes disowned: null with zero counts", async () => {
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, {
    status: "delinked", contact_id: "c7", revoked_bindings: 0, reason: "not_this_person", passkeys_revoked: 0, sessions_revoked: 0, disowned: null,
  }) });
  const out = await realm.tenants.users.delinkContact("t1", "u1", "c7", { reason: "not_this_person", method: "github" });
  assert.equal(out.disowned, null);
  assert.equal(out.passkeysRevoked, 0);
  assert.equal(out.sessionsRevoked, 0);
});

// S7 (ADR-126 K): reason only when set, never a method; counts decoded.
test("users.updateContact: sends reason only when set, never a method; decodes the counts", async () => {
  const plainSink: { body?: unknown } = {};
  const plain = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, { id: "u9", passkeys_revoked: 0, sessions_revoked: 0, disowned: [] }, plainSink) });
  const p = await plain.tenants.users.updateContact("t1", "u9", { email: "a@x.test" });
  assert.deepEqual(plainSink.body, { email: "a@x.test" });
  assert.equal(p.user.id, "u9");
  assert.equal(p.passkeysRevoked, 0);
  assert.equal(p.sessionsRevoked, 0);

  const sink: { body?: unknown } = {};
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, { id: "u9", passkeys_revoked: 2, sessions_revoked: 3, disowned: [] }, sink) });
  const out = await realm.tenants.users.updateContact("t1", "u9", { email: "a@x.test", reason: "not_this_person" });
  assert.deepEqual(sink.body, { email: "a@x.test", reason: "not_this_person" });
  assert.equal(out.passkeysRevoked, 2);
  assert.equal(out.sessionsRevoked, 3);
});

// S9 (ADR-126 OQ-i): disowned is an ARRAY of {method, providerUid}; [] stays [].
test("users.updateContact: decodes the disowned ARRAY; [] is an empty list, never null", async () => {
  const two = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, {
    id: "u9", passkeys_revoked: 1, sessions_revoked: 1,
    disowned: [{ method: "google", provider_uid: "g1" }, { method: "microsoft", provider_uid: "m2" }],
  }) });
  const a = await two.tenants.users.updateContact("t1", "u9", { email: "a@x.test", reason: "not_this_person" });
  assert.deepEqual(a.disowned, [{ method: "google", providerUid: "g1" }, { method: "microsoft", providerUid: "m2" }]);
  const none = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, { id: "u9", passkeys_revoked: 0, sessions_revoked: 0, disowned: [] }) });
  const b = await none.tenants.users.updateContact("t1", "u9", { email: "a@x.test" });
  assert.deepEqual(b.disowned, []);
});

test("users.handBack: POST .../hand-back with {from_user_id}", async () => {
  const sink: { body?: unknown } = {};
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, { status: "handed_back", user_id: "old", email: "u@corp.test" }, sink) });
  const out = await realm.tenants.users.handBack("t1", "old", "new");
  assert.deepEqual(sink.body, { from_user_id: "new" });
  assert.equal(out.user_id, "old");
  assert.equal(out.email, "u@corp.test");
});

test("driftReviews.reject: soft (no body) then rejectHard sends {hard:true}", async () => {
  const softSink: { body?: unknown } = {};
  const soft = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, { id: "rv1", status: "rejected", mode: "soft" }, softSink) });
  const s = await soft.tenants.driftReviews.reject("t1", "rv1");
  assert.equal(s.mode, "soft");
  assert.equal(softSink.body, undefined);

  const hardSink: { body?: unknown } = {};
  const hard = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, { id: "rv1", status: "rejected", mode: "hard", parked: true, revoked_bindings: 2, passkeys_revoked: 4, sessions_revoked: 5 }, hardSink) });
  const h = await hard.tenants.driftReviews.rejectHard("t1", "rv1");
  assert.equal(h.mode, "hard");
  assert.equal(h.parked, true);
  assert.equal(h.revoked_bindings, 2);
  // ADR-126 J: both counts of the hard reject are decoded.
  assert.equal(h.passkeysRevoked, 4);
  assert.equal(h.sessionsRevoked, 5);
  assert.deepEqual(hardSink.body, { hard: true });
});

test("auth.listAuthenticators: GET /auth/mfa/authenticators", async () => {
  const sink: { method?: string; url?: string } = {};
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, {
    authenticators: [{ type: "totp", confirmed: true, created_at: 1000, confirmed_at: 1001 }],
    backup_codes_remaining: 8,
  }, sink) });
  const out = await realm.withUserToken("u-jwt").auth.listAuthenticators({ });
  assert.equal(sink.method, "GET");
  assert.match(sink.url!, /\/auth\/mfa\/authenticators$/);
  assert.equal(out.backup_codes_remaining, 8);
  assert.equal(out.authenticators[0]!.type, "totp");
});

test("auth.regenerateRecoveryCodes: POST /auth/mfa/recovery/regenerate", async () => {
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(200, { status: "ok", recovery_codes: ["aaaa-1111", "bbbb-2222"] }) });
  const out = await realm.withUserToken("u-jwt").auth.regenerateRecoveryCodes({ });
  assert.equal(out.status, "ok");
  assert.equal(out.recovery_codes.length, 2);
});

test("auth.regenerateRecoveryCodes: 412 surfaces mfa_required", async () => {
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: mkFetch(412, { error: "fresh TOTP required", code: "mfa_required" }) });
  await assert.rejects(() => realm.withUserToken("u-jwt").auth.regenerateRecoveryCodes({ }),
    (e: Error) => e instanceof RealmError && e.code === "mfa_required");
});

test("login: contact_admin_required (409, flat envelope) decodes to code", async () => {
  // The platform_api_key leg mints the token; the user provider_token leg 409s
  // with the real issuer FLAT envelope: { "error": "<msg string>", "code": ... }.
  const realm = createRealm({ sessionStore: createMemorySessionStore(), ...cfg, fetch: (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    const gt = init?.body ? (JSON.parse(init.body as string) as { grant_type?: string }).grant_type : undefined;
    if (isPlatformMint(url, init) && gt === "platform_api_key") {
      return new Response(JSON.stringify({ status: "ok", subject_type: "platform", refresh_token: "rtok-platform", access_token: "pt_x", expires_in: 300 }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({ error: "this identifier is managed by your organisation; contact your admin", code: "contact_admin_required" }),
      { status: 409, headers: { "content-type": "application/json" } });
  }) as typeof fetch });
  await assert.rejects(() => realm.auth.login({ method: "google", providerToken: "x", tenantId: "t1" }),
    (e: Error) => e instanceof RealmError && e.code === "contact_admin_required");
});
