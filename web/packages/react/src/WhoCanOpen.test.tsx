/**
 * `<WhoCanOpen/>` (SPEC §18.7): every state of the card, the preview before a yes, the fresh code, the
 * exceptions, the lists of names and "Clear old sign-in". Acme is the platform, Globex the organization.
 */

import "./device-dom.js"; // first: jsdom globals before react-dom
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createElement, act } from "react";
import { R, mount, settle, click, withRealm, type Mounted } from "./device-test-harness.js";

const open: Mounted[] = [];
afterEach(async () => { for (const m of open.splice(0)) await m.unmount(); });

const fail = (code: string, status: number, details: Record<string, unknown> = {}) =>
  Object.assign(new Error(code), { name: "RealmError", code, httpStatus: status, details });

const com = () => ({
  domain: "globex.com", checked: true, accounts: "microsoft", directory_id: "7f3c-dir", since: "2027-01-03T10:00:00Z",
  people: 15, ready: 10, with_password: 3, to_clear: 1, people_only_here: 15,
});
const de = () => ({ domain: "globex.de", checked: true, people: 15, ready: 3, with_password: 12, to_clear: 0, people_only_here: 15 });
const fr = () => ({ domain: "globex.fr", checked: false, people: 3, ready: 0, with_password: 3, to_clear: 0, people_only_here: 3 });
const state = (over: Record<string, unknown> = {}) => ({
  available: ["company", "google", "microsoft"],
  domains: [com(), de(), fr()],
  members: { ready: 9, other_account: 3, not_known: 2, outside_address: 22, no_address: 1, exceptions: 1 },
  ...over,
});
const preview = (over: Record<string, unknown> = {}) => ({
  domain: "globex.de", accounts: "google", people: 15, ready: 3, with_password: 12, to_clear: 2, shut_out_elsewhere: 0, other_ways: 9, ...over,
});

const paged = (rows: () => any[] | Promise<any[]>) => ({
  async page(o: { cursor?: string } = {}) {
    const all = await rows();
    const from = Number(o.cursor ?? 0);
    const items = all.slice(from, from + 50);
    return { items, hasMore: from + 50 < all.length, nextCursor: from + 50 < all.length ? String(from + 50) : undefined };
  },
  async *[Symbol.asyncIterator]() { yield* await rows(); },
});

/** Who stands behind the six numbers above: 15 at globex.de, 3 at globex.fr, 4 elsewhere, 1 without, 1 exception. */
const ways = () => {
  const rows = (n: number, why: string, domain?: string) =>
    Array.from({ length: n }, (_, i) => ({ user_id: `${why}-${domain ?? ""}-${i}`, name: `Way ${why} ${domain ?? ""} ${i}`, why, ...(domain ? { domain } : {}) }));
  return [
    { user_id: "u-priya", name: "Priya Shah", why: "exception" },
    ...rows(15, "no_choice", "globex.de"), ...rows(3, "no_choice", "globex.fr"),
    ...rows(4, "outside_address"), ...rows(1, "no_address"),
  ];
};
const otherWays = (_t: string, o: { domain?: string } = {}) => ways().filter((r: any) => !o.domain || r.domain === o.domain);

function fake(over: Record<string, any> = {}) {
  const calls: any[][] = [];
  const base: Record<string, any> = {
    domains: async () => state(),
    preview: async () => preview(),
    setDomain: async () => state(),
    removeChoice: async () => state(),
    exceptions: () => [{ user_id: "u-priya", name: "Priya Shah", other_ways: ["password"] }],
    membersToClear: () => [],
    membersWithOtherWays: otherWays,
    membersShutOut: () => [],
    membersNotReady: () => [],
    addException: async () => ({ user_id: "u-omar", name: "Omar", other_ways: [] }),
    removeException: async () => ({ status: "removed" }),
    clearOwnerLink: async () => ({ status: "cleared", providers: ["microsoft"] }),
    ...over,
  };
  const lists = ["exceptions", "membersToClear", "membersWithOtherWays", "membersShutOut", "membersNotReady"];
  const signIn: Record<string, any> = {};
  for (const [k, fn] of Object.entries(base)) {
    signIn[k] = (...a: any[]) => {
      calls.push([k, ...a]);
      return lists.includes(k) ? paged(() => fn(...a)) : fn(...a);
    };
  }
  return { signIn, calls, named: (n: string) => calls.filter((c) => c[0] === n) };
}

function realmDouble() {
  const verified: any[] = [];
  const st = { status: "authenticated", user: { id: "u-priya", email: "priya@globex.com" }, tenants: [], currentTenantId: "t1" };
  return {
    verified,
    realm: {
      getState: () => st, onAuthChange: () => () => {}, ready: async () => {},
      device: { completeStepUp: async (c: any, code: string) => { verified.push([c, code]); if (code === "000000") throw fail("mfa_failed", 401); } },
    },
  };
}

async function show(signIn: any, props: Record<string, unknown> = {}, rd = realmDouble()) {
  const m = await mount(withRealm(rd.realm, createElement(R.WhoCanOpen, {
    signIn, tenantId: "t1", organizationName: "Globex", platformName: "Acme", joiningByDomain: true, domainsHref: "/domains", ...props,
  })));
  open.push(m);
  await settle();
  return m;
}

const all = (m: Mounted, sel: string) => Array.from(m.container.querySelectorAll<HTMLElement>(sel));
const nameOf = (e: Element) => e.getAttribute("aria-label") ?? (e.textContent ?? "").trim();
/** An open dialog is modal: its buttons come first. */
const btn = (m: Mounted, name: string) =>
  [...all(m, '[role="dialog"] button, [role="dialog"] a'), ...all(m, "button, a")].find((b) => nameOf(b) === name) ?? null;
const dialog = (m: Mounted) => m.container.querySelector<HTMLElement>('[role="dialog"]');
const dtext = (m: Mounted) => dialog(m)?.textContent ?? "";
const confirmButton = (m: Mounted) => dialog(m)?.querySelector<HTMLButtonElement>("[data-confirm]") ?? null;
const pick = async (m: Mounted, value: string) => { await click(m.container.querySelector(`input[type="radio"][value="${value}"]`)); };
async function type(input: Element | null, value: string) {
  assert.ok(input, "no input");
  const set = Object.getOwnPropertyDescriptor((globalThis as any).window.HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { set.call(input, value); input.dispatchEvent(new (globalThis as any).window.Event("input", { bubbles: true })); });
  await settle();
}
const has = (m: Mounted, s: string) => assert.ok(m.text().includes(s), `missing: ${s}\nin: ${m.text()}`);
const lacks = (m: Mounted, s: string) => assert.ok(!m.text().includes(s), `unexpected: ${s}`);
async function choose(m: Mounted, accounts = "google") { await click(btn(m, "Choose for globex.de")); await pick(m, accounts); }

// ---- the states of the card ----

