import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { AdminUsersClient, AdminDriftReviewsClient } from "./user-binding.js";
import type { HttpLike } from "./transport.js";
import type { RequestOptions } from "@realm-id/sdk/internal";

interface Captured {
  opts: RequestOptions;
}

function makeHttp(response: unknown): { http: HttpLike; calls: Captured[] } {
  const calls: Captured[] = [];
  const http: HttpLike = {
    async request<T>(opts: RequestOptions): Promise<T> {
      calls.push({ opts });
      return response as T;
    },
  };
  return { http, calls };
}

/** The extended clients take the bundled-sdk `HttpClient` nominal type; the
 *  duck-typed HttpLike stub satisfies it structurally. */
function asSdkHttp(http: HttpLike): ConstructorParameters<typeof AdminUsersClient>[0] {
  return http as unknown as ConstructorParameters<typeof AdminUsersClient>[0];
}

describe("AdminUsersClient (ADR-080)", () => {
  it("delinkContact POSTs the delink path and encodes ids", async () => {
    const { http, calls } = makeHttp({
      status: "delinked", contact_id: "c1", revoked_bindings: 2, reason: "not_this_person",
      passkeys_revoked: 2, sessions_revoked: 3, disowned: { method: "microsoft", provider_uid: "ms-uid-9" },
    });
    const client = new AdminUsersClient(asSdkHttp(http));
    // ADR-126 O-9 / P1 (SPEC §16): reason and method are REQUIRED and sent as the body.
    const out = await client.delinkContact("t 1", "u/2", "c1", { reason: "not_this_person", method: "microsoft" });
    assert.equal(out.status, "delinked");
    assert.equal(out.contact_id, "c1");
    assert.equal(out.revoked_bindings, 2);
    assert.equal(out.passkeysRevoked, 2);
    assert.equal(out.sessionsRevoked, 3);
    assert.deepEqual(out.disowned, { method: "microsoft", providerUid: "ms-uid-9" });
    assert.equal(calls[0]!.opts.method, "POST");
    assert.equal(calls[0]!.opts.path, "/tenants/t%201/users/u%2F2/contacts/c1/delink");
    assert.deepEqual(calls[0]!.opts.body, { reason: "not_this_person", method: "microsoft" });
  });

  // RQ-B / R3-Q3: the no-op answer decodes disowned to null.
  it("delinkContact decodes the no-op answer: disowned null, counts 0", async () => {
    const { http } = makeHttp({ status: "delinked", contact_id: "c1", revoked_bindings: 0, reason: "not_this_person", passkeys_revoked: 0, sessions_revoked: 0, disowned: null });
    const out = await new AdminUsersClient(asSdkHttp(http)).delinkContact("t1", "u1", "c1", { reason: "not_this_person", method: "github" });
    assert.equal(out.disowned, null);
    assert.equal(out.passkeysRevoked, 0);
    assert.equal(out.sessionsRevoked, 0);
  });

  it("delinkContact decodes `reason` exactly as the wire carries it and never fills it from the request", async () => {
    const without = makeHttp({ status: "delinked", contact_id: "c1", revoked_bindings: 0, disowned: null });
    const a = await new AdminUsersClient(asSdkHttp(without.http)).delinkContact("t1", "u1", "c1", { reason: "not_this_person", method: "github" });
    assert.equal(a.reason, undefined);
    const withR = makeHttp({ status: "delinked", contact_id: "c1", revoked_bindings: 0, reason: "not_this_person", disowned: null });
    const b = await new AdminUsersClient(asSdkHttp(withR.http)).delinkContact("t1", "u1", "c1", { reason: "not_this_person", method: "github" });
    assert.equal(b.reason, "not_this_person");
  });

  // W5 (ADR-126 OQ-i, SPEC §16.1): updateContact decodes `disowned` as an ARRAY; [] stays [].
  it("updateContact decodes the disowned ARRAY of {method, providerUid}; [] is [] never null", async () => {
    const two = makeHttp({ id: "u1", passkeys_revoked: 1, sessions_revoked: 1, disowned: [{ method: "google", provider_uid: "g1" }, { method: "microsoft", provider_uid: "m2" }] });
    const a = await new AdminUsersClient(asSdkHttp(two.http)).updateContact("t1", "u1", { email: "a@x.test", reason: "not_this_person" } as never);
    assert.equal(a.user.id, "u1");
    assert.deepEqual(a.disowned, [{ method: "google", providerUid: "g1" }, { method: "microsoft", providerUid: "m2" }]);
    assert.deepEqual(two.calls[0]!.opts.body, { email: "a@x.test", reason: "not_this_person" });
    const none = makeHttp({ id: "u1", passkeys_revoked: 0, sessions_revoked: 0, disowned: [] });
    const b = await new AdminUsersClient(asSdkHttp(none.http)).updateContact("t1", "u1", { email: "a@x.test" });
    assert.deepEqual(b.disowned, []);
  });

  it("handBack POSTs from_user_id to the hand-back path", async () => {
    const { http, calls } = makeHttp({ status: "handed_back", user_id: "u1", email: "a@b.com" });
    const client = new AdminUsersClient(asSdkHttp(http));
    const out = await client.handBack("t1", "u1", "u9");
    assert.equal(out.status, "handed_back");
    assert.equal(out.email, "a@b.com");
    assert.equal(calls[0]!.opts.method, "POST");
    assert.equal(calls[0]!.opts.path, "/tenants/t1/users/u1/hand-back");
    assert.deepEqual(calls[0]!.opts.body, { from_user_id: "u9" });
  });

  it("inherits the base UsersClient surface (e.g. get)", async () => {
    const { http, calls } = makeHttp({ id: "u1" });
    const client = new AdminUsersClient(asSdkHttp(http));
    await client.get("t1", "u1");
    assert.equal(calls[0]!.opts.method, "GET");
    assert.equal(calls[0]!.opts.path, "/tenants/t1/users/u1");
  });
});

