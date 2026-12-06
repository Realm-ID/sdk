/**
 * RED tests for SPEC §16.9 (web-react 0.7.0): `useDeviceApproval` mfa.passkey, `<DeviceApproval/>` passkey action,
 * `usePasskeyAutofill`. They fail on the missing members (`R.usePasskeyAutofill` undefined, `mfa.passkey` undefined),
 * not on a compile error: everything is reached through the namespace-style `R` of the device harness.
 *
 * NAME CHOICES: the challenge's `passkey` is `() => Promise<StepUpAnswer>` (SPEC §16.7); the hook hands its answer
 * to `realm.device.completeStepUp(challenge, answer)` (the harness records the 2nd argument as `code`); the component
 * labels are "Use a passkey" / "Use a code instead" (SPEC §16.9 quotes both).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { R, fakeRealm, realmErr, VERIFY, settle, mount, withRealm, mountHook, button, click } from "./device-test-harness.js";

const CODE = "ABCD-EFGH";
const ANSWER = { method: "passkey", ceremonyId: "c1", credential: { id: "x" } };

function gated(passkey?: () => Promise<unknown>, methods = ["totp", "passkey"]) {
  let n = 0;
  return fakeRealm({
    approve: async () => {
      n += 1;
      if (n === 1) throw realmErr("mfa_required", 412, { details: { stepUp: { ...VERIFY, methods, ...(passkey ? { passkey } : {}) } } });
      return { id: "da1", status: "approved", subjectType: "service", expiresAt: "x" };
    },
  });
}

test("SPEC16_9 needs_mfa: mfa.passkey is present only when the challenge's passkey is", async () => {
  const withPk = gated(async () => ANSWER);
  const h = await mountHook(withPk.realm, CODE);
  await settle();
  await h.out.current.approve({ revokeExistingSessions: true });
  await settle();
  assert.equal(h.out.current.state, "needs_mfa");
  assert.equal(typeof h.out.current.mfa.passkey, "function");
  await h.unmount();

  const without = gated(undefined, ["totp"]);
  const h2 = await mountHook(without.realm, CODE);
  await settle();
  await h2.out.current.approve({ revokeExistingSessions: true });
  await settle();
  assert.equal(h2.out.current.mfa.passkey, undefined);
  await h2.unmount();
});

test("SPEC16_9 mfa.passkey(): runs the ceremony, completes step-up with the passkey answer, retries approve ONCE", async () => {
  const { realm, calls } = gated(async () => ANSWER);
  const h = await mountHook(realm, CODE);
  await settle();
  await h.out.current.approve({ revokeExistingSessions: true });
  await settle();
  await h.out.current.mfa.passkey();
  await settle();
  assert.equal(calls.completeStepUp.length, 1);
  assert.deepEqual(calls.completeStepUp[0].code, ANSWER);
  assert.equal(calls.completeStepUp[0].challenge.challengeToken, "CHAL");
  assert.equal(calls.approve.length, 2, "approve must be retried exactly once");
  assert.equal(h.out.current.state, "approved");
  await h.unmount();
});

test("SPEC16_9 passkey_cancelled keeps the state at needs_mfa and does not retry approve", async () => {
  const { realm, calls } = gated(async () => { throw realmErr("passkey_cancelled", 0); });
  const h = await mountHook(realm, CODE);
  await settle();
  await h.out.current.approve({ revokeExistingSessions: true });
  await settle();
  await h.out.current.mfa.passkey();
  await settle();
  assert.equal(h.out.current.state, "needs_mfa");
  assert.equal(calls.approve.length, 1);
  assert.equal(calls.completeStepUp.length, 0);
  await h.unmount();
});

test("SPEC16_9 <DeviceApproval/> offers 'Use a passkey' and 'Use a code instead' when mfa.passkey is set, and the passkey action runs it", async () => {
  const { realm, calls } = gated(async () => ANSWER);
  const m = await mount(withRealm(realm, createElement(R.DeviceApproval, { initialCode: CODE, partnerName: "Traide", enrollHref: "/a" })));
  await settle();
  await click(m.container.querySelectorAll("input[name=realmid-device-revoke]")[0] ?? null);
  await click(button(m, "Approve"));
  await settle();
  assert.ok(button(m, "Use a passkey"), "no passkey action: " + m.text());
  assert.ok(button(m, "Use a code instead"), "no code-instead link");
  await click(button(m, "Use a passkey"));
  await settle();
  assert.equal(calls.completeStepUp.length, 1);
  await m.unmount();
});

test("SPEC16_9 <DeviceApproval/> without a passkey on the challenge shows neither action", async () => {
  const { realm } = gated(undefined, ["totp"]);
  const m = await mount(withRealm(realm, createElement(R.DeviceApproval, { initialCode: CODE, partnerName: "Traide", enrollHref: "/a" })));
  await settle();
  await click(m.container.querySelectorAll("input[name=realmid-device-revoke]")[0] ?? null);
  await click(button(m, "Approve"));
  await settle();
  assert.equal(button(m, "Use a passkey"), null);
  await m.unmount();
});

const BODY = "Use your passkey to approve this device.";
const CANCELLED = "Cancelled. Try again or use a code.";

async function toPasskeyScreen(realm: ReturnType<typeof gated>["realm"]) {
  const m = await mount(withRealm(realm, createElement(R.DeviceApproval, { initialCode: CODE, partnerName: "Traide", enrollHref: "/a" })));
  await settle();
  await click(m.container.querySelectorAll("input[name=realmid-device-revoke]")[0] ?? null);
  await click(button(m, "Approve"));
  await settle();
  return m;
}

test("SPEC16_9 <DeviceApproval/> passkey screen shows the accepted body copy (owner, 2026-12-06)", async () => {
  const m = await toPasskeyScreen(gated(async () => ANSWER).realm);
  assert.ok(m.text().includes(BODY), m.text());
  await m.unmount();
});

test("SPEC16_9 a cancelled passkey prompt shows the cancelled note and keeps both actions; a successful retry clears it (owner, 2026-12-06)", async () => {
  for (const code of ["passkey_cancelled", "passkey_aborted"]) {
    let tries = 0;
    const m = await toPasskeyScreen(gated(async () => {
      tries += 1;
      if (tries === 1) throw realmErr(code, 0);
      return ANSWER;
    }).realm);
    assert.ok(!m.text().includes(CANCELLED));
    await click(button(m, "Use a passkey"));
    await settle();
    assert.ok(m.text().includes(CANCELLED), code + ": " + m.text());
    assert.ok(button(m, "Use a passkey"), "passkey button gone");
    assert.ok(button(m, "Use a code instead"), "code link gone");
    await click(button(m, "Use a passkey"));
    await settle();
    assert.ok(!m.text().includes(CANCELLED), "note stayed after a successful retry");
    await m.unmount();
  }
});

function autofillRealm(conditional: boolean) {
  const { realm } = fakeRealm();
  const log = { started: 0, stopped: 0, handlers: null as any };
  (realm as any).passkeys = {
    support: async () => ({ webauthn: true, platform: true, conditional }),
    autofill: (h: any) => { log.started += 1; log.handlers = h; return { stop: () => { log.stopped += 1; } }; },
  };
  return { realm, log };
}

async function mountAutofill(realm: unknown, onSignedIn: (r: unknown) => void) {
  function Probe() { (R.usePasskeyAutofill as any)(realm, { onSignedIn }); return null; }
  return mount(withRealm(realm, createElement(Probe)));
}

test("SPEC16_9 usePasskeyAutofill mounts realm.passkeys.autofill and stops it on unmount", async () => {
  const { realm, log } = autofillRealm(true);
  const seen: unknown[] = [];
  const m = await mountAutofill(realm, (r) => seen.push(r));
  await settle();
  assert.equal(log.started, 1);
  log.handlers.onSignedIn({ user: { id: "u1" } });
  assert.equal(seen.length, 1);
  await m.unmount();
  assert.equal(log.stopped, 1);
});

test("SPEC16_9 usePasskeyAutofill mounts nothing when conditional mediation is unavailable", async () => {
  const { realm, log } = autofillRealm(false);
  const m = await mountAutofill(realm, () => {});
  await settle();
  assert.equal(log.started, 0);
  await m.unmount();
  assert.ok(typeof R.usePasskeyAutofill === "function", "usePasskeyAutofill is not exported");
});