test("loading: the heading stays over a busy skeleton", async () => {
  const m = await show(fake({ domains: () => new Promise(() => {}) }).signIn);
  assert.equal(m.container.querySelector("h2")?.textContent, "Who can open Globex");
  assert.ok(m.container.querySelector('[aria-busy="true"]'));
});

test("error: the block and Try again, which loads again", async () => {
  let n = 0;
  const f = fake({ domains: async () => { if (n++ === 0) throw fail("server_error", 503); return state(); } });
  const m = await show(f.signIn);
  has(m, "Could not load the sign-in settings of Globex.");
  await click(btn(m, "Try again"));
  has(m, "globex.com");
});

test("no right: one sentence and no call; a 403 says the same", async () => {
  const f = fake();
  const m = await show(f.signIn, { canManage: false });
  has(m, "Only the owner of this organization can see and change this.");
  assert.equal(f.calls.length, 0);
  const refused = await show(fake({ domains: async () => { throw fail("forbidden", 403); } }).signIn);
  has(refused, "Only the owner of this organization can see and change this.");
  assert.equal(btn(refused, "Try again"), null);
});

test("empty: no domain yet", async () => {
  const m = await show(fake({ domains: async () => state({ domains: [] }) }).signIn);
  has(m, "Globex has no domain yet. Add one under Domains; then you can choose who opens Globex with an address there.");
  assert.equal(btn(m, "Go to Domains")?.getAttribute("href"), "/domains");
});

test("platform not opened: a sentence, and no button to choose", async () => {
  const m = await show(fake({ domains: async () => state({ available: [], domains: [de()] }) }).signIn);
  has(m, "Company accounts only is not available yet.");
  assert.equal(btn(m, "Choose for globex.de"), null);
  lacks(m, "waits for you");
});

test("the lines: choice, counts, another way, a domain not proven", async () => {
  const m = await show(fake().signIn);
  has(m, "Only Microsoft accounts of your company");
  has(m, "since 3 January 2027");
  has(m, "directory 7f3c-dir");
  has(m, "15 people · 10 ready · 3 still have a password");
  has(m, "1 old sign-in must be cleared");
  has(m, "24 people can sign in another way:");
  has(m, "18 with an address at a domain with nothing chosen, 4 with an address outside your domains, 1 without an address, 1 exception.");
  has(m, "Not proven or approved yet");
  assert.equal(btn(m, "Prove it: globex.fr")?.getAttribute("href"), "/domains");
  has(m, "Joining by domain is on");
});

test("a waiting domain keeps its line, after a reload too, and with nobody there; it has no close button", async () => {
  const f = fake({ domains: async () => state({ domains: [{ ...de(), people: 0, ready: 0, with_password: 0 }] }) });
  const first = await show(f.signIn);
  has(first, "globex.de waits for you. Nobody can join through it yet.");
  has(first, "0 people have an address there.");
  assert.equal(btn(first, "Close"), null);
  const again = await show(f.signIn);
  has(again, "globex.de waits for you.");
});

test("a count that failed is said, never a zero", async () => {
  const bad = { ...de(), people: -1, ready: -1, with_password: -1, to_clear: -1 };
  const m = await show(fake({ domains: async () => state({ domains: [bad], members: {
    ready: -1, other_account: -1, not_known: -1, outside_address: -1, no_address: -1, exceptions: -1 } }) }).signIn);
  has(m, "We could not count the people this concerns.");
  assert.doesNotMatch(m.text(), /(^|\D)(0|-1|-3) (people|ready|old)/);
  lacks(m, "-1");
});

test("another organization proved the domain; the platform took a choice away", async () => {
  const gone = { ...de(), ended: { at: "2027-01-05T09:00:00Z", side: "platform", from: "google" } };
  const m = await show(fake({ domains: async () => state({ domains: [com(), gone] }) }).signIn, { provenElsewhere: ["globex.com"] });
  has(m, "Another organization has proven globex.com by DNS. Nobody new can join Globex through it. Members go on as before. If it is yours, contact Acme.");
  assert.ok(btn(m, "Take away from globex.com"));
  has(m, "Acme took this away on 5 January 2027.");
});

// ---- choose ----

test("choose: only what is available; no button until the preview answers; names and numbers before the yes", async () => {
  let answer: (v: unknown) => void = () => {};
  const f = fake({
    domains: async () => state({ available: ["company", "google"] }),
    preview: () => new Promise((r) => { answer = r; }),
    membersNotReady: () => [{ user_id: "u-hans", name: "Hans", address: "hans@globex.de", with_password: true }],
  });
  const m = await show(f.signIn);
  await click(btn(m, "Choose for globex.de"));
  assert.deepEqual(all(m, 'input[type="radio"]').map((i) => i.getAttribute("value")), ["company", "google"]);
  assert.equal(f.named("preview").length, 0);
  await pick(m, "google");
  assert.equal(confirmButton(m), null, "no confirm before the preview");
  await act(async () => { answer(preview({ other_ways: 1 })); });
  await settle();
  assert.equal(dialog(m)!.querySelector("h3")?.textContent, "Who may open Globex with an address at globex.de?");
  has(m, "Only Google accounts of your company.");
  has(m, "15 people have an address there: 3 are ready, 12 use a password.");
  has(m, "Their passwords, codes and passkeys stop opening Globex within the time Acme has set, usually 15 minutes.");
  has(m, "From now on people with such an address can join Globex by themselves.");
  has(m, "2 old sign-ins must be cleared afterwards.");
  assert.match(dtext(m), /1 person can still sign in another way/);
  assert.match(dtext(m), /1 exception/);
  has(m, "Does your company use more than one domain at Google?");
  await click(btn(m, "Show the people at globex.de"));
  assert.deepEqual(f.named("membersNotReady")[0]?.slice(1), ["t1", "globex.de", { accounts: "google" }]);
  has(m, "Hans");
  assert.ok(!confirmButton(m)?.className.includes("--danger"), "an ordinary yes is not red");
  await click(confirmButton(m));
  assert.deepEqual(f.named("setDomain")[0]?.slice(1), ["t1", "globex.de", { accounts: "google", directoryId: undefined }]);
  assert.equal(dialog(m), null);
});

test("choose: a page that knows the platform's token time has it said", async () => {
  const m = await show(fake().signIn, { accessTokenMinutes: 5 });
  await click(btn(m, "Choose for globex.de"));
  await pick(m, "google");
  has(m, "Their passwords, codes and passkeys stop opening Globex within 5 minutes.");
});

test("choose: joining off is said instead of the sentence about joining", async () => {
  const m = await show(fake().signIn, { joiningByDomain: false });
  has(m, "Joining by domain is off");
  await choose(m);
  has(m, "Joining by domain is off for Globex.");
  lacks(m, "can join Globex by themselves");
});

