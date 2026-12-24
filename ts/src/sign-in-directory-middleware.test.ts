// SPEC §18: the middleware passes not_opened and the refusal's three fields on to the browser.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { createRealm } from "./realm.js";
import { createMemorySessionStore } from "./session-store.js";
import { isPlatformMint } from "./auth-mint-helpers.test.js";

class Res {
  statusCode = 200;
  headers: Record<string, unknown> = {};
  chunks: string[] = [];
  headersSent = false;
  setHeader(n: string, v: unknown) { this.headers[n.toLowerCase()] = v; }
  getHeader(n: string) { return this.headers[n.toLowerCase()]; }
  end(c?: string) { if (c) this.chunks.push(c); this.headersSent = true; }
  writeHead(s: number) { this.statusCode = s; }
  get body() { return this.chunks.join(""); }
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function call(url: string, body: unknown, issuer: (path: string) => Response) {
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    if (isPlatformMint(u, init)) return reply(200, { status: "ok", subject_type: "platform", access_token: "pt", expires_in: 300 });
    return issuer(new URL(u).pathname);
  }) as typeof fetch;
  const realm = createRealm({ sessionStore: createMemorySessionStore(), realmId: "r1", apiKey: "rk_live_x",
    baseUrl: "https://auth.test", origin: "https://app.test", fetch: fetchFn });
  const res = new Res();
  realm.middleware({ tokenDelivery: "body" })({ url, method: "POST", headers: { "content-type": "application/json" }, body } as never, res as never, () => {});
  for (let i = 0; i < 100 && !res.headersSent; i++) await new Promise((r) => setTimeout(r, 10));
  return res;
}

test("SPEC18_marks: the login answer carries not_opened to the browser", async () => {
  const res = await call("/login", { method: "google", provider_token: "x" }, () =>
    reply(200, {
      refresh_token: "r", expires_in: 900, user: { id: "u1" },
      tenants: [
        { tenant_id: "t1", role: "member", directory_sign_in_required: true, directory: { provider: "microsoft", domain: "globex.example" } },
        { tenant_id: "t2", role: "member" },
      ],
      not_opened: [{ tenant_id: "t3", display_name: "Initech", code: "contact_admin_required" }],
    }));
  assert.equal(res.statusCode, 200);
  const got = JSON.parse(res.body);
  // SPEC §18.4: one spelling on the wire, snake_case; the camelCase names stay inside the SDKs.
  assert.deepEqual(got.not_opened, [{ tenant_id: "t3", display_name: "Initech", code: "contact_admin_required" }]);
  assert.equal(got.tenants[0].directory_sign_in_required, true);
  assert.deepEqual(got.tenants[0].directory, { provider: "microsoft", domain: "globex.example" });
  assert.equal("directorySignInRequired" in got.tenants[0], false);
  assert.equal("directory_sign_in_required" in got.tenants[1], false);
});

test("SPEC18_refusal: a refused refresh hands the three fields on, session kept", async () => {
  const res = await call("/token", { refresh_token: "rt", tenant_id: "t1" }, () =>
    reply(403, { error: { code: "directory_sign_in_required", message: "m", tenant_id: "t1", provider: "microsoft", domain: "globex.example" } }));
  assert.equal(res.statusCode, 403);
  const got = JSON.parse(res.body);
  assert.equal(got.error.code, "directory_sign_in_required");
  assert.deepEqual([got.tenant_id, got.provider, got.domain], ["t1", "microsoft", "globex.example"]);
});

test("SPEC18_refusal: an absent provider stays absent in the browser's answer and mark", async () => {
  const refused = await call("/token", { refresh_token: "rt", tenant_id: "t1" }, () =>
    reply(403, { error: { code: "directory_sign_in_required", message: "m", tenant_id: "t1", domain: "globex.example" } }));
  assert.equal("provider" in JSON.parse(refused.body), false);
  const signedIn = await call("/login", { method: "google", provider_token: "x" }, () =>
    reply(200, {
      refresh_token: "r", expires_in: 900, user: { id: "u1" },
      tenants: [{ tenant_id: "t1", role: "member", directory_sign_in_required: true, directory: { domain: "globex.example" } }, { tenant_id: "t2", role: "member" }],
    }));
  assert.deepEqual(JSON.parse(signedIn.body).tenants[0].directory, { domain: "globex.example" });
});
