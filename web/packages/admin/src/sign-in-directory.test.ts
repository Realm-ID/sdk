import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { AdminTenantsClient } from "./tenants.js";
import type { RequestOptions } from "@realm-id/sdk/internal";

describe("admin.tenants.signIn (SPEC §18)", () => {
  it("SPEC18_calls: is inherited from the bundled SDK and keeps -1", async () => {
    const paths: string[] = [];
    const http = {
      async request<T>(opts: RequestOptions): Promise<T> {
        paths.push(`${opts.method} ${opts.path}`);
        return { items: [], accepted_domains: [], members: { ready: -1 } } as T;
      },
    };
    const client = new AdminTenantsClient(http as never, "r-1");
    const got = await client.signIn.directories("t1");
    assert.equal(got.members?.ready, -1);
    assert.deepEqual(paths, ["GET /tenants/t1/sign-in/directories"]);
  });

  it("SPEC18_calls: includes a checked domain", async () => {
    const calls: unknown[] = [];
    const http = {
      async request<T>(opts: RequestOptions): Promise<T> {
        calls.push([opts.method, opts.path, opts.body]);
        return { items: [], accepted_domains: [], domains: [{ domain: "de.globex.example", checked: true, included: true, people_only_here: -1 }] } as T;
      },
    };
    const client = new AdminTenantsClient(http as never, "r-1");
    const got = await client.signIn.includeDomain("t1", "d1", "de.globex.example");
    assert.equal(got.domains?.[0]?.included, true);
    assert.deepEqual(calls, [["POST", "/tenants/t1/sign-in/directories/d1/domains", { domain: "de.globex.example" }]]);
  });

  it("SPEC18_calls: the platform clears the owner's old link", async () => {
    const paths: string[] = [];
    const http = {
      async request<T>(opts: RequestOptions): Promise<T> {
        paths.push(`${opts.method} ${opts.path}`);
        return { status: "cleared", provider: "microsoft" } as T;
      },
    };
    const client = new AdminTenantsClient(http as never, "r-1");
    assert.equal((await client.signIn.clearOwnerLink("t1")).status, "cleared");
    assert.deepEqual(paths, ["POST /tenants/t1/sign-in/owner-link/clear"]);
  });
});