test("choose microsoft: the looked-up directory goes back; lockout warning for her own domain", async () => {
  const f = fake({
    domains: async () => state({ domains: [{ ...de(), domain: "globex.com" }] }),
    preview: async () => preview({ domain: "globex.com", accounts: "microsoft", directory_id: "91ab" }),
    exceptions: () => [],
  });
  const m = await show(f.signIn);
  await click(btn(m, "Choose for globex.com"));
  await pick(m, "microsoft");
  has(m, "If Microsoft cannot be reached, you are locked out too. Only Acme can then take this away.");
  await click(confirmButton(m));
  assert.deepEqual(f.named("setDomain")[0]?.[3], { accounts: "microsoft", directoryId: "91ab" });
});

test("choose: nobody ready yet, the button says whom it shuts out and stays", async () => {
  const m = await show(fake({ preview: async () => preview({ ready: 0 }) }).signIn);
  await choose(m);
  has(m, "None of these 15 people has used a Google account of your company here yet. If your company has none, do not choose: they could not open Globex any more.");
  assert.equal(confirmButton(m)?.textContent, "Shut out 15 people until they use such an account");
  assert.ok(confirmButton(m)?.className.includes("realmid-signin__button--danger"), "red");
  assert.equal(confirmButton(m)?.disabled, false);
});

test("choose: people at other domains shut out, with names; the button stays", async () => {
  const f = fake({ preview: async () => preview({ shut_out_elsewhere: 4 }), membersShutOut: () => [{ user_id: "d", name: "Dana", address: "dana@globex.com" }] });
  const m = await show(f.signIn);
  await choose(m);
  has(m, "4 people at your other domains would be shut out too, because the account they use belongs to globex.de.");
  await click(btn(m, "Show the people shut out elsewhere"));
  assert.deepEqual(f.named("membersShutOut")[0]?.slice(1, 4), ["t1", "globex.de", "google"]);
  has(m, "dana@globex.com");
  assert.ok(confirmButton(m));
});

for (const [name, over] of [
  ["a preview count", async () => preview({ shut_out_elsewhere: -1 })],
  ["the domain's people", async () => preview({ people: -1 })],
] as const) {
  test(`choose: ${name} that failed means no button`, async () => {
    const f = fake({ preview: over });
    const m = await show(f.signIn);
    await choose(m);
    has(m, "We could not count the people this concerns.");
    assert.equal(confirmButton(m), null);
    await click(btn(m, "Try again"));
    assert.equal(f.named("preview").length, 2);
  });
}

test("choose: Microsoft knows no directory, or did not answer: no button", async () => {
  const none = await show(fake({ preview: async () => { throw fail("directory_not_available", 409, { reason: "directory_not_found" }); } }).signIn);
  await choose(none, "microsoft");
  has(none, "Microsoft knows no directory for globex.de. Choose Google or any company account.");
  assert.equal(confirmButton(none), null);
  await none.unmount(); open.splice(open.indexOf(none), 1);
  const f = fake({ preview: async () => { throw fail("directory_lookup_failed", 503); } });
  const m = await show(f.signIn);
  await choose(m, "microsoft");
  has(m, "We could not ask Microsoft.");
  assert.equal(confirmButton(m), null);
  await click(btn(m, "Try again"));
  assert.equal(f.named("preview").length, 2);
});

test("choose: an unknown reason reads as not available", async () => {
  const m = await show(fake({ preview: async () => { throw fail("directory_not_available", 409, { reason: "something_new" }); } }).signIn);
  await choose(m);
  has(m, "This choice is not available.");
  assert.equal(confirmButton(m), null);
});

test("choose: she would be locked out: the text, Add me as an exception, no button", async () => {
  let locked = true;
  const f = fake({
    preview: async () => preview(locked ? { locks_you_out: true, reason: "locks_you_out" } : {}),
    addException: async () => { locked = false; return { user_id: "u-priya", other_ways: ["password"] }; },
  });
  const m = await show(f.signIn);
  await choose(m);
  has(m, "The account you are signed in with would no longer open Globex.");
  has(m, "Your own domain, globex.com, accepts Microsoft accounts of globex.de only as long as globex.de accepts them.");
  assert.equal(confirmButton(m), null);
  await click(btn(m, "Add me as an exception"));
  assert.deepEqual(f.named("addException")[0]?.slice(1), ["t1", "u-priya"]);
  assert.ok(confirmButton(m), "the preview is asked again");
});

test("choose: Microsoft names another directory by now: the text, and the numbers again", async () => {
  const f = fake({
    preview: async () => preview({ accounts: "microsoft", directory_id: "old" }),
    setDomain: async () => { throw fail("directory_not_available", 409, { reason: "directory_moved" }); },
  });
  const m = await show(f.signIn);
  await choose(m, "microsoft");
  await click(confirmButton(m));
  has(m, "Microsoft now names another directory for globex.de. Look at the numbers again.");
  assert.equal(f.named("preview").length, 2);
});

test("saving: the button waits and cannot be pressed twice", async () => {
  const f = fake({ setDomain: () => new Promise(() => {}) });
  const m = await show(f.signIn);
  await choose(m);
  await click(confirmButton(m));
  assert.equal(confirmButton(m)?.disabled, true);
  await click(confirmButton(m));
  assert.equal(f.named("setDomain").length, 1);
});

// ---- the fresh code ----

const needCode = () => fail("mfa_required", 412, { mfa_challenge_token: "CHAL", methods: ["totp"], reason: "fresh_required" });

test("fresh code: asked over the dialog, verified, and the same request sent again", async () => {
  let n = 0;
  const f = fake({ setDomain: async () => { if (n++ === 0) throw needCode(); return state(); } });
  const rd = realmDouble();
  const m = await show(f.signIn, {}, rd);
  await choose(m);
  await click(confirmButton(m));
  has(m, "Enter the code from your authenticator app");
  const input = () => m.container.querySelector('input[autocomplete="one-time-code"]');
  await type(input(), "000000");
  await click(btn(m, "Confirm code"));
  has(m, "That code didn't work.");
  assert.equal(f.named("setDomain").length, 1);
  await type(input(), "123456");
  await click(btn(m, "Confirm code"));
  assert.equal(rd.verified[1]?.[0].challengeToken, "CHAL");
  assert.equal(rd.verified[1]?.[1], "123456");
  const sent = f.named("setDomain");
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(dialog(m), null);
});

test("fresh code: cancelled, nothing is sent again", async () => {
  const f = fake({ setDomain: async () => { throw needCode(); } });
  const m = await show(f.signIn);
  await choose(m);
  await click(confirmButton(m));
  await click(btn(m, "Cancel code"));
  assert.equal(f.named("setDomain").length, 1);
  assert.equal(confirmButton(m)?.disabled, false);
});

