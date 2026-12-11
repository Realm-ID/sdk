/**
 * `mfa_too_many_fails` is a "may arrive" literal (SPEC §3.3): typed on `ErrorCode`, NEVER registered in the
 * known set. This is a GUARD, not a red test: it passes before the type edit and must keep passing, because
 * registering the code would move it off `details.server_code` for callers already reading it there. The
 * type half lives in `typetests/may-arrive.ts`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { isKnownErrorCode } from "./errors.js";
import { errorDetails } from "./envelope.js";

test("mfa_too_many_fails is typed but not registered: isKnownErrorCode is false", () => {
  assert.equal(isKnownErrorCode("mfa_too_many_fails"), false);
});

test("an envelope with mfa_too_many_fails still lands in details.server_code", () => {
  const body = { error: { code: "mfa_too_many_fails", message: "locked" } };
  assert.deepEqual(errorDetails(body, 429), { server_code: "mfa_too_many_fails" });
});
