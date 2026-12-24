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
  members: { ready: 9, other_account: 3, not_known: 2, outside_address: 4, no_address: 1, exceptions: 1 },
  ...over,
});
const preview = (over: Record<string, unknown> = {}) => ({
  domain: "globex.de", accounts: "google", people: 15, ready: 3, with_password: 12, to_clear: 2, shut_out_elsewhere: 0, ...over,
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

function fake(over: Record<string, any> = {}) {
  const calls: any[][] = [];
  const base: Record<string, any> = {
    domains: async () => state(),
    preview: async () => preview(),
    setDomain: async () => state(),
    removeChoice: async () => state(),
    exceptions: () => [{ user_id: "u-priya", name: "Priya Shah", other_ways: ["password"] }],
    membersToClear: () => [],
    membersWithOtherWays: () => [],
    membersShutOut: () => [],
    addException: async () => ({ user_id: "u-omar", name: "Omar", other_ways: [] }),
    removeException: async () => ({ status: "removed" }),
    clearOwnerLink: async () => ({ status: "cleared", providers: ["microsoft"] }),
    ...over,
  };
  const lists = ["exceptions", "membersToClear", "membersWithOtherWays", "membersShutOut"];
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
  has(m, "6 people can sign in another way:");
  has(m, "4 with an address outside your domains, 1 without an address, 1 exception.");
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
    membersWithOtherWays: () => [{ user_id: "u-hans", name: "Hans", why: "no_choice", domain: "globex.de" }],
  });
  const m = await show(f.signIn);
  await click(btn(m, "Choose for globex.de"));
  assert.deepEqual(all(m, 'input[type="radio"]').map((i) => i.getAttribute("value")), ["company", "google"]);
  assert.equal(f.named("preview").length, 0);
  await pick(m, "google");
  assert.equal(confirmButton(m), null, "no confirm before the preview");
  await act(async () => { answer(preview()); });
  await settle();
  assert.equal(dialog(m)!.querySelector("h3")?.textContent, "Who may open Globex with an address at globex.de?");
  has(m, "Only Google accounts of your company.");
  has(m, "15 people have an address there: 3 are ready, 12 use a password.");
  has(m, "Their passwords, codes and passkeys stop opening Globex within 15 minutes.");
  has(m, "From now on people with such an address can join Globex by themselves.");
  has(m, "2 old sign-ins must be cleared afterwards.");
  assert.match(dtext(m), /6 people can still sign in another way/);
  assert.match(dtext(m), /1 exception/);
  has(m, "Does your company use more than one domain at Google?");
  await click(btn(m, "Show the people at globex.de"));
  assert.deepEqual(f.named("membersWithOtherWays")[0]?.[2], { domain: "globex.de" });
  has(m, "Hans");
  await click(confirmButton(m));
  assert.deepEqual(f.named("setDomain")[0]?.slice(1), ["t1", "globex.de", { accounts: "google", directoryId: undefined }]);
  assert.equal(dialog(m), null);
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

test("platform: clear the owner's old sign-in only after it took a choice away", async () => {
  const gone = { domain: "globex.com", checked: true, ended: { at: "2027-01-05T09:00:00Z", side: "platform", from: "microsoft" } };
  const f = fake({ domains: async () => ({ available: ["company"], domains: [gone] }) });
  const m = await show(f.signIn, { side: "platform", ownerName: "Priya Shah" });
  has(m, "Is Globex's directory new, and can its owner not get in?");
  await click(btn(m, "Clear the owner's old sign-in"));
  has(m, "Clear Priya Shah's old Microsoft sign-in for Globex?");
  assert.equal(f.named("clearOwnerLink").length, 0);
  await click(confirmButton(m));
  has(m, "Cleared. Ask Priya Shah to sign in with their new account.");
  await m.unmount(); open.splice(0);
  const on = await show(fake().signIn, { side: "platform" });
  assert.equal(btn(on, "Clear the owner's old sign-in"), null);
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