test("fresh code: no second factor yet, or a passkey only", async () => {
  const m = await show(fake({ setDomain: async () => { throw fail("mfa_registration_required", 412); } }).signIn, { enrollHref: "/mfa" });
  await choose(m);
  await click(confirmButton(m));
  has(m, "Set up a second factor first");
  assert.equal(btn(m, "Set up a second factor")?.getAttribute("href"), "/mfa");
  await m.unmount(); open.splice(0);
  const p = await show(fake({ setDomain: async () => { throw fail("mfa_required", 412, { mfa_challenge_token: "C", methods: ["passkey"] }); } }).signIn);
  await choose(p);
  await click(confirmButton(p));
  has(p, "This needs your passkey, which this page cannot ask for.");
  assert.equal(p.container.querySelector('input[autocomplete="one-time-code"]'), null);
});

// ---- take away ----

test("take away: asks the preview with none, says what follows, then removes the choice", async () => {
  const f = fake({ preview: async () => ({ domain: "globex.com", people: 15, shut_out_elsewhere: 2 }) });
  const m = await show(f.signIn);
  await click(btn(m, "Take away from globex.com"));
  assert.deepEqual(f.named("preview")[0]?.slice(1), ["t1", "globex.com", "none"]);
  has(m, "Let people with an address at globex.com into Globex any way they like again?");
  has(m, "Nobody can join through globex.com until you choose again.");
  has(m, "2 people at your other domains would be shut out too");
  assert.ok(confirmButton(m)?.className.includes("realmid-signin__button--danger"), "red");
  await click(confirmButton(m));
  assert.deepEqual(f.named("removeChoice")[0]?.slice(1), ["t1", "globex.com"]);
});

test("take away: a failed count means no button; a refusal is shown", async () => {
  const bad = await show(fake({ preview: async () => ({ domain: "globex.com", people: -1, shut_out_elsewhere: 0 }) }).signIn);
  await click(btn(bad, "Take away from globex.com"));
  assert.equal(confirmButton(bad), null);
  await bad.unmount(); open.splice(0);
  const m = await show(fake({
    preview: async () => ({ domain: "globex.com", people: 1, shut_out_elsewhere: 0 }),
    removeChoice: async () => { throw fail("forbidden", 403); },
  }).signIn);
  await click(btn(m, "Take away from globex.com"));
  await click(confirmButton(m));
  assert.match(m.container.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? "", /Only the owner/);
});

// ---- the lists ----

test("lists: ten rows at most, a range, pages, and a search over everybody", async () => {
  const people = Array.from({ length: 120 }, (_, i) => ({ user_id: `u${i}`, name: i === 117 ? "Dana Roy" : `Person ${i}`, why: "outside_address" }));
  (globalThis as any).window.innerHeight = 1200;
  const m = await show(fake({ membersWithOtherWays: () => people }).signIn);
  await click(btn(m, "Show who can sign in another way"));
  const rows = () => all(m, '[role="dialog"] li').length;
  assert.equal(rows(), 10);
  has(m, "1–10 of 120");
  await click(btn(m, "Next"));
  has(m, "11–20 of 120");
  await type(dialog(m)!.querySelector('input[type="search"]'), "dana");
  assert.equal(rows(), 1);
  has(m, "1–1 of 1");
  (globalThis as any).window.innerHeight = 300;
  await m.unmount(); open.splice(0);
  const small = await show(fake({ membersWithOtherWays: () => people }).signIn);
  await click(btn(small, "Show who can sign in another way"));
  assert.equal(all(small, '[role="dialog"] li').length, 4);
  (globalThis as any).window.innerHeight = 768;
});

test("a list that fails says so and offers Try again, never 'nobody'", async () => {
  const m = await show(fake({ membersToClear: () => { throw fail("server_error", 500); } }).signIn, { users: { delinkContact: async () => ({}) } });
  await click(btn(m, "Show old sign-ins at globex.com"));
  has(m, "We could not load this list.");
  lacks(m, "No old sign-in stands in the way.");
});

test("clear old sign-in: the row, the dialog, the call; unknown people stand apart without a button", async () => {
  const cleared: any[] = [];
  let rows = [
    { user_id: "u-dana", name: "Dana", contact_id: "c1", address: "dana@globex.com", method: "google", account: "other" },
    { user_id: "u-hans", name: "Hans", contact_id: "c2", address: "hans@globex.com", method: "google", account: "not_known" },
  ];
  const f = fake({ membersToClear: () => rows });
  const m = await show(f.signIn, { users: { delinkContact: async (...a: unknown[]) => { cleared.push(a); rows = []; return {}; } } });
  await click(btn(m, "Show old sign-ins at globex.com"));
  assert.deepEqual(f.named("membersToClear")[0]?.[2], { domain: "globex.com" });
  has(m, "old Google sign-in");
  has(m, "Wait until they have signed in once.");
  assert.equal(btn(m, "Clear old sign-in of Hans"), null);
  await click(btn(m, "Clear old sign-in of Dana"));
  has(m, "Clear Dana's old Google sign-in? Dana is signed out of all organizations at Acme.");
  has(m, "All their personal API keys for Globex end.");
  assert.equal(cleared.length, 0, "nothing before the yes");
  assert.ok(confirmButton(m)?.className.includes("realmid-signin__button--danger"), "red");
  await click(confirmButton(m));
  assert.deepEqual(cleared, [["t1", "u-dana", "c1", { reason: "not_this_person", method: "google" }]]);
  has(m, "Nobody. No old sign-in stands in the way.");
});

// ---- exceptions ----

test("exceptions: the other way, or that there is none yet; add by search; remove after a yes", async () => {
  const f = fake({ exceptions: () => [
    { user_id: "u-priya", name: "Priya Shah", other_ways: ["password"] },
    { user_id: "u-eva", name: "Eva", other_ways: [] },
    { user_id: "u-tom", name: "Tom", other_ways: null },
  ] });
  const m = await show(f.signIn, { searchPeople: async (q: string) => (q === "om" ? [{ id: "u-omar", name: "Omar" }] : []) });
  has(m, "Priya Shah (password)");
  has(m, "Eva has no other way in yet. Set a password first.");
  has(m, "We could not read the other ways of Tom.");
  await click(btn(m, "Add an exception"));
  await type(dialog(m)!.querySelector('input[type="search"]'), "om");
  await click(btn(m, "Add Omar"));
  assert.deepEqual(f.named("addException")[0]?.slice(1), ["t1", "u-omar"]);
  assert.equal(dialog(m), null);
  await click(btn(m, "Remove the exception of Eva"));
  assert.equal(f.named("removeException").length, 0);
  await click(confirmButton(m));
  assert.deepEqual(f.named("removeException")[0]?.slice(1), ["t1", "u-eva"]);
});

test("exceptions that cannot be loaded leave the rest of the card", async () => {
  const m = await show(fake({ exceptions: () => { throw fail("not_found", 404); } }).signIn);
  has(m, "We could not load the exceptions.");
  has(m, "Only Microsoft accounts of your company");
});

