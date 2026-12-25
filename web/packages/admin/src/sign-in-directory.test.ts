import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { AdminTenantsClient } from "./tenants.js";
import { SSODomainsClient } from "./sso-domains.js";
import { realmFetchAsHttpClient, type BulkStatusOutcome, type BulkStatusResult } from "./index.js";
import type { RequestOptions } from "@realm-id/sdk/internal";

function recording(answer: (opts: RequestOptions) => unknown) {
  const calls: unknown[] = [];
  const http = {
    async request<T>(opts: RequestOptions): Promise<T> {
      calls.push([opts.method, opts.path, opts.body]);
      return answer(opts) as T;
    },
  };
  return { http: http as never, calls };
}

describe("admin.tenants.signIn (SPEC §18.1)", () => {
  it("SPEC18_calls: the four calls are inherited from the bundled SDK and keep -1", async () => {
    const { http, calls } = recording((o) =>
      o.path.endsWith("/preview")
        ? { domain: "globex.example", people: 1, shut_out_elsewhere: -1 }
        : { available: ["company"], domains: [{ domain: "globex.example", checked: true, ready: -1 }] },
    );
    const s = new AdminTenantsClient(http, "r-1").signIn;
    assert.equal((await s.domains("t1")).domains[0]?.ready, -1);
    assert.equal((await s.preview("t1", "globex.example", "company")).shut_out_elsewhere, -1);
    await s.setDomain("t1", "globex.example", { accounts: "company" });
    await s.removeChoice("t1", "globex.example");
    assert.deepEqual(calls, [
      ["GET", "/tenants/t1/sign-in/domains", undefined],
      ["GET", "/tenants/t1/sign-in/domains/globex.example/preview", undefined],
      ["PUT", "/tenants/t1/sign-in/domains/globex.example", { accounts: "company" }],
      ["DELETE", "/tenants/t1/sign-in/domains/globex.example", undefined],
    ]);
  });

  it("SPEC18_calls: the platform clears the owner's old link", async () => {
    const { http, calls } = recording(() => ({ status: "cleared", providers: ["microsoft"] }));
    const got = await new AdminTenantsClient(http, "r-1").signIn.clearOwnerLink("t1");
    assert.deepEqual(got.providers, ["microsoft"]);
    assert.deepEqual(calls, [["POST", "/tenants/t1/sign-in/owner-link/clear", undefined]]);
  });
});

describe("a role that waits, and an owner who changed meanwhile (SPEC §18.5)", () => {
  it("SPEC18_refusal: the bulk outcomes are typed and handed on", async () => {
    const { http } = recording(() => ({ results: [{ user_id: "u1", outcome: "refused_not_signed_in_yet" }, { user_id: "u2", outcome: "refused_platform_bot" }] }));
    const want: BulkStatusOutcome[] = ["refused_not_signed_in_yet", "refused_platform_bot"];
    const out: BulkStatusResult = await new AdminTenantsClient(http, "r-1").users.bulkStatus("t1", ["u1", "u2"], "suspended");
    assert.deepEqual(out.results.map((r) => r.outcome), want);
  });

  it("SPEC18_refusal: both codes survive the browser transport", async () => {
    for (const code of ["not_signed_in_yet", "owner_changed"]) {
      const realm = { fetch: async () => new Response(JSON.stringify({ error: { code, message: "m" } }), { status: 409, headers: { "content-type": "application/json" } }) };
      const http = realmFetchAsHttpClient(realm as never, { baseUrl: "https://bff.test" });
      await assert.rejects(http.request({ method: "PATCH", path: "/x" }), (e: unknown) => (e as { code?: string }).code === code);
    }
  });
});

describe("admin.ssoDomains approve and reject (SPEC §18.5)", () => {
  it("SPEC18_calls: a yes or no names the request and says what it did", async () => {
    const { http, calls } = recording(() => ({ id: "g1", answered: "request" }));
    const c = new SSODomainsClient(http, "p1");
    const at = "2027-01-03T10:00:00Z";
    const approved = await c.approve("g1", { requestedAt: at });
    assert.equal(approved.answered, "request");
    await c.reject("g1", "not yours", { requestedAt: at });
    await c.reject("g1", undefined, { requestedAt: at });
    await c.approve("g1");
    await c.reject("g1");
    assert.deepEqual(calls, [
      ["POST", "/platforms/p1/sso-domains/g1/approve", { requested_at: at }],
      ["POST", "/platforms/p1/sso-domains/g1/reject", { reason: "not yours", requested_at: at }],
      ["POST", "/platforms/p1/sso-domains/g1/reject", { requested_at: at }],
      ["POST", "/platforms/p1/sso-domains/g1/approve", undefined],
      ["POST", "/platforms/p1/sso-domains/g1/reject", undefined],
    ]);
  });
});