describe("AdminDriftReviewsClient (ADR-080)", () => {
  it("rejectHard POSTs { hard: true } to the reject path", async () => {
    const { http, calls } = makeHttp({ id: "r1", status: "rejected", mode: "hard", parked: true, revoked_bindings: 1, passkeys_revoked: 4, sessions_revoked: 5 });
    const client = new AdminDriftReviewsClient(asSdkHttp(http));
    const out = await client.rejectHard("t1", "r1");
    // ADR-126 J: both counts are decoded.
    assert.equal(out.passkeysRevoked, 4);
    assert.equal(out.sessionsRevoked, 5);
    assert.equal(out.mode, "hard");
    assert.equal(out.parked, true);
    assert.equal(out.revoked_bindings, 1);
    assert.equal(calls[0]!.opts.method, "POST");
    assert.equal(calls[0]!.opts.path, "/tenants/t1/contact-drift-reviews/r1/reject");
    assert.deepEqual(calls[0]!.opts.body, { hard: true });
  });

  it("inherits the soft reject (no body) from the base class", async () => {
    const { http, calls } = makeHttp({ id: "r1", status: "rejected", mode: "soft" });
    const client = new AdminDriftReviewsClient(asSdkHttp(http));
    await client.reject("t1", "r1");
    assert.equal(calls[0]!.opts.method, "POST");
    assert.equal(calls[0]!.opts.path, "/tenants/t1/contact-drift-reviews/r1/reject");
    assert.equal(calls[0]!.opts.body, undefined);
  });
});

describe("AdminUsersClient (ADR-111): the admin console's password calls are inherited from the sdk", () => {
  // web-admin's transport has ALREADY unwrapped GoFr's `{data}` envelope, so the
  // sdk decoder must accept the bare body (it also accepts the wrapped one).
  it("sendPasswordReset POSTs the password-reset path with no body and returns the masked address", async () => {
    const { http, calls } = makeHttp({ status: "sent", to: "a***@example.com", expires_at: "2026-10-16T10:30:00Z" });
    const client = new AdminUsersClient(asSdkHttp(http));
    const out = await client.sendPasswordReset("t 1", "u/2");
    assert.deepEqual(out, { status: "sent", to: "a***@example.com", expires_at: "2026-10-16T10:30:00Z" });
    assert.equal(calls[0]!.opts.method, "POST");
    assert.equal(calls[0]!.opts.path, "/tenants/t%201/users/u%2F2/password-reset");
    assert.equal(calls[0]!.opts.body, undefined);
  });

  it("setCredentials PUTs only the fields that are set", async () => {
    const { http, calls } = makeHttp(undefined);
    const client = new AdminUsersClient(asSdkHttp(http));
    await client.setCredentials("t1", "u1", { username: "alice", password: "" });
    assert.equal(calls[0]!.opts.method, "PUT");
    assert.equal(calls[0]!.opts.path, "/tenants/t1/users/u1/credentials");
    assert.deepEqual(calls[0]!.opts.body, { username: "alice" });
  });
});