// ---- the platform's side ----

test("platform: choices and Take away only; no names, no numbers, no Choose", async () => {
  const bare = (d: any) => ({ domain: d.domain, checked: d.checked, accounts: d.accounts, ended: d.ended });
  const f = fake({
    domains: async () => ({ available: ["company"], domains: [bare(com()), bare({ ...de(), accounts: "google" })] }),
    removeChoice: async () => ({ available: ["company"], domains: [], owner_notified: false }),
  });
  const m = await show(f.signIn, { side: "platform" });
  assert.equal(btn(m, "Choose for globex.de"), null);
  lacks(m, "people ·");
  lacks(m, "Exceptions");
  lacks(m, "waits for you");
  await click(btn(m, "Take away from globex.com"));
  has(m, "Globex's owner gets an email, and it is written in Globex's log.");
  has(m, "Whoever also has an address at globex.de still needs an account that fits the choice there.");
  await click(confirmButton(m));
  has(m, "We could not email Globex's owner. Tell them yourself.");
  assert.deepEqual(f.calls.map((c) => c[0]), ["domains", "removeChoice"]);
});

test("platform: every text names Globex; nothing speaks to Acme as if it were the company", async () => {
  const f = fake({
    domains: async () => ({ available: ["company"], domains: [
      { domain: "globex.com", checked: true, accounts: "microsoft", since: "2027-01-03T10:00:00Z" },
      { domain: "globex.de", checked: true, accounts: "google", since: "2027-01-03T10:00:00Z" },
    ] }),
    removeChoice: async () => { throw fail("directory_not_available", 409, { reason: "domain_not_held" }); },
  });
  const m = await show(f.signIn, { side: "platform" });
  has(m, "Only Microsoft accounts of Globex");
  has(m, "Only Google accounts of Globex");
  assert.doesNotMatch(m.text(), /\byours?\b/i);
  await click(btn(m, "Take away from globex.com"));
  assert.doesNotMatch(dtext(m), /\byours?\b/i);
  await click(confirmButton(m));
  has(m, "globex.com is not one of Globex's domains.");
  const refused = await show(fake({ domains: async () => { throw fail("forbidden", 403); } }).signIn, { side: "platform" });
  has(refused, "You need the right to manage domains at Acme to see and change this.");
  lacks(refused, "Only the owner of this organization");
});

test("the place for news takes no room while there is none", async () => {
  const m = await show(fake().signIn);
  const news = all(m, 'section > p[role="status"]');
  assert.equal(news.length, 1);
  assert.equal(news[0]!.textContent, "");
  assert.equal(news[0]!.className, "realmid-signin__sr");
});

test("choose: without a button to confirm the row starts with Cancel, with nothing before it", async () => {
  const m = await show(fake().signIn);
  await click(btn(m, "Choose for globex.de"));
  const row = dialog(m)!.querySelector(".realmid-signin__actions")!;
  assert.deepEqual(Array.from(row.children).map(nameOf), ["Cancel"]);
  await pick(m, "google");
  assert.deepEqual(Array.from(dialog(m)!.querySelector(".realmid-signin__actions")!.children).map(nameOf), ["Yes, choose this", "Cancel"]);
});

test("platform: clear the owner's old sign-in only after it took a choice away", async () => {
  const gone = { domain: "globex.com", checked: true, ended: { at: "2027-01-05T09:00:00Z", side: "platform", from: "microsoft" } };
  const f = fake({ domains: async () => ({ available: ["company"], domains: [gone] }) });
  const m = await show(f.signIn, { side: "platform", ownerName: "Priya Shah" });
  has(m, "Is Globex's directory new, and can its owner not get in?");
  await click(btn(m, "Clear the owner's old sign-in"));
  has(m, "Clear Priya Shah's old Microsoft sign-in for Globex?");
  assert.equal(f.named("clearOwnerLink").length, 0);
  assert.ok(confirmButton(m)?.className.includes("realmid-signin__button--danger"), "red");
  await click(confirmButton(m));
  has(m, "Cleared. Ask Priya Shah to sign in with their new account.");
  await m.unmount(); open.splice(0);
  const on = await show(fake().signIn, { side: "platform" });
  assert.equal(btn(on, "Clear the owner's old sign-in"), null);
});

test("platform: take away names every other domain with a choice", async () => {
  const bound = (domain: string) => ({ domain, checked: true, accounts: "google" });
  for (const [others, words] of [
    [["globex.de", "globex.fr"], "globex.de or globex.fr"],
    [["globex.de", "globex.fr", "globex.it"], "globex.de, globex.fr or globex.it"],
  ] as const) {
    const domains = [bound("globex.com"), ...others.map(bound), { domain: "globex.es", checked: true }];
    const m = await show(fake({ domains: async () => ({ available: ["company"], domains }) }).signIn, { side: "platform" });
    await click(btn(m, "Take away from globex.com"));
    has(m, `Whoever also has an address at ${words} still needs an account that fits the choice there.`);
    await m.unmount(); open.splice(0);
  }
});

test("platform: an owner who got no email about the cleared sign-in is said", async () => {
  const gone = { domain: "globex.com", checked: true, ended: { at: "2027-01-05T09:00:00Z", side: "platform", from: "microsoft" } };
  const clearOwnerLink = async () => ({ status: "cleared", providers: ["microsoft"], owner_notified: false });
  const m = await show(fake({ domains: async () => ({ available: ["company"], domains: [gone] }), clearOwnerLink }).signIn, { side: "platform", ownerName: "Priya Shah" });
  await click(btn(m, "Clear the owner's old sign-in"));
  await click(confirmButton(m));
  has(m, "Cleared. Ask Priya Shah to sign in with their new account.");
  has(m, "We could not email Globex's owner. Tell them yourself.");
});

test("exceptions: removing one says when it counts, with the platform's token time where the page knows it", async () => {
  for (const [props, when] of [
    [{}, "Within the time Acme has set, usually 15 minutes"],
    [{ accessTokenMinutes: 15 }, "Within 15 minutes"],
  ] as const) {
    const m = await show(fake().signIn, props);
    await click(btn(m, "Remove the exception of Priya Shah"));
    has(m, `${when}, Priya Shah opens Globex only with an account that meets the choice of their domain.`);
    await m.unmount(); open.splice(0);
  }
});

// ---- keyboard and screen reader ----

