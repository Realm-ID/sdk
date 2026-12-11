// Type-level test (SPEC §3.3 "may arrive" literal). Never emitted: tsconfig.typetest.json is noEmit and
// `typecheck` runs it. Before `mfa_too_many_fails` joined the `ErrorCode` union the comparison below was
// TS2367 ("no overlap"); it must compile with no cast.
import type { RealmError } from "../src/errors.js";

export function isMfaLocked(e: RealmError): boolean {
  return e.code === "mfa_too_many_fails";
}
