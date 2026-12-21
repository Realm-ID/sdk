/**
 * SPEC §7.5 `me.search` (ADDED 2026-12-21, NOT BUILT): `GET /me/search?q=…&limit=…`, the console's
 * Cmd K search for any signed-in person. RED FIRST: `MeClient.search` and the `MeSearchResponse` /
 * `MeSearchItem` types do not exist yet.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import type { RequestOptions } from "@realm-id/sdk/internal";

import { MeClient } from "./me.js";
import type { MeSearchItem, MeSearchResponse } from "./index.js";
import type { HttpLike } from "./transport.js";

function makeHttp(response: unknown): { http: HttpLike; calls: RequestOptions[] } {
  const calls: RequestOptions[] = [];
  const http: HttpLike = {
    async request<T>(opts: RequestOptions): Promise<T> {
      calls.push(opts);
      return response as T;
    },
  };
  return { http, calls };
}

// Wire names verbatim, in the issuer's order (prefix match first, platforms before organizations).
const WIRE: MeSearchResponse = {
  items: [
    { kind: "platform", id: "realm-acme", display_name: "Acme", slug: "acme" },
    { kind: "organization", id: "t-1", display_name: "Northwind", tenant_code: "NW-1",
      platform_id: "realm-acme", platform_display_name: "Acme", via: "platform" },
    { kind: "organization", id: "t-2", display_name: "Delta Ops",
      platform_id: "realm-other", platform_display_name: "Other", via: "membership" },
  ],
};

describe("me.search (SPEC §7.5)", () => {
  it("sends GET /me/search with q exactly as given and no limit unless asked", async () => {
    const { http, calls } = makeHttp(WIRE);
    await new MeClient(http).search("  Delta ");
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.method, "GET");
    assert.equal(calls[0]!.path, "/me/search");
    assert.equal(calls[0]!.query?.["q"], "  Delta ", "q is sent as given (the issuer trims it)");
    assert.equal(calls[0]!.query?.["limit"], undefined);
  });

  it("forwards opts.limit as the limit query parameter", async () => {
    const { http, calls } = makeHttp(WIRE);
    await new MeClient(http).search("nw", { limit: 5 });
    assert.equal(String(calls[0]!.query?.["limit"]), "5");
  });

  it("returns the issuer's items verbatim, in the issuer's order (the SDK does not re-sort)", async () => {
    const { http } = makeHttp(WIRE);
    const out = await new MeClient(http).search("a");
    assert.deepEqual(out, WIRE);
    assert.deepEqual(out.items.map((i) => i.id), ["realm-acme", "t-1", "t-2"]);
  });

  it("a blank q is sent, not short-circuited: the issuer answers 200 with no items", async () => {
    const { http, calls } = makeHttp({ items: [] });
    const out = await new MeClient(http).search("");
    assert.equal(calls.length, 1, "the SDK must not decide the answer for the issuer");
    assert.deepEqual(out.items, []);
  });

  it("MeSearchItem carries organizations' via and platforms' slug (compile-time pin)", () => {
    const org: MeSearchItem = { kind: "organization", id: "t", display_name: "d", via: "membership" };
    const platform: MeSearchItem = { kind: "platform", id: "p", display_name: "d", slug: "s" };
    assert.equal(org.via, "membership");
    assert.equal(platform.slug, "s");
  });
});