test("dialog: named, takes the focus, Escape closes it and the focus goes back", async () => {
  const m = await show(fake().signIn);
  const opener = btn(m, "Choose for globex.de")!;
  opener.focus();
  await click(opener);
  const d = dialog(m)!;
  assert.equal(d.getAttribute("aria-modal"), "true");
  assert.equal(m.container.querySelector(`#${CSS_ID(d.getAttribute("aria-labelledby"))}`)?.textContent, "Who may open Globex with an address at globex.de?");
  assert.ok(d.contains(document.activeElement));
  await act(async () => { document.activeElement!.dispatchEvent(new (globalThis as any).window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  await settle();
  assert.equal(dialog(m), null);
  assert.equal(document.activeElement, opener);
});

const CSS_ID = (id: string | null) => (id ?? "none").replace(/:/g, "\\:");

// ---- what the dialog says about other ways in ----

test("choose: the number of other ways is the preview's, and its names are those after the choice (T81)", async () => {
  const f = fake();
  const m = await show(f.signIn);
  await choose(m);
  has(m, "9 people can still sign in another way. 1 exception.");
  // nothing is worked out here: no list was read for the number
  assert.ok(f.named("membersWithOtherWays").every((c) => c[2] === undefined));
  await click(btn(m, "Show who can still sign in another way"));
  assert.deepEqual(f.named("membersWithOtherWays").at(-1)?.slice(1), ["t1", { domain: "globex.de", accounts: "google" }]);
});

test("change: the number and the names of who can still sign in another way are offered too", async () => {
  const m = await show(fake({ preview: async () => preview({ domain: "globex.com", accounts: "company", other_ways: 24 }) }).signIn);
  await click(btn(m, "Change for globex.com"));
  await pick(m, "company");
  has(m, "24 people can still sign in another way.");
  assert.ok(btn(m, "Show who can still sign in another way"));
});

test("choose: a list of names that fails leaves the number and the button", async () => {
  const m = await show(fake({ membersWithOtherWays: () => { throw fail("server_error", 500); } }).signIn);
  await choose(m);
  has(m, "9 people can still sign in another way.");
  await click(btn(m, "Show who can still sign in another way"));
  has(m, "We could not load this list.");
  assert.ok(confirmButton(m));
});

test("choose: another number of other ways that could not be counted, or did not come, means no button", async () => {
  for (const other_ways of [-1, undefined]) {
    const m = await show(fake({ preview: async () => preview({ other_ways }) }).signIn);
    await choose(m);
    has(m, "We could not count the people this concerns.");
    assert.equal(confirmButton(m), null, String(other_ways));
  }
});

test("first choice: the number is the server's and the people of the domain are offered (T83)", async () => {
  const f = fake({
    domains: async () => state({ domains: [de(), { ...de(), domain: "globex.com" }] }),
    membersWithOtherWays: () => [],
  });
  const m = await show(f.signIn);
  await choose(m);
  has(m, "9 people can still sign in another way.");
  lacks(m, "besides the people at your other domains");
  await click(btn(m, "Show the people at globex.de"));
  assert.deepEqual(f.named("membersNotReady")[0]?.slice(1), ["t1", "globex.de", { accounts: "google" }]);
  has(m, "No fitting account yet");
  has(m, "Everybody has a fitting account.");
});

test("choose: the old sign-ins to clear afterwards are named, without a button to clear yet", async () => {
  const f = fake({ membersToClear: () => [{ user_id: "d", name: "Dana", contact_id: "c", address: "dana@globex.de", method: "google", account: "other" }] });
  const m = await show(f.signIn, { users: { delinkContact: async () => ({}) } });
  await choose(m);
  await click(btn(m, "Show the old sign-ins to clear afterwards"));
  assert.deepEqual(f.named("membersToClear")[0]?.slice(1), ["t1", { domain: "globex.de", accounts: "google" }]);
  has(m, "Dana, dana@globex.de, old Google sign-in");
  assert.equal(btn(m, "Clear old sign-in of Dana"), null);
});

test("the lines: [Show] beside the numbers and beside a waiting domain names who has no fitting account (T82)", async () => {
  const f = fake({
    membersNotReady: () => [
      { user_id: "h", name: "Hans Weber", address: "hans@globex.com", with_password: true },
      { user_id: "o", name: "Omar", address: "omar@globex.com", with_password: false },
      { user_id: "p", name: "Priya Shah", address: "priya@globex.com", with_password: false, exception: true },
    ],
  });
  const m = await show(f.signIn);
  await click(btn(m, "Show who has no fitting account at globex.com"));
  assert.deepEqual(f.named("membersNotReady")[0]?.slice(1), ["t1", "globex.com"]);
  has(m, "No fitting account yet");
  has(m, "Hans Weber, hans@globex.com, has a password");
  has(m, "Omar, omar@globex.com, has not signed in with a company account yet");
  has(m, "Priya Shah, priya@globex.com, exception, gets in as before");
  await click(btn(m, "Close"));
  await click(btn(m, "Show who has no fitting account at globex.de"));
  assert.deepEqual(f.named("membersNotReady").at(-1)?.slice(1), ["t1", "globex.de"]);
});

test("platform side: the Firebase sentence is the organization's own, not said to the platform", async () => {
  const m = await show(fake({ domains: async () => ({ available: ["company"], firebase_sign_in: true, domains: [{ domain: "globex.com", checked: true, accounts: "company" }] }) }).signIn, { side: "platform" });
  has(m, "globex.com");
  lacks(m, "Firebase");
});

test("remove one's own exception: another refusal keeps its own words", async () => {
  for (const [error, words] of [
    [fail("directory_not_available", 409, { reason: "sign_in_again" }), "Sign out and in again with your company account"],
    [fail("server_error", 500), "Something went wrong. Try again."],
  ] as const) {
    const m = await show(fake({ removeException: async () => { throw error; } }).signIn);
    await click(btn(m, "Remove the exception of Priya Shah"));
    await click(confirmButton(m));
    assert.ok(dtext(m).includes(words), dtext(m));
    assert.ok(!dtext(m).includes("Sign in with a company account that will"), dtext(m));
  }
});

test("choose: two picks whose answers arrive in the other order keep the later one", async () => {
  const answers: Record<string, (p: unknown) => void> = {};
  const m = await show(fake({ preview: (_t: string, _d: string, a: string) => new Promise((r) => { answers[a] = r; }) }).signIn);
  await click(btn(m, "Choose for globex.de"));
  await pick(m, "google");
  await pick(m, "microsoft");
  await act(async () => { answers.microsoft!(preview({ accounts: "microsoft", ready: 7 })); });
  await act(async () => { answers.google!(preview({ ready: 3 })); });
  await settle();
  has(m, "Only Microsoft accounts of your company.");
  has(m, "7 are ready");
});

test("choose: any one count that failed means no button", async () => {
  const counts = ["people", "ready", "with_password", "to_clear", "shut_out_elsewhere"].map((k) => ({ preview: { [k]: -1 } }));
  const members = ["outside_address", "no_address", "exceptions"].map((k) => ({ members: { ...state().members, [k]: -1 } }));
  for (const c of [...counts, ...members] as any[]) {
    const m = await show(fake({
      preview: async () => preview(c.preview),
      domains: async () => state(c.members ? { members: c.members } : {}),
    }).signIn);
    await choose(m);
    assert.ok(dtext(m).includes("We could not count the people this concerns."), JSON.stringify(c));
    assert.equal(confirmButton(m), null, JSON.stringify(c));
    await m.unmount(); open.splice(0);
  }
});

test("choose: an exception is not warned about being locked out", async () => {
  const m = await show(fake().signIn);
  await choose(m);
  lacks(m, "locked out too");
  const n = await show(fake({ exceptions: () => [] , domains: async () => state() }).signIn, {}, realmDouble());
  await click(btn(n, "Choose for globex.de"));
  await pick(n, "google");
  lacks(n, "locked out too"); // priya@globex.com has no address at globex.de
});

test("choose: an address there and no exception: warned; with an exception: not", async () => {
  const at = () => {
    const rd = realmDouble();
    const st = { ...rd.realm.getState(), user: { id: "u-priya", email: "priya@globex.de" } };
    rd.realm.getState = () => st;
    return rd;
  };
  const m = await show(fake({ exceptions: () => [] }).signIn, {}, at());
  await choose(m);
  has(m, "If Google cannot be reached, you are locked out too.");
  await m.unmount(); open.splice(0);
  const e = await show(fake().signIn, {}, at());
  await choose(e);
  lacks(e, "locked out too");
});

test("saving: the choices are locked", async () => {
  const m = await show(fake({ setDomain: () => new Promise(() => {}) }).signIn);
  await choose(m);
  await click(confirmButton(m));
  assert.equal(dialog(m)!.querySelector("fieldset")?.disabled, true);
});

test("choose: a refused save is gone when another choice is picked", async () => {
  const m = await show(fake({ setDomain: async () => { throw fail("server_error", 500); } }).signIn);
  await choose(m);
  await click(confirmButton(m));
  has(m, "Something went wrong. Try again.");
  await pick(m, "company");
  lacks(m, "Something went wrong.");
});

test("choose: proven by another organization: nobody is promised that people can join", async () => {
  const m = await show(fake().signIn, { provenElsewhere: ["globex.de"] });
  await choose(m);
  assert.ok(!dtext(m).includes("From now on people with such an address can join"));
  assert.ok(dtext(m).includes("Nobody new can join Globex through it."));
});

test("choose: a lock-out on saving asks again, and the button follows", async () => {
  let locked = false;
  const f = fake({
    preview: async () => preview(locked ? { locks_you_out: true, reason: "locks_you_out" } : {}),
    setDomain: async () => { locked = true; throw fail("directory_not_available", 409, { reason: "locks_you_out" }); },
  });
  const m = await show(f.signIn);
  await choose(m);
  await click(confirmButton(m));
  assert.equal(confirmButton(m), null);
  assert.ok(btn(m, "Add me as an exception"));
  assert.equal(dtext(m).split("would no longer open Globex").length, 2, "said once");
});

test("take away: a lock-out on the delete asks again, and the button follows", async () => {
  let locked = false;
  const f = fake({
    preview: async () => ({ domain: "globex.com", people: 15, shut_out_elsewhere: 0, ...(locked ? { locks_you_out: true, reason: "locks_you_out" } : {}) }),
    removeChoice: async () => { locked = true; throw fail("directory_not_available", 409, { reason: "locks_you_out" }); },
  });
  const m = await show(f.signIn);
  await click(btn(m, "Take away from globex.com"));
  await click(confirmButton(m));
  assert.equal(confirmButton(m), null);
  assert.ok(btn(m, "Add me as an exception"));
  assert.equal(dtext(m).split("would no longer open Globex").length, 2, "said once");
});

test("take away: no button before the preview answered, nor when it says locks you out", async () => {
  const w = await show(fake({ preview: () => new Promise(() => {}) }).signIn);
  await click(btn(w, "Take away from globex.com"));
  assert.ok(dialog(w));
  assert.equal(confirmButton(w), null);
  await w.unmount(); open.splice(0);
  const m = await show(fake({ preview: async () => ({ domain: "globex.com", people: 15, shut_out_elsewhere: 0, locks_you_out: true, reason: "locks_you_out" }) }).signIn);
  await click(btn(m, "Take away from globex.com"));
  assert.equal(confirmButton(m), null);
});

test("fresh code: the dialog is cancelled while the code is checked: nothing is sent again", async () => {
  let release!: () => void;
  const rd = realmDouble();
  rd.realm.device.completeStepUp = () => new Promise<void>((r) => { release = r; });
  const f = fake({ setDomain: async () => { throw needCode(); } });
  const m = await show(f.signIn, {}, rd);
  await choose(m);
  await click(confirmButton(m));
  await type(m.container.querySelector('input[autocomplete="one-time-code"]'), "123456");
  await click(btn(m, "Confirm code"));
  await click(btn(m, "Cancel"));
  await act(async () => { release(); });
  await settle();
  assert.equal(f.named("setDomain").length, 1);
});

test("fresh code: a check that did not get through is not a wrong code", async () => {
  const rd = realmDouble();
  rd.realm.device.completeStepUp = async () => { throw fail("network_error", 0); };
  const m = await show(fake({ setDomain: async () => { throw needCode(); } }).signIn, {}, rd);
  await choose(m);
  await click(confirmButton(m));
  await type(m.container.querySelector('input[autocomplete="one-time-code"]'), "123456");
  await click(btn(m, "Confirm code"));
  has(m, "Something went wrong. Try again.");
  lacks(m, "That code didn't work.");
});

test("clear old sign-in: cancelled for one person, the next one starts clean", async () => {
  const cleared: any[] = [];
  const f = fake({ membersToClear: () => [
    { user_id: "u-dana", name: "Dana", contact_id: "c1", address: "dana@globex.com", method: "google", account: "other" },
    { user_id: "u-omar", name: "Omar", contact_id: "c3", address: "omar@globex.com", method: "google", account: "other" },
  ] });
  const m = await show(f.signIn, { users: { delinkContact: async (...a: unknown[]) => { cleared.push(a[1]); if (cleared.length === 1) throw needCode(); return {}; } } });
  await click(btn(m, "Show old sign-ins at globex.com"));
  await click(btn(m, "Clear old sign-in of Dana"));
  await click(confirmButton(m));
  has(m, "Enter the code from your authenticator app");
  await click(btn(m, "Cancel"));
  await click(btn(m, "Clear old sign-in of Omar"));
  has(m, "Clear Omar's old Google sign-in?");
  assert.equal(m.container.querySelector('input[autocomplete="one-time-code"]'), null);
  assert.equal(confirmButton(m)?.disabled, false);
  assert.deepEqual(cleared, ["u-dana"]);
});

test("exceptions: the list is read again after one is added; a second factor link is offered", async () => {
  const rows: any[] = [];
  const f = fake({ exceptions: () => rows, addException: async () => { rows.push({ user_id: "u-omar", name: "Omar", other_ways: ["password"] }); return {}; } });
  const m = await show(f.signIn, { searchPeople: async () => [{ id: "u-omar", name: "Omar" }] });
  await click(btn(m, "Add an exception"));
  await type(dialog(m)!.querySelector('input[type="search"]'), "om");
  await click(btn(m, "Add Omar"));
  has(m, "Omar (password)");
});

test("exceptions: without a second factor both writes link to where it is set up", async () => {
  const no = async () => { throw fail("mfa_registration_required", 412); };
  const m = await show(fake({ addException: no, removeException: no }).signIn, { enrollHref: "/mfa", searchPeople: async () => [{ id: "u-omar", name: "Omar" }] });
  await click(btn(m, "Add an exception"));
  await type(dialog(m)!.querySelector('input[type="search"]'), "om");
  await click(btn(m, "Add Omar"));
  assert.equal(btn(m, "Set up a second factor")?.getAttribute("href"), "/mfa");
  await click(btn(m, "Cancel"));
  await click(btn(m, "Remove the exception of Priya Shah"));
  await click(confirmButton(m));
  assert.equal(btn(m, "Set up a second factor")?.getAttribute("href"), "/mfa");
});

test("owner's sign-in: nothing to clear, and each refusal of its own", async () => {
  const gone = { domain: "globex.com", checked: true, ended: { at: "2027-01-05T09:00:00Z", side: "platform", from: "microsoft" } };
  for (const [clear, says] of [
    [async () => ({ status: "nothing_to_clear" }), "Priya Shah has no old Microsoft sign-in at Globex's domains."],
    [async () => { throw fail("owner_link_not_clearable", 409, { reason: "rule_is_on" }); }, "Take the sign-in choice away first."],
  ] as const) {
    const m = await show(fake({ domains: async () => ({ available: ["company"], domains: [gone] }), clearOwnerLink: clear }).signIn, { side: "platform", ownerName: "Priya Shah" });
    await click(btn(m, "Clear the owner's old sign-in"));
    await click(confirmButton(m));
    has(m, says);
    await m.unmount(); open.splice(0);
  }
});

const key = async (k: string, shiftKey = false) => {
  const e = new (globalThis as any).window.KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true });
  await act(async () => { document.activeElement!.dispatchEvent(e); });
  return e.defaultPrevented as boolean;
};
const focus = async (e: HTMLElement) => { await act(async () => e.focus()); };

test("dialog: Tab stays inside, also past a radio group and a locked one", async () => {
  const m = await show(fake({ setDomain: async () => { throw needCode(); } }).signIn);
  await choose(m);
  const buttons = () => Array.from(dialog(m)!.querySelectorAll<HTMLElement>("button:not([disabled])"));
  await focus(buttons().at(-1)!);
  assert.ok(await key("Tab"), "Tab on the last is held");
  assert.equal((document.activeElement as HTMLInputElement).value, "google", "a radio group is one stop, the checked one");
  assert.ok(await key("Tab", true), "Shift+Tab on the checked radio is held");
  assert.equal(document.activeElement, buttons().at(-1));
  await click(confirmButton(m));
  await focus(buttons().at(-1)!);
  assert.ok(await key("Tab"));
  assert.ok(document.activeElement !== buttons().at(-1), "not stopped at Cancel");
  assert.ok(!(document.activeElement as HTMLElement).closest("fieldset"));
});

test("saved: the card says so and takes the focus that the button had", async () => {
  const chosen = state({ domains: [com(), { ...de(), accounts: "google" }, fr()] });
  const m = await show(fake({ setDomain: async () => chosen }).signIn);
  const opener = btn(m, "Choose for globex.de")!;
  await focus(opener);
  await click(opener);
  await pick(m, "google");
  await click(confirmButton(m));
  assert.equal(m.container.querySelector('[role="status"]')?.textContent, "Saved.");
  assert.equal(document.activeElement, m.container.querySelector("h2"));
});

// ---- behind Firebase, and removing one's own exception ----

const FIREBASE = "Acme signs people in through Firebase. There we cannot tell a company account from a private Google account that somebody has linked to their Firebase account. Such an account opens Globex, also after the person has left your company's Google. Removing the person from Globex stops it.";
const STRICTER = "Only Google and Only Microsoft are stricter: they accept no sign-in through Firebase.";
const times = (text: string, part: string) => text.split(part).length - 1;
const companyDe = () => ({ ...de(), accounts: "company" });

test("firebase: the sentence stands under each domain with any company account, and at no other choice", async () => {
  const m = await show(fake({ domains: async () => state({ firebase_sign_in: true, domains: [com(), companyDe(), fr()] }) }).signIn);
  const lines = all(m, ".realmid-signin__domain").map((e) => e.textContent ?? "");
  assert.deepEqual(lines.map((l) => l.includes(FIREBASE)), [false, true, false]);
  assert.ok(lines[1]!.includes(STRICTER));
  assert.equal(times(m.text(), FIREBASE), 1);
});

test("firebase: in the dialog under Any company account only", async () => {
  const m = await show(fake({ domains: async () => state({ firebase_sign_in: true }) }).signIn);
  lacks(m, FIREBASE);
  await click(btn(m, "Choose for globex.de"));
  const radios = dialog(m)!.querySelector("fieldset")!;
  const [company, google] = Array.from(radios.querySelectorAll("label"));
  assert.equal(times(dtext(m), FIREBASE), 1);
  assert.equal(times(dtext(m), STRICTER), 1);
  // after "Any company account", before the next choice
  assert.ok(company!.compareDocumentPosition(radios.querySelector(".realmid-signin__warning")!) & 4);
  assert.ok(google!.compareDocumentPosition(radios.querySelector(".realmid-signin__warning")!) & 2);
});

test("firebase: with no stricter choice there is no word about one", async () => {
  const m = await show(fake({ domains: async () => state({ available: ["company"], firebase_sign_in: true, domains: [companyDe()] }) }).signIn);
  has(m, FIREBASE);
  lacks(m, STRICTER);
});

test("firebase: without the field there is no sentence", async () => {
  const m = await show(fake({ domains: async () => state({ domains: [com(), companyDe()] }) }).signIn);
  lacks(m, "Firebase");
  await click(btn(m, "Change for globex.de"));
  assert.ok(!dtext(m).includes("Firebase"));
});

test("remove an exception that is one's own and would shut one out: the text says so, not to add one", async () => {
  const removeException = async () => { throw fail("directory_not_available", 409, { reason: "locks_you_out" }); };
  const m = await show(fake({ removeException }).signIn);
  await click(btn(m, "Remove the exception of Priya Shah"));
  await click(confirmButton(m));
  assert.ok(dtext(m).includes("Without this exception the account you are signed in with would no longer open Globex. Sign in with a company account that will, then remove it."), dtext(m));
  assert.ok(!dtext(m).includes("name yourself"));
});
