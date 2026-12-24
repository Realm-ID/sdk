# TODO-ARCHIVE — sdk/

Closed, retired or superseded records, kept for traceability. See [`TODO.md`](TODO.md) for open, actionable items.

## Closed 2026-12-24 — organization directory calls

- [x] `web/packages/bff-realmid/src` — `mapTenant` and the `me` mapping build new objects and drop the SPEC §18.3 marks and `not_opened`, so a console on this adapter sees neither. Found 2026-12-24. DONE 2026-12-24: the adapter carries both (`bff-realmid/src/directory.test.ts`).
- [x] `web/packages/core/src/firebase-driver.ts:52-54` — the driver keeps one Firebase app under the fixed name `@realm-id/web` and reuses it whatever `cfg` says. After a sign-in through one project, a click for another project runs in the first one until the page is loaded again. Fix: name the app after its project and app id; test with two configs in one page. Read in code, not run (2026-12-24). DONE 2026-12-24: `firebase-driver.test.ts`, RCA in `DECISIONS.md`.

## Closed 2026-12-16 — Go example modules built in CI

- [x] **`go/examples/admin`, `go/examples/server` — separate Go modules with no tests, built by no CI job** (found 2026-12-15) — `scripts/go-addons.sh examples` vets and builds both, `make build-go-examples` runs it as a step of the `go-addons` CI job; a new `go.mod` under `go/examples` fails `test_go_addons.py` until it is added to `EXAMPLES`. See DECISIONS 2026-12-16.

## Closed 2026-12-16 — release check counts only `main`

- [x] **`scripts/require_green.py` accepted a green manual run from any branch, and printed a traceback on a JSON list** — only runs on `main` count now (owner ruling 2026-12-16); an answer that is not a JSON object is "cannot verify". Same change in cli.

## Closed 2026-12-16 — with java 0.66.0

- [x] **No release gate for the add-on tag forms `go/secrets/gsm/v*` and `go/secrets/redis/v*`** (filed after `go/secrets/gsm/v0.1.0`, 2026-11-01, was pushed ungated) — the tag gate and `make release-check` (`gsm`, `redis`) cover both, `release.py` in the umbrella repo accepts both, and `verify-go-release.yml` compares the core version for `go/v*` tags only. `go/secrets/redis` is still untagged, so neither form has been released through the new path yet.
- [x] **Wire `scripts/contract-parity.py` and its suite into CI** (filed 2026-09-06, W1-B) — the suite runs in `ci.yml`; the comparison itself needs the issuer spec, so it runs in the umbrella repo's CI (the public-private comparison job, 6 of 6 passed on its first run, 49609540698) and in `make prepush` here.

## Closed 2026-12-15 — suites to GitHub CI

- [x] **`scripts/pre-push.test.sh`, `scripts/git-env-leak.test.sh` integration pending** — the hook test was rewritten for `make prepush` and passes; `git-env-leak.test.sh` now has a `leak_case` for it. CI runs both (`gate-tests`, `script-tests`).

## Closed 2026-12-11 — ts/web/docs batch on branch `do-now/sdk-tsdocs` (see DECISIONS 2026-12-11)

- [x] **Siblings typecheck against an old PUBLISHED `@realm-id/web`** — admin/firebase/google devDependency ranges raised to `^0.16.0`, nested lock entries gone. **Re-checked 2026-12-12 (the gate had run on the host only):** `/usr/bin/grep -c 'packages/[a-z-]*/node_modules/@realm-id/web' web/package-lock.json` = 0; commit `99664de` was never pushed alone (no run has that head sha), but CI run 48745707166 on `a733e12` (a descendant) ran the `Web (tsc + node --test, per package)` job: success, as did da8bd5e and d40eedf. Stays closed; the regression guard is still open in `TODO.md` (Web-package test infra).
- [x] **Partner guide: the `role` claim is a partner-visible CONTRACT** (item 1 of the 2026-08-31 list) — stated, with the corollary, in `docs/partner-integration-guide.md`.
- [x] **ts JWKS fetch has no timeout** — `jwksTimeoutMs`, default 5000; SPEC §2. Body stall covered, test `ts/src/verifier-jwks-failure.test.ts` ("body that stalls"); validation test added 2026-12-12.
- [x] **CI `TypeScript` job cap and dudect threshold flake** — already fixed: `ci.yml` cap 15, retry-until-all-attempts-leak in `ts/src/ctexp.dudect.ts` (DECISIONS 2026-12-09); header comment corrected.
- [x] **ts `mfaVerifyOtp` `onBehalfOfIp`** — ts half (java half stays open in TODO.md).
- [x] **`onAuthFailure` called without `stage`** — `origin` and `verify` now passed (handler stages stay open in TODO.md).
- [x] **web-admin `0.29.0` / `0.30.0` headings** — marked not published, shipped in 0.30.1.
- [x] **Test filename with a private id** — renamed `ts/src/contacts-proof.test.ts`.

## Closed 2026-12-11 — do-now batch sdk-goj (fixed on branch do-now/sdk-goj; nothing released or tagged)

- [x] `SPEC.md` §X.6 — the Go single-factor example passes `RealmID:` to `realmid.OTPLoginRequest`, which has no such field (`go/auth.go:853-858`: Identifier, Presented, Origin, TenantID); §X.4's request line says `{ realmId, … }` too. Found 2026-10-17 (ADR-116 W0 docs).
- [x] `java/CHANGELOG.md` — `0.40.0` (the ADR-101 work: `RoleScopes`, and
      `required_mfa_methods` / `can_invite_roles` leaving `RoleObject`) had NO
      per-package heading; `build.gradle.kts` was bumped and only the monorepo
      `CHANGELOG.md` recorded it. `changelog-hygiene.sh maven` would have caught
      it at publish. The `0.40.0` heading now added covers only the predicate
      port, so the ADR-101 java bullets are still missing from that section.
      *(Filed 2026-08-30.)*
- [x] **ts + java: type the identity-providers `passkey` object (`rp_id`, `sign_in`; issuer spec 0.71.0, ADR-126 D8).** go got it in `0.81.0`; `ts/src/identity-providers.ts` and `java/.../idp/IdentityProvidersResponse.java` still drop it on a re-serialising BFF (absent = "did not say", never "off").
- [x] `sdk/java/src/main/java/dev/realmid/sdk/Realm.java:162` pass the realm's `clock` to `new RealmInfoClient(http, realmId, true, clock)` so the 30 s discovery retry window follows the injected clock.
- [x] Java dudect `CtExpDudectTest.ctExpIsConstantTime` (limit `max|t| < 10`) is a release-blocking
      FLAKE on hosted runners: the same commit `d1d68b0` scored 1.28 (CI run 41316226067) and 11.19
      (publish-maven run 41317032442, which blocked `java-v0.56.0` until a re-run); `java-v0.55.0`
      scored 5.95. Code under test unchanged. Options: repeat-and-take-min (dudect's own advice for noisy
      hosts), or run it in CI only and not as a publish gate. Measure the spread first. Datapoint
      2026-11-03: 12.31 on CI run 41590906947 attempt 1 (`main`, before `java-v0.57.0`; attempt 2 green).

## Closed 2026-12-06 — docs on main

- [x] **`docs/error-reference.md` `mfa_reset_self` row** (403 on `DELETE /tenants/{id}/users/{uid}/mfa` for the caller's own row; issuer `v0.154.4`). Written in the "Credential, realm-config, MFA and paging codes" table. The issuer-side re-vendor (`scripts/revendor-claims.sh`, drop the pending line in `undocumented_error_codes.txt`) is filed in `issuer/TODO.md`.

## Closed 2026-11-13 — done on main (go 0.76.1; ts / java unreleased)

- **`go/middleware.go` `mintMFAChallenge` — a stale-MFA 412 for a person with NO confirmed factor was `mfa_required` with an EMPTY token** (go/ts/java) — the issuer's `/auth/mfa/challenge` now answers `412 mfa_registration_required` with an enroll token (ADR-096 D4 amendment) and all three middlewares relay it; one red-then-green test per language. SPEC §10.4 step 4; `DECISIONS.md` 2026-11-13. Not released.

## Closed 2026-11-04 — done in go 0.75.0 / ts 0.62.0 / java 0.59.0

- **`Token()` — a hop that ends in an error drops the newer rotated refresh token** (go/ts/java) — once a hand-over was followed, every error carries the newest token (`RefreshHandedOverError` / `RefreshHandedOverException`) except token-level ones; TokenManager adopts it from both types; sink failure attached, not swallowed. Plan `plans/2026-11-04-token-handover-and-turnstile.md`; SPEC 9e958cc + 8dc6193; ts 48af9d9 (red 5 → 631/631); go 04a98a1 red 5/7 → f1bc5a7 (7/7, -race -count=3 21/21); java 780aa48 red 7/18 → 20cee3a (597/597); `make check` solo PASS 29 gates. Release tags: see `docs/release-ledger.md` (root).
- **Go doc comments for `UsersClient.EnrollMFA` / `ConfirmMFA` — self-only** (issuer 705df35, owner ruling 2026-10-14) — written into `go/tenants.go` for go 0.75.0.

## Closed 2026-11-04 — owner question ruled (carried-token sink failure)

Moved here from `OPEN-QUESTIONS.md` when the owner ruled (plan
`plans/2026-11-04-token-handover-and-turnstile.md` Q5; `DECISIONS.md` 2026-11-04,
"Token: an error after a hand-over carries the newest refresh token"). Filed the
same day by SPEC `9e958cc`.

- **"Carried-token sink failure: which error does `TokenManager` surface?"** —
  RULED option A, as recommended: in all three languages, for both
  `RefreshSupersededError` and `RefreshHandedOverError`, the caller gets the
  ORIGINAL error (code, status and carried token unchanged) with the sink failure
  ATTACHED — Go in the wrapped message (as `go/token_manager.go:159-161` already
  does), java `addSuppressed`, ts the new `persistError` field. ts stops throwing a
  replacement `server_error` (`ts/src/token-manager.ts:192-197`); java stops
  swallowing it (`java/.../auth/TokenManager.java:211`). SPEC §4.2.1 *When the
  sink also fails*. Code lands with the go `0.75.0` · ts `0.62.0` · java `0.59.0`
  hand-over work. The filed question read, in brief: Go wrapped the sink error into
  the original's message; ts replaced the original (losing its type and token)
  with a new `server_error` whose `cause` was the sink error; java ignored the sink
  failure and rethrew the original; options A (Go's shape) / B (java's) / C (ts's).

## Closed 2026-11-03 — done in released go 0.74.0 / ts 0.61.0 / java 0.58.0

- **`Config.BaseURL` is both the JWKS/issuer fetch URL AND the required `iss` prefix** (found by the 2026-11-03 device-login e2e) — optional `issuerUrl` / `IssuerURL` (expected `iss` host, default `baseUrl`; every fetch stays on `baseUrl`) in all three languages, plus `iss` must name the verifier's OWN realm (checked before any JWKS fetch), plus no realm-less verifier (ts/java BREAKING, owner ruling). Plan `plans/2026-11-03-sdk-expected-issuer.md`; SPEC 7e18f92, go 5b514d5, ts 141ce32, java c5dc288, refuse d8f1554; tags verified 3/3 each. Consumer: api 7297572 (`ISSUER_PUBLIC_URL`), root 9c9ed44 (test stack off the 4cd0550 overlay; positive control `401 wrong_issuer` with it unset).

## Closed 2026-11-01 — done in released go 0.71.0 / ts 0.59.0 / java 0.55.0

- **`go/errors.go` — Partner request (2026-10-30): `realm_suspended` / `tenant_suspended` (410) constants and predicates** — `ErrCodeRealmSuspended`/`IsRealmSuspended`, `ErrCodeTenantSuspended`/`IsTenantSuspended` in go 0.71.0, ts/java parity in ts 0.59.0 and java 0.55.0 (web-admin 0.26.0 bundles it). That partner's session still to be told the version.

## Closed 2026-10-03 — verified already done (owner-approved sweep)

- **`@realm-id/web` `completeSignIn` should recognize an OIDC *error* return** — done in `9506e7f`; `web/packages/core/src/realm.ts:268-271` calls `readCallbackError` before the code check.
- **Email-based ownership transfer** (`admin.tenants.transferOwner`) — done in `e1be615`; `web/packages/admin/src/tenants.ts:99-100` sends `new_owner_email`; covered by `tenants-owner.test.ts`.
- **`bff.home()` / `bff.tenantFull()` return loose `{ [k: string]: unknown }`** — typed `HomeResponse` (`web/packages/admin/src/types.ts:492`) and `TenantFullResponse` (`:499`).
- **`membership_not_found` in NONE of the three taxonomies** — done in `9506e7f`; present in `ts/src/errors.ts`, `go/errors.go`, `java/.../ErrorCode.java`.

> ⚠️ **DOWNGRADED 2026-09-02 after validating it against source — this is NOT a
> live defect, and the version below (filed 2026-09-01) was wrong in the way that
> would have cost the most: it prescribed a three-language redesign for a path no
> SDK lane can reach.**
>
> What is TRUE: `narrow()` returns the stored cap unchanged when
> `RolePermissions == nil` (`authsvc/user_api_key_login.go`), and the refresh
> lane passes exactly that. A user-API-key session IS refreshable — `AuthMethod`
> is `user_api_key`, which `isCredentialBootstrapped` does not list, and the class
> is `ClassUser`, so `MintForRefresh` falls through to `MintForTenant`.
>
> What is FALSE: that the SDK middleware widens anything. The capped mint is
> gated on `sess.ViaUserAPIKeyID`, which ONLY the `grant_type=user_api_key`
> exchange sets — and **the SDK has no user-key exchange at all**.
> `user_api_keys.go` is the key MANAGEMENT surface (create/list/update), not a
> login lane. Every session the middleware can create is provider/password/OTP,
> for which `recheckUserKeyForMint` returns nil and the capped mint is never
> taken. So the middleware's refresh cannot widen a cap that cannot exist.
>
> What it actually is: **the specified contract**, not a bug. ADR-100 D6/D18 say
> the operand is optional and absent means unnarrowed, and
> `TestRolePermissions_NarrowTheCapAtMint` pins exactly that as a deliberate
> POSITIVE CONTROL — omit the field on refresh and the cap comes back unnarrowed.
> A "fix" would have to change the ADR and that test, not the SDKs.
>
> The residual hazard, which is real but is a DOCUMENTATION problem: a caller who
> exchanges a user key themselves and then refreshes without re-supplying the
> list gets a wider token than they held. `TokenRequest.RolePermissions` already
> says so in bold ("Supply it on EVERY mint... comes back WIDER"), and RealmID's
> own BFF (`api/internal/middleware/refresh.go:53`) already threads it onto every
> mint including refresh. **Nothing to build.**
>
> ⚠️ It WOULD become live if an SDK user-key exchange were ever added. If you add
> one, the resolver question below becomes real — that is the trigger to watch
> for, not a task to schedule.
>
> ~~Needs a design pass~~ — withdrawn. The design question it posed ("no handler
> configured cannot mean do nothing") only exists on a lane that does not exist.
>
> ✅ The one REAL finding in the original entry is FIXED: the comment at
> `authsvc/user_api_key_login.go` claiming *"this lane is ADR-089
> access-token-only"* was false — the same function mints a refresh token, stores
> its hash and returns it. Corrected in issuer, with the reason recorded.
>
> **Standing lesson (this is the third time):** a TODO's defect description is a
> timestamped CLAIM, not a finding. This one quoted issuer source accurately and
> still reached the wrong conclusion, because it never checked whether the lane it
> blamed could produce the session the defect needs.

> ✅ **CLOSED 2026-09-03 — the derived-claims seam is complete on EVERY lane in
> all three SDKs.** This entry described the refresh hole and said "Not started"
> while `Config.Scopes` and the refresh enrichment were already shipped and
> tested in go/ts/java (`derived_claims_refresh.go`,
> `derived-claims-refresh.test.ts`, `DerivedClaimsRefreshTest`). It had gone
> stale in the direction that costs the most: it would have sent someone to
> rebuild a shipped seam.
>
> The half that WAS still open is now done too. The entry's own line —
> *"`mintProductRoles` has exactly THREE call sites"* — was the hand-maintained
> list that hid it. The lane set is now DERIVED from the package AST
> (`go/derived_claims_lanes_test.go`), and it found **two** uncovered lanes,
> `OTPLogin` and `MFAVerify`/`MFAVerifyOTP`, where the report that prompted the
> guard had named only the second. Fixed and behaviourally tested in all three
> languages. Why + RCA: `DECISIONS.md`, 2026-09-03.
>
> ⚠️ **Still owed to a partner:** they reported the MFA lane and have not been told
> it is fixed, nor that a second lane was found alongside it.


> **Reorg note (2026-07-21):** purged ~20 completed entries and regrouped by
> theme. See root `DECISIONS.md` 2026-07-21.

> **Validation sweep (2026-08-03):** every item re-checked against the tree.
> One is **done and removed** (the swagger `TransferOwnerRequest` schema — it now
> carries `owner_user_id`, `outgoing_owner_role`, `leave_entirely`,
> `new_owner_email` and `suspend_outgoing_owner`, plus the ADR-087 two-caller
> note, `issuer/docs/swagger.yaml:2253`). Everything else was confirmed still
> open by grep, evidence inlined. **One item got worse and is called out below:
> the Go `Version` const has drifted a third time and the drift is LIVE.**

> **Validation sweep (2026-07-28):** every item below was checked against the
> tree. Two were **done and are removed** — `admin.platforms.updateConfig`
> (a typed `RealmConfigPatch` surface has existed since web-admin 0.8.8,
> `web/packages/admin/src/platforms.ts:155`, with `getConfig` at `:142`), and
> "type the two ADR-078 provider-MFA keys" (`accept_provider_mfa` is in
> `web/packages/admin/src/types.ts`). The rest were confirmed still open by
> grep — the per-item evidence is inlined.

> **DONE 2026-08-05 — "Release script should assert the Go `Version` const
> matches the tag."** The third drift was live (`0.38.0` declared against tag
> `go/v0.44.0`). Fixed as this item specified — **the check, not the bump**:
> `.github/workflows/verify-go-release.yml` asserts the const equals the pushed
> `go/v*` tag (and is dispatchable against the newest existing tag at any time),
> the const now reads `0.44.0`, and the 31-line accreted doc comment was cut to
> the rule plus a pointer at the check — the prose was half the mechanism, since
> a declaration wearing that much narrative reads as maintained. Mutation-verified
> (fed `0.38.0` against tag `0.44.0`, it fails). **Stated tradeoff:** the check
> fires at TAG time, so it makes a bad publish loud rather than preventing it;
> because tags are immutable once the proxy has cached them, the remedy on red is
> the next patch version. Rationale in `DECISIONS.md` 2026-08-05.

> **BOTH TAG-HYGIENE RESIDUALS DECIDED 2026-08-23 (user call) and shipped.**
> **ts/java annotation — ENFORCED**, in both publishers, as the FIRST step so it
> runs before anything is released. That ordering turns out to matter more than
> the decision did: unlike `go/v*`, nothing has been published when the check
> fires, so the remedy is to delete the tag and re-cut it annotated. The script
> has a separate `annotated-prepublish` mode purely to print that remedy instead
> of Go's "ship the next patch version", which would burn a version for nothing.
> **Pre-tag check — ADOPTED.** `tag-hygiene.sh unreleased-go` runs in the CI Go
> job on main and every PR and fails when `go/` differs from the tag matching its
> declared `const Version`. The accepted cost is a policy: after a release, the
> first PR touching `go/` must bump the const. Mutation-verified against the real
> tree (declaring the released `0.44.0` reports 12 changed files and fails).
> Rationale: `DECISIONS.md` 2026-08-23.

> **DONE 2026-08-24 — `platform_not_found` is registered in all three
> languages** (ts `0.38.0` / go `0.46.0` / java `0.36.0`), and so are the seven
> other codes the sweep found out of sync. **Both halves of this item's premise
> were false**: the three taxonomies were EIGHT codes apart, and "all three
> agree" was never evidence of intent in the first place — the lists are
> hand-maintained from one SPEC, so one omission propagates to all three and
> agreement is what a shared oversight looks like.
> `scripts/taxonomy-parity.py` now measures it every CI run.
> Shipped BREAKING with the migration named (match both codes). See
> `DECISIONS.md` 2026-08-24 (later). Original entry, kept for its history:
> ~~**`platform_not_found` is not in the `ErrorCode` taxonomy (all three
> languages).**~~ The issuer returns it on `GET /platforms/{id}`,
> `GET /admin/platforms/{id}`, `PATCH /platforms/{id}` and others, but it is
> absent from `ts/src/errors.ts`'s `KNOWN_CODES`, from `go/errors.go`, and from
> the Java taxonomy — so `mapErrorResponse` falls back to `statusToCode(404)` and
> every caller sees the generic `not_found`. Consistent across the three SDKs, so
> no language is the outlier; that is why it reads as intentional and may be.
> **Decide, don't drift:** either add it in lockstep (a SPEC change + three bumps)
> or document that platform-scoped 404s normalize deliberately. **The upgrade
> hazard if it is added:** any consumer today catching `not_found` on a platform
> route silently stops matching, so it is behaviour-breaking despite being purely
> additive to a union. Filed 2026-08-06 while wrapping the by-id reads, where the
> first draft of the test asserted the specific code and failed.
> *(Whatever is decided, the 404 must stay indistinguishable between "not yours"
> and "never existed" — that is a security property, not a taxonomy question.)*
> ~~**`java/CHANGELOG.md` has no `java-v0.34.0` entry.**~~ **BACKFILLED
> 2026-08-25** from release commit `1b5e1c0` (the same commit that cut
> `go 0.44.0` / `ts 0.35.0` / `java 0.34.0`), cross-checked against the
> matching entry in `../CHANGELOG.md`. Entry now sits between `java-v0.35.0`
> and `java-v0.33.0`. The mechanism that let this happen was already closed
> 2026-08-24 (`scripts/changelog-hygiene.sh`).
> >
> ~~**`ts/CHANGELOG.md` is missing `0.29.0`–`0.35.0`.**~~ **BACKFILLED
> 2026-08-25**, all seven versions, from their release commits (`ffa935c`,
> `a512679`, `b6c9ad0`, `52f4eb1`, `398c3ef`, `5f44408`, `1b5e1c0`) —
> cross-checked against each version's matching entry in `../CHANGELOG.md`,
> which already carried the full cross-language writeup for every one of
> these releases (nothing here was invented). The stale "Gap notice"
> blockquote at the top of the file is removed along with it. Verified via
> `scripts/changelog-hygiene.sh npm` (passes — it only gates the current
> version at publish time, so this is a spot-check of the seven headings by
> `grep`, not the gate itself).

> ~~**`changelog-hygiene.sh` gates PRESENCE, never ORDER — and `ts/CHANGELOG.md`
> had a six-release inversion nobody could have caught.**~~ **BUILT + CLOSED
> 2026-08-25 — `changelog-hygiene.sh order`, wired into `ci.yml`** (not into the
> publishers: order is a property of the file at all times, and a publish-time
> check would order-verify `java/CHANGELOG.md` only on a Maven release).
> Subjects derived from `ts/` + `java/` + `web/packages/*`; refuses to inspect
> zero files AND zero headings; refuses to swallow a heading it cannot parse.
> Mutation-verified against the original defect (it names `0.36.0` at its exact
> line). **The root `CHANGELOG.md` is excluded on measured grounds** — multi-
> language headings, and 15 of its 64 carry no date, so no total order exists to
> assert. **It found a second defect immediately**: `## Unreleased` at the BOTTOM
> of `ts/CHANGELOG.md`, recovered as `0.13.0` from three agreeing pieces of
> evidence, with the one piece that does NOT agree (SPEC v0.7.0 vs v0.8.0) left
> standing in the entry rather than smoothed over. Full reasoning in
> `DECISIONS.md`.
> >
> The ORIGINAL text of this item, kept because it separates what was fixed by
> hand from what the gate now prevents:
> > Found 2026-08-25 while verifying the backfill above: `0.36.0`
> > (2026-08-06) sat between `0.29.0` and `0.28.0`. A reader scanning a
> > descending changelog stops at the first heading below what they want, so
> > `0.36.0` was invisible in exactly the way the seven missing entries were —
> > a version that is present and unreachable reads the same as one that is
> > absent.
> > **Moved into place 2026-08-25** (pure move: 35 insertions / 35 deletions,
> > no wording touched), so the file is now correct. **What is NOT fixed is
> > the mechanism**: the script checks that the version being published has a
> > heading, which says nothing about the ones beneath it, and the backfill
> > itself was only spot-checked by `grep` for the same reason. Add a
> > descending-order assertion over every `## ` heading in all three changelogs
> > (plus `web/packages/admin/CHANGELOG.md`), so it fails the next inversion
> > rather than the next reader. Not verified for the other three files — the
> > check is the point, not another hand sweep.
> >
> **The "not verified for the other three files" caveat is now discharged**: the
> gate reads all six per-package changelogs (63 headings) and reports the count,
> so "checked nothing" cannot read as "all clean".

> >
> ~~**`DECISIONS.md` needs an index and an archive split.**~~ **The filed file
> was not the problem file — corrected and closed 2026-08-25.**
> `sdk/DECISIONS.md` was **2,480 lines** / 61 entries when re-measured
> 2026-08-25 (up from the 2,261 the item said), but `issuer/DECISIONS.md` was
> **11,565 lines** / 198 entries the same day — 4.6× larger, and named in NO
> item anywhere. Both now carry the `decision-log`-skill treatment: a
> one-line-per-entry index under the H1 (linking into the archive where an
> entry moved) plus a `DECISIONS-ARCHIVE.md` split. `sdk/DECISIONS.md` →
> 1,285 lines main / 1,274 archive (22 recent entries kept, 39 moved,
> split at 2026-07-27). `issuer/DECISIONS.md` → 3,183 lines main / 8,598
> archive (46 recent entries kept, 152 moved, split at 2026-08-07). Every
> original `## ` heading verified present in exactly one of the two files
> post-split (diff of sorted heading lists, both repos) and every entry BODY
> verified byte-identical to the pre-split original (no rewording) — text was
> moved, not rewritten. No entry lost.
> **DONE 2026-08-06 — the ADR-081 role fields were NEVER actually missing, and
> the diagnosis in this item was wrong.** `assignable_to` / `can_invite_roles`
> ship on `RoleObject` in the tarball's bundled `@realm-id/sdk` and have for
> some time; the vendored `0.8.18` was verified to carry them. The "0 matches in
> `web/packages/admin/src`" evidence recorded on 2026-07-28 was **a correct grep
> supporting a false conclusion**: web-admin re-exports `RoleObject` from
> `@realm-id/sdk/internal`, so the fields were never expected to appear in
> web-admin's own source, and their absence there proved nothing. No repack was
> needed at any point.
> >
> The real remaining work was UI-side and is now done: `RealmRoles.tsx` carried
> five `r as AssignableRoleLike` casts over values already typed `RoleObject`.
> Those are deleted. **The casts, not the missing fields, were the defect** — a
> structural `as` over an SDK type silences exactly the drift the type exists to
> report, so they would have gone on passing had the fields genuinely never
> arrived. `AssignableRoleLike` survives as the pure predicate's deliberately
> tolerant input contract in `roleAssignability.ts` (it must still accept an
> older issuer's response omitting `assignable_to`), but no caller casts to it.
> >
> **The lesson is the verification method, not the fields:** this item sat open
> across eight repacks because it was re-checked by grepping SOURCE. Check the
> packed tarball — `npm pack <pkg>@<version>` — which is what finally settled it.
> ~~**`web-admin` needs `scopes.remove`** to match `scopes.rename`~~
> **FALSE, checked 2026-08-25 — it already had it.** `web-admin` does not
> implement `ScopesClient`; it re-exports the ts one
> (`@realm-id/sdk` is a SYMLINK to `../../../ts`), so `remove` arrived with ts
> `0.40.0` the moment it was written. The item was filed from the shape of the
> `rename` release rather than from the package. What was genuinely missing is
> a TEST: **no test in this package went through `createAdmin` at all**, so the
> wiring `0.8.20`'s changelog claims was unverified in both directions. Five
> now do (`src/scopes.test.ts`), each mutation-verified. `0.8.20`'s changelog
> entry amended in place — it is unpublished, so no version bump.
> The ui console screen stays blocked on PUBLISHING `0.8.20`, which is CI.
> ~~**`sdk/ts` `npm test` fails on the macOS host**~~ **FIXED 2026-08-25.**
> Host tree reinstalled (`npm test` 221/0 on macOS), and
> `scripts/npm-in-docker.sh <pkg> [npm args...]` now shadows `node_modules` with
> a per-package named volume so a container run cannot reach the host tree.
> **The entry's own diagnosis was wrong in both halves and that is the finding:**
> the prescribed fix — shadow `node_modules` in compose — was ALREADY shipped
> (`tests/docker-compose.test.yml`'s `sdk-e2e-ts`, since `dbeeb75`, with a
> comment naming this hazard), and the cause was the unshadowed `docker run -v
> "$(pwd)":/w` recipe **this entry published as the workaround**. Reproduced in
> both directions before and after. RCA: `DECISIONS.md` 2026-08-25.


> **An SDK↔issuer E2E suite now exists: `tests/sdk-e2e/` in the umbrella repo**
> (2026-08-21). TS + Java halves, run in-network against the seeded stack under
> compose profile `sdk-e2e`. **Its first run found two defects no unit suite
> could see**, both the same shape — the fixture agreed with the client while
> both disagreed with the server:
> - ts `listSessions` returned `[]` against every real issuer (decoded
>   `{sessions}`, the wire is `{items,next_cursor,total}`). FIXED in ts `0.37.0`.
> - a device label with a control character never reached the server in ANY SDK;
>   the transport refuses such a header value. FIXED in go `0.45.0` / ts
>   `0.37.0` / java `0.35.0`.
>
> **Add any new parity check to the E2E suite too, not only to the unit suites.**
> A parity claim verified only against a fake server is a claim about the SDK's
> own beliefs.

> ~~**TS `listSessions` returns the FIRST PAGE only.**~~ **DONE 2026-08-21,
> ts `0.37.0` — BREAKING.** Now returns `Paginated<SessionInfo>` and follows
> `next_cursor`. All three languages page as of go `0.45.0` / ts `0.37.0` /
> java `0.35.0`; SPEC §4.6 updated, since it documented the divergence as a
> standing carve-out.
> **The deciding argument was internal consistency, not cross-language
> tidiness**: `Paginated<T>` is already exported TS public API and already what
> `federationBindings.list()` returns, so the bare array was the odd one out
> *inside the TS SDK itself*. Two non-breaking options were weighed and
> rejected — looping internally behind the array signature (unbounded, no early
> stop, keeps the SPEC §7 carve-out) and adding a second paged method (leaves
> the truncating call as the default one everybody reaches for). A compile
> error with an obvious fix beats the same call quietly returning a different
> row count.
> **Verified against a REAL issuer**, not only a fixture: the new e2e case
> drives the issuer's own `pagedSlice` with `limit: 1` so two sessions force a
> second page, and asserts as a PRECONDITION that the server emits
> `next_cursor` at all. Mutation-verified three ways. Also fixed on the same
> lines: `docs/integration-guide.md` §4.5 showed the old array call AND read
> `s.createdAt`/`s.lastUsedAt`, fields TS has never returned.
> Rationale: `DECISIONS.md` 2026-08-21 (latest).
> ~~**`gofmt -l` reports FOUR files**~~ — **DONE 2026-08-21, formatted AND
> gated.** The diff is whitespace-only bar one import reorder in
> `middleware_test.go`; `go test ./...` green.
> **The gate is the real change, and finding out why it had never been built is
> the finding.** This entry deferred to "the issuer has a matching open item for
> a CI `gofmt` gate", and that issuer item had been re-noticed three times
> (2026-07-28, 2026-08-05, and implicitly here) as "ten minutes of work". It was
> not ten minutes, because **`Realm-ID/sdk` had no push/PR CI at all** — only
> two tag-triggered publishers and `verify-go-release.yml`. There was no
> workflow to add a step to. An item naming a step inside a workflow that does
> not exist reads as trivial and is not.
> New `.github/workflows/ci.yml` runs go (gofmt + build + vet + test), ts (tsc +
> node --test) and java (gradle test) on push and PR, jobs independent so a
> broken toolchain in one cannot hide a red suite in another. The issuer's unit
> job gained the same gofmt step. Both gates mutation-verified; all three job
> command sets verified locally in containers, since Actions is down and cannot
> run them. Original entry:
> ~~**TS: BFF on-behalf-of parity**~~ — **CLOSED 2026-08-21 BY MEASUREMENT.
> Do not re-open as a build task.** The item asked for a `userId` +
> `X-On-Behalf-Of-User` path in TS "because Go and Java have it". Checked
> against a live issuer (`tests/sdk-e2e`) before writing any code:
> - platform bearer + bare `X-On-Behalf-Of-User` → **401
> `x_user_token_required`**. Issuer v0.66.0 removed that mode: the id was an
> unauthenticated user id any platform-key holder could use to act as any
> user in the realm.
> - platform bearer + `X-User-Token`, **no id at all** → **200**.
>
> So TS was never missing the working mode — `realm.withUserToken(jwt)` has sent
> exactly that since ts `0.33.0`. **Building the item as written would have
> shipped a mode the issuer refuses**, the "documented, wired, does nothing"
> shape this workspace keeps paying for.
> **What was wrong on the Go/Java side is the real finding:** their `UserID`
> path sends the id with NO user token, so it 401s against any current issuer
> unless the caller separately threads one. Both now refuse locally, naming the
> remedy. **Scoped carefully** — the id is an IDENTITY pivot on sessions/MFA-self
> (`derivePlatformActsOnUser`) but a DOMAIN PARAMETER on the OTP routes
> (`internal/httpapi/otp.go`: "NOT an authz pivot"), so Go's `resolveOnBehalfOf`
> takes an `idAssertsIdentity` flag and OTP passes false; a blanket refusal broke
> three OTP tests, which is how the distinction was found.
> **Nine tests (7 Go, 2 Java) were PINNING the dead mode** — asserting a bare
> on-behalf-of id against a fake server that accepts anything. Updated to thread
> a user token. Same shape as every other "the guard tested the half that was
> not broken" finding here.
> **Java: implement the ADR-041 client-side realm pin.** **DONE 2026-08-21,
> java `0.35.0`.** `PlatformTokenManager` decodes the freshly-minted platform
> token and raises `REALM_MISMATCH` when its `iss` does not end in the
> configured realm; `Realm.builder()` wires the realm id in, so the pin is on
> for every partner-built client.
> **The finding is the WIRING, not the check.** Four manager-level tests pass
> with `Realm` passing `null` for the realm id — i.e. with the pin dead for
> every real consumer — which is this workspace's recurring "correct one layer
> below where it must fire" shape. `RealmPinWiringTest` builds through
> `Realm.builder()` and is the only test that dies under that mutation.
> **The skip branch is load-bearing and was nearly missed**: treating an
> undecodable token as a mismatch (the obvious "stricter" reading) turns every
> opaque access token into an auth failure — mutating it red 130+ tests across
> the suite, because every fixture mints an opaque `pt-…`. A pin is a
> provenance question, not a token validator.
> **Device-name (ADR-062) lockstep** — **DONE 2026-08-21** (java `0.35.0`,
> ts `0.37.0`).
> ⚠️ **This entry said "JAVA ONLY now" and that was WRONG.** TS had only the
> READ half (`SessionInfo.device_name`); `LoginRequest` had no `deviceName` and
> nothing in `ts/src` ever sent `X-Device-Name`, so the send half was **Go-only**
> and a TS consumer could display a label it had no way to set. The claim
> survived because the read half is the visible one — the same "check the
> artifact, not the shim" lesson this item already carried, one layer over.
> Both SDKs now send the header on the **user grant only** (never the platform
> bootstrap, an M2M mint the issuer records no device for) and Java's `Session`
> gains `deviceName()`. Java's session-list fixture had been serving
> `device_name` all along while `@JsonIgnoreProperties(ignoreUnknown = true)`
> swallowed it — a test can serve a field for months and assert nothing about it.
> ✅ **The re-vendor half was CLOSED 2026-08-06, and the alarm in this item was
> false.** The prior note claimed the committed tarball lacked `device_name` and
> that "eight repacks shipped without picking the field up". Checked inside the
> vendored artifact — `tar -xzOf vendor/realm-id-web-admin-0.8.18.tgz
> package/dist/types.d.ts` — and `device_name?` is declared on `ActiveSession`.
> It was already there. `ui/web/src/Settings/Sessions.tsx`'s local
> `& { device_name?: string }` augmentation is deleted; the component reads the
> field at two sites, so `tsc` passing after the deletion is a real check that
> the SDK type carries it, not a vacuous one.
> **Why this stayed open so long is the reusable part:** the item was re-verified
> three times by checking whether the SHIM still existed in `ui/`, which it did —
> but a shim outliving its need looks identical to a shim still needed. The
> question "is the field in the tarball?" was never asked until now.
>
> **CLOSED 2026-08-06 — `GET /platforms/{id}` in the PARTNER SDKs is NOT
> NEEDED. Do not re-open without a named caller.**
> ✅ The two browser wrappers shipped: `platforms.get(id)` (web-admin `0.8.19`)
> and the staff-side `admin.getPlatform(id)` (`@realm-id/sdk` `0.36.0`).
>
> **The item's premise was false.** It justified partner-SDK work with "it is
> the read the CLI's `platforms describe` needs". **The CLI does not use the Go
> SDK at all** — `cli/go.mod` requires only `gopkg.in/yaml.v3`, and requests go
> through its own `newRequest` helper. Its commands are DERIVED from an embedded
> copy of the issuer swagger at runtime (`buildCommands`), and `deriveCommand`
> already maps a trailing `{param}` + GET to the verb `describe`. Re-vendoring
> the spec (`0.20.0` → `0.24.0`) delivered `platforms describe` AND
> `admin platforms describe` with no code change — verified by building the CLI
> against both specs and diffing the command tree. Shipped in `cli` 2026-08-06.
>
> **So the cost estimate was wrong in BOTH directions**, which is why it stalled:
> "the wrapper is small" understated it (there is no `platforms` resource in
> `go/`, `ts/` or `java/` at all — `/platforms/mine` appears only inside the
> `realm.Info()` discovery path, and `SPEC.md` has no Platforms section, so it
> would be a new surface + a SPEC change + three releases), while the CLI half
> was overstated (a file copy). Neither number was checked against the consumer.
>
> **What would re-open it:** a partner asking to read a platform from a server
> SDK. Until then there is no caller — building it would add a `SPEC.md`
> section and three implementations for nobody. If it does re-open, settle
> first whether `mine()` moves onto the same resource so `realm.Info()` consumes
> it rather than reimplementing it.
  **Authorization is inherited from `/platforms/mine`**, including the
  `scope="platform"` branch — so an M2M platform key works, which is the whole
  point. A platform the caller cannot see returns `404`, never `403`: wrappers
  must not translate that into a "forbidden"-flavoured error, because the
  indistinguishability is deliberate (issuer `DECISIONS.md` 2026-08-06).
  The staff-side `GET /admin/platforms/{id}` stays OUT of the partner SDK, per
  the `/admin/*` rule below; it belongs in `@realm-id/web-admin`.
> **The `## Docs` section note, archived 2026-09-13 — and its "Empty" claim
> was FALSE by the time anyone read it again.** The closure it reports is
> real and is why it is kept: the `TransferOwnerRequest` schema backfill was
> verified done on 2026-08-03 and removed. What was wrong is the word
> *Empty*. The note sat directly under `## Docs` in `TODO.md`, and **25 open
> items were later appended beneath it** without anyone removing it — so the
> heading carried a standing "nothing here" for weeks while it held most of
> the file's unwrapped-surface work.
>
> Nobody re-read it, because a parenthetical saying "nothing here" is exactly
> the line a reader skips. That is the same mechanism as the cli "Broken
> today" banner (which told sweeps to skip a section for three days after
> three items were filed under it) and the umbrella's "Release gate —
> EXECUTED, except §2" heading (whose §2 was in fact closed). **A
> section-level status claim is a claim with a date on it**, and nothing
> re-checks one when the section changes underneath it.
>
> The original note, verbatim:

*(Empty. The `TransferOwnerRequest` schema backfill was verified done
2026-08-03 and removed.)*
> ~~**`go/http.go` — an UNCANONICAL error code nested INSIDE the `error` object**
> (`{"error":{"code":"role_owner_only",…}}` with nothing at the top level) is
> dropped.~~ **CLOSED 2026-08-30** (`938483b` for go; the three-language check
> this item asked for landed with the contract settle — the key is
> `details.server_code` everywhere, `SPEC.md` §3.3).
>
> **What it was:** `errorFromEnvelope` skipped `code` when collecting the nested
> object's siblings, so `detailCode`/`specificCode` could not see it and
> `mapRoleErr` et al. fell back to the status. It worked only because the issuer
> ALSO emitted the specific code at the TOP level beside the nested object — a
> handler that stopped doing that would have silently lost every sentinel
> mapping. `ts/src/errors.ts` and the java equivalent were read for the same
> shape. *(Filed 2026-08-30 from W1a.)*
> **BOTH SETTLED 2026-08-30, before publish — see `DECISIONS.md` "one key, two
> levels".** ~~Cross-language KEY divergence for a preserved unrecognised error
> code~~ → **`details.server_code` in all three languages**, written into
> `SPEC.md` §3.3. `go` moved, because `SPEC.md` named neither key and its
> `Details["code"]` write had never been released, while `server_code` is read
> by four shipped consumers. The item's premise that "moving either breaks a
> published SDK" was half wrong, and the half that was wrong is what decided it.
> ~~Nested siblings not collected in ts/java~~ → **both levels are collected in
> all three, nested wins a collision.** The item called this a parity gap; it was
> a LIVE defect. GoFr's `createErrorResponse` renders the issuer's merged
> `Response()` map under the top-level `error` field, so EVERY issuer gate
> payload is nested and a ts/java partner driving a step-up against
> `auth.realmid.dev` got an empty `details` — a challenge with no token. Only the
> reference BFF's own envelope puts it beside `error`, which is why the console
> never saw it.

> ~~**`web/BFF-SPEC.md` says nothing about what a PARTNER's BFF must do when it
> relays an issuer error envelope.**~~ **CLOSED 2026-08-30 (W5).** BFF-SPEC
> § Conventions now carries "Relaying an upstream error: preserve BOTH envelope
> levels" — both shapes shown, the flatten-is-silent failure named, and the
> existing readers (`parseErrorEnvelope`, `ParseErrorEnvelope`, `ProxyStatus`)
> pointed at so nobody re-derives one. The code-less GoFr 401 is called out in
> the same place.

## Closed 2026-10-01 — two owner questions ruled, and one parity gap pulled into v0.63.0

Moved here from `OPEN-QUESTIONS.md` and `TODO.md` when the owner ruled (root
`DECISIONS.md` 2026-10-01, "SDK v0.63.0 widened"). All three were filed by the
draft `289f85f` the same day.

- **"Should the middleware's logout route mark the access token revoked?"** —
  RULED, wider than the recommended Option A: the logout route revokes the whole
  SESSION (`sid`, falling back to `jti`). SPEC §10.1 step 3a, §6.7.
- **"Should `{name}` work in `exemptPaths` and `mfaProtectedPaths` too?"** —
  RULED Option B, permanently: `{name}` in `ScopeRule` paths and
  `mfaProtectedPaths`; `exemptPaths` stays literal. SPEC §10.2, §11.4.1.
- **"`/x/**` matches the bare `/x` in Go but not in ts or java"** (parity gap)
  — RULED: fixed in v0.63.0, ts and java aligned to Go, with a breaking-change
  note. SPEC §10.2. Now in-release work, not backlog.
- **"The refresh not-before: keyed on `sid` alone, or per membership?"**
  (filed by the amended draft the same day) — RULED (umbrella `52d0b6f`): a new
  per-realm org-session mode decides, default `concurrent` = per `(sid, sub)`;
  `exclusive` = per `sid`. SPEC §6.7.3. Only a rotating refresh moves the mark.


## ~~Partner ask (a partner, 2026-09-05) — a post-identity, PRE-MINT hook~~ — CLOSED 2026-09-13, BUILT as `OnIdentityResolved`

> **Option 1 was built and shipped** (go `0.58.0`, ts, java). The section below
> is the ask as filed, kept verbatim for its investigation — which remains the
> best written account of why option 2 was never available.
>
> **What closes it.** `AuthClient.mintProductRoles` (`go/auth.go:658`) fires
> `OnIdentityResolved` BEFORE `resolveProductRoles`/`resolveScopes`, and the
> comment there names this partner's case outright: *"a hook that fired after
> the resolvers would be useless to the partner it exists for — their Scopes
> handler reads the row this hook writes."* The refresh lane does the same
> (`go/derived_claims_refresh.go:82,93`). So the reconciler can seed the mirror
> and the scope resolver reads it within one authentication; the extra
> `/auth/token` round trip on every login can go. The hook lives on
> `Config`/`RealmConfig`/`Realm.Builder` — **never middleware** — so direct
> clients get it too, which the ask's §"Any cross-language hook is therefore a
> NEW three-language surface" correctly predicted it would have to.
>
> **Its four open questions, as answered by what shipped:** the seam now
> exists under the name `OnIdentityResolved`; its error refuses the mint
> UNCONDITIONALLY, with no knob (a caller expresses fail-open by returning
> nil); it is in all three SDKs; and it is NOT retried, so it must be
> idempotent.
>
> **The sharpest criticism in the section was also addressed.** It flagged
> that the ordering was "two adjacent statements with nothing enforcing it"
> and that no test would fail if they were reordered, because the hook and the
> resolver were tested in disjoint universes. `IdentityResolvedOrderingTest`
> now asserts the CAUSAL property — the resolver's return value is *produced
> by* the hook — and is mutation-verified: moving `fireIdentityResolved` below
> `ScopeClaims.resolve` turns it red.
>
> ⚠️ **Two things this does NOT mean, both easy to get wrong.** It is **not**
> literally a pre-mint hook — the first mint IS `POST /auth/login` — so do not
> document it as one. And its guarantee is *once per derived-claims
> resolution*, which is **vacuous on the credential-bootstrapped (api key,
> platform api key) and ADR-057 token-exchange lanes**, where neither the hook
> nor the resolvers run at all. Neither limit touches this partner, whose
> problem is the login lane with a scope resolver.
>
> Design: `docs/design/pre-mint-hook.md`. This does NOT close OQ-4 —
> `OnAuthSuccess` is still Go-only and middleware-only.

## Partner ask (a partner, 2026-09-05) — a post-identity, PRE-MINT hook

**NOT designed, NOT approved, NOT started.** Recorded verbatim in intent so it
is not lost; per this workspace's "discuss new features first" rule the model
and tradeoffs go to the owner before any code.

**Their problem, in their words.** `Config.Scopes` resolves their authorization
claim at MINT time by reading their local `users` row. On a login the mint
happens inside the SDK **before `OnAuthSuccess`**, and their local row is
written by their reconciler INSIDE that hook. So a brand-new user's first login
resolves against a row that does not exist yet and gets a **scope-less token**.
They repair it by re-minting after the reconciler — an extra `/auth/token`
round trip on EVERY login, now a permanent load-bearing piece of their auth
path, which they would like to delete.

**Why they cannot fix it themselves.** `ScopeResolver.Resolve` is contractually
side-effect free because the SDK retries it an unspecified number of times per
mint, so seeding from there would violate that contract N times per login. They
own no earlier seam.

**What would close it (either is sufficient, per them):**
1. A hook firing ONCE per authentication, after the principal's identity and
   tenant are known but BEFORE the first mint, where a relying party may perform
   side effects (write its local mirror) and whose error can FAIL the login; or
2. merely a DOCUMENTED GUARANTEE that `Config.Scopes` is called at least once
   AFTER `OnAuthSuccess` on the login lane.

**INVESTIGATED 2026-09-05 — OPTION 2 IS NOT AVAILABLE.** `Config.Scopes` is
never invoked after `OnAuthSuccess` within a single authentication, on ANY lane,
in ANY of the three SDKs. There is nothing to document; it would have to be
BUILT. Verified by reading the call sites, not inferred:

- **Login / OTP / password / MFA-verify** — the mint (and its scope resolution)
  happens INSIDE `Auth.*`, which returns before the middleware fires the hook:
  `middleware.go:485` → `auth.go:561` → `auth.go:658` `resolveScopes`, with the
  hook only at `middleware.go:505`.
- **Refresh** — the scope-resolving re-mint is an explicit statement ABOVE the
  hook block: `middleware.go:590` `enrichRefreshMint` →
  `derived_claims_refresh.go:82`, hook block starts `middleware.go:598`.
- **Tenant choice / `CompleteLogin`** — the hook NEVER fires: the middleware
  route table (`middleware.go:368-390`) has only Login/Logout/Refresh/MFAVerify,
  so `CompleteLogin` (`auth.go:603`) is a direct-API call the middleware never
  reaches.
- **ADR-057 token exchange** and **credential-bootstrapped (api key / platform
  api key)** — neither the hook NOR the resolver runs at all
  (`credential.go:35,98,150`, `platform_token.go:136-164`). A guarantee worded
  "after `OnAuthSuccess`" would be both vacuous AND misleading here.
- **ADR-089 no-refresh sessions** — the resolver is skipped outright,
  `derived_claims_refresh.go:58-63`, citing ADR-089 by name.

⚠️ **`OnAuthSuccess` is Go-ONLY and middleware-ONLY.** `grep -rin authsuccess
ts/src java/src web` returns ZERO hits; `ts/src/middleware.ts:71` has only
`onAuthFailure`, and `java/.../MiddlewareConfig.java:67-80` exposes no hook
accessor. It is also absent from Go's DIRECT-client path — the field lives on
`MiddlewareOptions` (`go/middleware.go:186`), so a partner using `AuthClient`
without the middleware has no hook on any lane. **Any cross-language hook is
therefore a NEW three-language surface, not an extension of an existing one.**

⚠️ **Their retry constraint is REAL** — `scopes_handler.go:28-33` states
side-effect freedom as a contract, and `product_roles.go:74,76` implements
`productRolesAttempts = 3` with `{50ms, 150ms}` backoff. Seeding from `Resolve`
would run their write up to 3x per mint. They are right that they are stuck.

⚠️ **The refresh ordering is two adjacent statements with nothing enforcing it**
(`middleware.go:590` then `:598`), and **no test would fail if they were
reordered** — verified mechanically: no Go test configures both `Scopes:` and
`OnAuthSuccess:`. `derived_claims_lanes_test.go` and
`middleware_derived_claims_test.go` set the resolver and not the hook;
`middleware_hooks_test.go:66,101,150` set the hook and not the resolver. The two
features are tested in disjoint universes.

**Open questions for the owner before anything is built:**
- Does such a seam already exist under another name? They asked us to say so
  rather than build a second one.
- Is "its error can fail the login" acceptable? That hands a relying party a
  veto over authentication, which is a real availability surface.
- Does this belong in all three SDKs or only the ones with a scope resolver?
- Retry semantics: fire-once-per-authentication is easy to say and hard to
  guarantee across refresh, token exchange and the credential-bootstrapped
  lanes that get no refresh token at all (ADR-089).

They stated explicitly: **no urgency** — they have a working, tested repair.


## Sweep 2026-09-18 — nine items closed against source

> Closed during the cross-repo TODO sweep. Each verified in the tree or against
> the live registry, not inferred from a changelog. **Note the direction of the
> drift:** all nine were work that had ALREADY been done and never walked back
> to this file — the failure here is a TODO that is too conservative, not one
> that claims something false.

### CI runs no job for `web/packages/*` at all. `.github/workflows/ci.yml`

**CLOSED 2026-09-18.** `ci.yml` now has a `Web (tsc + node --test, per package)` job at `:202` covering `web/packages/*`.

<details><summary>original entry</summary>

- **CI runs no job for `web/packages/*` at all.** `.github/workflows/ci.yml`
  has `go`, `ts` and `java` jobs and nothing for the browser packages, so
  `@realm-id/web-admin`'s `npm run typecheck` and `npm test` never run on a
  push — including the tsconfig.test.json pass added on 2026-08-28, which is
  therefore only as good as someone running it locally. These packages are what
  the admin console actually vendors. *(Found 2026-08-28 while pinning
  `MeMembership.realm_id`; the pin was mutation-verified locally.)*
  `.github/workflows/ci.yml`, `web/packages/*/package.json`.


</details>

### `@realm-id/web-admin` `0.9.1` is committed but NOT published or

**CLOSED 2026-09-18.** CLOSED BY SUPERSESSION - npm latest is `0.18.0` and `0.9.1` was never published. `MeMembership.realm_id` shipped (`web/packages/admin/src/types.ts:596`) and the BFF declares it (`api/internal/handlers/me_realm_test.go`).

<details><summary>original entry</summary>

- **`@realm-id/web-admin` `0.9.1` is committed but NOT published or
  vendored.** It adds `MeMembership.realm_id` (issuer spec `0.34.0`). Until it
  is published and re-vendored into `ui/web/vendor/`, the console cannot read
  the field — and it would see nothing anyway until the BFF (`Realm-ID/api`)
  declares it, since that BFF re-encodes `/me` through its own struct and drops
  what it does not declare. Order: `api/` → publish `0.9.1` → re-vendor →
  `ui/`. Verify the packed tarball's bundled dep, not the version string
  (`tar xzOf vendor/realm-id-web-admin-0.9.1.tgz package/node_modules/@realm-id/sdk/package.json`).


</details>

### `ui/DECISIONS.md` (3,147) and the root `DECISIONS.md` (3,167) are both

**CLOSED 2026-09-18.** Both splits happened: `ui/DECISIONS.md` is 1,612 lines with an index, root is 2,983, and both have companion `DECISIONS-ARCHIVE.md` files.

<details><summary>original entry</summary>

- **`ui/DECISIONS.md` (3,147) and the root `DECISIONS.md` (3,167) are both
      unsplit, and both now exceed `issuer/DECISIONS.md`'s post-split main file
      (3,485 main / 8,598 archive).** Measured 2026-08-25. The item that produced
      the sdk + issuer split named `sdk/DECISIONS.md` — the smallest of the five
      — because that is the file someone happened to be looking at; the same
      mis-file is still live for these two, which no item anywhere names. Same
      `decision-log` treatment: index under the H1 + a `DECISIONS-ARCHIVE.md`
      split, text MOVED not rewritten, every `## ` heading verified present in
      exactly one of the two files afterwards. (Filed in `sdk/TODO.md` only
      because that is where the split item lives; the work is in `ui/` and the
      umbrella repo.)

</details>

### `scopes.remove` exists in `ts` ONLY. Written and tested at

**CLOSED 2026-09-18.** SUPERSEDED, not ported - ADR-100 D10 DELETED the bulk removal outright; `ts/src/scopes.ts:13` records that retiring a scope is self-healing and needs no server write. Porting it to go/java would have built a retired endpoint.

<details><summary>original entry</summary>

- **`scopes.remove` exists in `ts` ONLY.** Written and tested at
      `sdk/ts/src/scopes.ts` (`0.40.0`, unpublished — CI down). `go` and `java`
      have no `ScopesClient` at all, so this is not "add a method" but "add the
      resource" in both — the same shape as the rename, which is also ts-only.
      Decide deliberately whether `scopes` is a ts-only surface (the console is
      its only consumer today) or a lockstep one; SPEC §13 says surface changes
      that break wire compatibility need all three, and an ADDITIVE resource does
      not, so this is a product call rather than a spec violation.

</details>

### `federationBindings` resource in `@realm-id/web-admin` — the UI still

**CLOSED 2026-09-18.** Shipped - `web/packages/admin/src/index.ts:95,164` export a `FederationBindingsClient`, and `ui/web/src/api.ts` no longer defines the CRUD shims.

<details><summary>original entry</summary>

- **`federationBindings` resource in `@realm-id/web-admin`** — the UI still
  carries `list/create/revokeFederationBinding` shims (`ui/web/src/api.ts:449`,
  and the comment at `:19` says why). The `scope` field is free-text — tighten
  if a scope catalog is ever defined.
  ⚠️ **CORRECTED 2026-08-24 — this is a PORT, not a build, and the entry said
  "Mirror `ApiKeysClient`" as if from scratch.** `sdk/ts` ALREADY has the
  resource: `ts/src/federation-bindings.ts` with `federation-bindings.test.ts`,
  wired into `realm.ts`. The gap is web-admin only. Copying a tested
  implementation is a materially different cost from mirroring a sibling.

</details>

### `go/roles_authority.go` `ConfersAuthority` — the issuer classifies a

**CLOSED 2026-09-18.** `ConfersAuthorityWithCatalog(perms, catalog)` exists at `go/roles_authority.go:125`, matching the ts/java catalog-aware form. The three languages agree.

<details><summary>original entry</summary>

- `go/roles_authority.go` `ConfersAuthority` — the issuer classifies a
      well-formed but NON-CATALOG permission (`widgets:read`) as conferring, via
      catalog membership; the SDKs classify by action because they deliberately
      embed no catalog copy. ts and java both take the SERVED catalog as an
      optional argument and then answer exactly as the issuer does; Go has no
      such form, so the three languages do not agree at that edge. Unreachable
      today (write validation rejects unknown permissions), but it is a partner-
      visible difference between SDKs. *(Filed 2026-08-30.)*
> ~~`ts/src/roles.ts` — `SYSTEM_UNASSIGNABLE` there is
> `{owner, platform_api}`, but the issuer's `realmrole.NonAssignableRoles`
> is `{owner, platform_api, platform_mgmt_api}`; go and java carry all
> three. A ts-based picker will offer the key-minting bot role to a
> human.~~ **CLOSED — the claim is FALSE as of 2026-09-13, verified in
> source here.** `ts/src/roles.ts:323-331` declares
> `NON_ASSIGNABLE_ROLES` containing all three, `platform_mgmt_api`
> included, each with a comment citing the ADR it comes from, and
> `roles-drift.test.ts` pins the set. Note the entry also had the NAME
> wrong — the constant is `NON_ASSIGNABLE_ROLES`, not
> `SYSTEM_UNASSIGNABLE`, so a grep for the name in this entry finds
> nothing and would read as "the guard is missing entirely".
> *(Filed 2026-08-30 from the java port; ts/ was owned by another agent —
> which is the likeliest reason it described a sibling's tree from memory.)*

</details>

### `ts` — the `confersAuthority` non-catalog divergence filed above is now

**CLOSED 2026-09-18.** Superseded by the go catalog overload above - all three languages now converge.

<details><summary>original entry</summary>

- `ts` — the `confersAuthority` non-catalog divergence filed above is now
      CLOSED in TypeScript: `confersAuthority(role, { catalog })` takes the list
      `roles.listPermissions()` already serves and answers exactly as the issuer
      does, unknown keys included, with the action-derived rule as the default
      when no catalog is supplied. `go` and `java` should take the same overload
      so the three languages agree. *(Filed 2026-08-30.)*

</details>

### `ui/web/src/roleAssignability.ts` — the console mirror never learned

**CLOSED 2026-09-18.** The file no longer exists; wave 4 deleted the console mirror rather than teaching it the rule.

<details><summary>original entry</summary>

- `ui/web/src/roleAssignability.ts` — the console mirror never learned
      ADR-091's `is_system` exemption from the §2.3 human-only floor, so it
      filters `platform_api` out of a service-account picker on a rule the
      issuer stopped applying to RI-managed roles. Inert today only because
      `platform_api` is also in the console's hardcoded exclusion set. Fixed by
      wave 4 deleting the file for the SDK predicate; recorded here so the
      finding is not lost if that slips. *(Filed 2026-08-30 from W1b.)*

</details>

### `ts/CHANGELOG.md` — `0.43.0` is in `ts/package.json` (bumped by a92cdac,

**CLOSED 2026-09-18.** `ts/CHANGELOG.md` carries the `## 0.43.0` heading; the gap is gone.

<details><summary>original entry</summary>

- `ts/CHANGELOG.md` — `0.43.0` is in `ts/package.json` (bumped by a92cdac,
      the ADR-101 role-wire change) with NO heading of its own; only the
      monorepo `CHANGELOG.md` recorded it. Same gap as the `java` `0.40.0` item
      above. The `## Unreleased` section added 2026-08-30 sits above it and does
      not cover it. *(Filed 2026-08-30.)*

</details>

## Go SDK only — records moved out of the deleted `go/TODO.md` (2026-09-18)

`go/TODO.md` was deleted because a file under `go/` ships inside the
published module zip, so editing it forced a Go SDK version bump. Its open
item moved to `TODO.md` § *Go SDK only*; its records are below, verbatim.

## Closed

> ~~🔴 **`Auth.MFAVerify` returns a claim-blind token**~~ **FIXED AND RELEASED;
> CLOSED 2026-09-18.** Commit `870d75c` (2026-09-03), *"fix(derived-claims):
> OTPLogin and MFAVerify handed back claim-blind tokens"*, wires
> `mintProductRoles` into `MFAVerify` (`go/auth.go:1061`, `FlowMFAVerify`).
> `git tag --contains 870d75c` puts it in `go/v0.57.0` onward — live in the
> released `go/v0.59.0`, and in `0.60.0`.
> Three things about the entry were wrong, which is why this note exists rather
> than a silent tick:
> - it named a FOURTH lane; the fix found a **FIFTH** (`OTPLogin`,
>   `auth.go:871`) that the report never mentioned;
> - every line number in it (`auth.go:955-985`, `:557`, `:618`, `:933`) had
>   moved; and
> - the "do NOT fix this as a one-off" instruction was FOLLOWED —
>   `go/derived_claims_lanes_test.go` derives the set of session-minting lanes
>   from the package AST and fails when one does not run the handler, replacing
>   the hand-maintained "three call sites" comment that let the fourth lane
>   ship. It also refuses to pass vacuously when it parses no package files.
> This item sat open for 15 days after it was fixed, in an ORPHANED file no
> sweep read. A TODO's defect description is a timestamped CLAIM, not a finding.

## Checked and NOT a defect (do not re-file)

- `enrichRefreshMint`'s two early returns (`derived_claims_refresh.go`) were
  reported alongside the `MFAVerify` gap as "the same shape". They are not.
  Both are deliberate and carry their reasoning in-place: the peek-failure
  branch degrades to the pre-`v0.54.0` behaviour rather than breaking every
  refresh, and is pinned by regression tests that assert the subject reaches the
  handler (so it cannot silently become the normal path); the both-handlers-
  empty branch is a genuine no-op, because a re-mint could only reproduce the
  token already held. Verified against source 2026-09-03.

- [x] **A client disconnect makes the revocation check fail OPEN** (a partner, 2026-10-02; mechanism
  verified in `go/tokens.go` `TokensClient.IsRevoked`). The REQUEST ctx is passed straight to
  `store.SessionStates`, so a disconnect cancels the read, the error takes the "store read failed;
  failing open" branch, and a revoked bearer is let through for whatever server-side work continues
  after the hang-up. That makes the fail-open path client-triggerable. The partner logged it 5 times in one
  e2e run and works around it in its own store (`context.WithoutCancel(ctx)` + 2s timeout). The fix
  belongs in the SDK, around the store read in `IsRevoked`: `WithoutCancel` plus a bounded timeout.
  SPEC §6.7 says "fail-open on a store error" and is silent on cancellation, so this is a spec bug:
  spec first, then a red test using a CANCELLED ctx (`sessionstoretest` uses only
  `context.Background()`, which is why it could not catch this), then a Go patch release. Check the
  held ts/java v0.63 code for the same shape before they ship.
  **CLOSED 2026-10-02, go `0.63.1`** (SPEC §6.7.2 "Cancellation is not a store error"; RCA in `CHANGELOG.md` and `DECISIONS.md`).

## Closed 2026-10-17 — TODO review sweep

> ~~**All three SDKs' `integrations.install()` send the retired `role_id`
> body — a current issuer refuses it.**~~ **CLOSED — the claim is FALSE as of
> 2026-09-13, verified in source here.** `go/integrations.go:85-88` is
> `InstallRequest{IntegrationID, Permissions []string}` with no `RoleID` field
> at all, and `go/integrations_test.go:106` actively asserts `role_id` is
> ABSENT from the body; `ts/src/integrations.ts:49` mentions `role_id` only in
> a comment explaining what replaced it; java's `InstallRequest` likewise names
> `roleId` only in migration doc-comments (`:10,23`). All three speak the
> `permissions` contract. **The fix landed and the entry was never closed** —
> and it is a bad one to leave standing, because it tells a reader the shipped
> SDKs are broken against prod when they are not.
>
> ~~ADR-101 D7 (issuer `v0.113.0`) replaced
> the role-based install with a stated `permissions: []string` grant; the
> issuer's `installReq` has no `role_id` field and an absent/empty
> `permissions` is `400 permissions_required`. `ts/src/integrations.ts:229`
> (`body: { integration_id, role_id }`), `go/integrations.go:76`
> (`InstallRequest.RoleID`), and java's equivalent all still speak the old
> contract, and the error unions still carry `role_not_service_typed` /
> `role_not_installable` / `role_unavailable`, which no current issuer emits.
> Fix in all three + SPEC, with a drift test against the issuer swagger.
> *(Found 2026-08-31 during the docs audit; the docs now describe the issuer
> contract and warn about this lag — `docs/integration-guide.md` §9.2/§9.3,
> `docs/error-reference.md`.)*~~
>
> ⚠️ **Residual worth checking when someone next touches this area** (NOT
> verified in this pass, so it stays a question, not a finding): the entry also
> claimed the error unions still carry `role_not_service_typed` /
> `role_not_installable` / `role_unavailable`, which no current issuer emits.
> The request-body half is definitively fixed; the error-union half was not
> re-checked. Also re-read `docs/integration-guide.md` §9.2/§9.3 and
> `docs/error-reference.md` — they were written to WARN about this lag, so
> those warnings are now themselves stale and will mislead a partner.

> ~~**`StarterRole` union duplicates the issuer's `realmrole.StarterRoles`**~~
> **CLOSED BY DELETION 2026-09-18**, not by reconciliation. The duplication is gone
> because the SURFACE is gone: ADR-101 (issuer `v0.113.0`) retired starter roles
> entirely, so `PlatformCreate.starter_roles`, the `StarterRole` union and
> `platforms.seedStarterRoles()` were removed in `web-admin 0.19.0`. The field
> was a hard `400 starter_roles_retired` for any non-empty value and the route
> a `404`. The proposed fix — a `GET /platforms/starter-roles` discovery
> endpoint to drive both from one source — is moot: there is no menu.

> ~~**Java has no ADR-111 credential-reset surface**~~ **CLOSED 2026-10-16** — shipped in java
> `0.51.0` (owner ruling: close before publishing): `UsersClient.sendPasswordReset` / `setCredentials`,
> `AuthClient.inspectPasswordReset` / `consumePasswordReset`, `PasswordLoginRequest.withNewPassword`,
> `MeClient.setPassword`, `IdentityProvidersResponse.passwordPolicy`, the 10 `ErrorCode`s; the
> `taxonomy-parity.py` `EXCEPTIONS` for them are deleted. Tests: `PasswordResetTest`, `RevokedSidsTest`.

> ~~`web/packages/core/src/types.ts` — `ProvidersResponse.tenantId` /
> `IdentityProvider.nickname` are populated only by our own adapter, so a
> spec-following partner BFF breaks login.~~
> **CLOSED 2026-09-18.** `web/BFF-SPEC.md`
> § `GET /providers` now names `tenantId` (response root) and `nickname`
> (each provider row) as OPTIONAL, in the example AND in a table stating
> what ABSENT means — for `tenantId`, "the server did not resolve one",
> never "no tenant", since a realm-root origin legitimately has none.
> Documentation-shaped, not a code fix: both fields were already typed in
> `@realm-id/web`; the spec a partner BFF author implements from named
> neither. *(Filed 2026-08-30 from W2.)*

> ~~**ts/java carry `user_suspended` / `escort_suspended` in source, UNRELEASED (go `0.66.0`, ADR-104 R-d; HELD with the v0.63 session).**~~ **CLOSED 2026-10-17** — released: ts `0.55.0` and java `0.51.0` CHANGELOG headings dated 2026-10-16 (`ts-v0.55.0`, `java-v0.51.0` tags exist); java predicates and the 503 relay in `RealmFilter` verified 2026-10-16.

> ~~**ADR-104 R-e `revoked_sids` parity (Java only; Go done in `0.65.0`, ts done in source)**~~ **CLOSED 2026-10-17** — Java half done 2026-10-16 (`java/.../auth/RevokedSidsTest.java`), ts half `ts/src/revoked-sids.test.ts` + `ts/src/password-reset.test.ts`; both shipped in ts `0.55.0` / java `0.51.0`.

> ~~**Finish and release ts `0.55.0` / java `0.51.0` (the v0.63 session surface) — HELD 2026-10-02.**~~ **CLOSED 2026-10-17** (release parts) — hold lifted by the owner 2026-10-16 (root `DECISIONS.md`); items (0) recovery-code/lock parity, (1) ts fix round (`wip/sdk-v063-ts-java` commit `89f7536` is contained in `main`), (4) parity, (5) release and (6) cancellation shape all DONE and shipped in ts `0.55.0` / java `0.51.0` (`CHANGELOG.md` 2026-10-16; tags `ts-v0.55.0`, `java-v0.51.0`; SPEC §13 commit `69ed871`). Residual (ts/java sdk-e2e for the session surface, critic pass) stays open as its own item in `TODO.md`.

> ~~**`@realm-id/web` peer ranges exclude `0.9.0`**~~ residual line, see the narrowed open item in `TODO.md`; `web-bff-realmid` `0.7.0` now declares `^0.9.0 || ^0.10.0`.

> ~~**Residual of the `role_id` install entry (error unions still carry `role_not_service_typed` / `role_not_installable` / `role_unavailable`; guide warnings stale)**~~ **CLOSED 2026-10-17** — the three codes are RETAINED-BUT-DEAD on purpose and say so (`ts/src/errors.ts:141`, `java/.../ErrorCode.java:193`); `docs/error-reference.md:397-408` and `docs/integration-guide.md:1618` describe `role_id` as retired and `permissions_required` as the current refusal, so no warning misleads.

## Closed 2026-10-18

- **`Retry-After` is never read** (`go/http.go`; SPEC §3 and `docs/error-reference.md` said `details` carried it) — fixed in all three SDKs: `RealmError.RetryAfter` / `retryAfterSeconds` / `getRetryAfter()`; SPEC §3 now states the field and parse rule.

## Closed in backlog review 2026-12-05

**Closed 2026-12-05: DONE** — go `0.64.2`: `AuthClient.Token` and the `TokenManager` refresh take the per-session refresh lock (`sdk/CHANGELOG.md:375`) via `SessionStore.AcquireRefreshLock` (`sdk/go/token_lock.go:101`). Go only verified; ts/java parity was NOT checked

#### ADR-056 deferred follow-ups

- [ ] **SDK distributed `WithLock` (Q2).** `go/token_manager.go:32` uses an
  in-process `sync.Mutex`; the BFF's `Store.AcquireRefreshLock`
  (`api/internal/session/store.go:286`, Redis SETNX) stays the authority. Make the
  SDK lock pluggable / BFF-backed.
*(Q4 encrypt-at-rest is done — ADR-060's AES-256-GCM seal in the BFF store. Q5
`X-User-Token` typed-path parity shipped 2026-08-02, ts `0.33.0` + java `0.32.0`
— purged 2026-08-03; the rationale, and the lesson about the wrong grep result
that stood in this file for a week, are in root `DECISIONS.md` and the root
`TODO.md` entry that owns the partner-comms half.)*

> ~~**`scripts/changelog-hygiene.sh` self-test wrote into the hooked repo**~~ **CLOSED 2026-12-16** (fixed 2026-12-01, `2036b7a`): it and the two sibling tests (`release-check`, `tag-hygiene`) scrub `git rev-parse --local-env-vars` first; `scripts/git-env-leak.test.sh` proves a sentinel repo stays untouched (3 cases, rc 0).

## Closed in the 2026-12-16 sweep

- [x] **`@realm-id/web` peer ranges exclude `0.9.0` and `0.10.0`** — `web-admin` (`^0.5.0 … ^0.8.0`), `web-react`, `web-firebase` and `web-google`
  (`^0.4.0 … ^0.8.0`) still stop at `0.8.0` (a `0.x` caret never reaches `0.9.0`); only `web-bff-realmid` `0.7.0` was widened. Core is `0.10.0`. Widen and release
  them when an app needs core `0.9.0`/`0.10.0` alongside them (npm will warn on peer conflict until then).
  **CLOSED 2026-12-16** (read in source): web/packages/{admin,react,firebase,google,bff-realmid}/package.json peers list ^0.9.0 and ^0.10.0 up to ^0.16.0 (core 0.16.0)

- [x] **`ts/tsconfig.json` excludes `**/*.test.ts`, so `npm run typecheck`
      (the CI gate whose whole comment is "catch what tsx's transpile-only
      run can't") never actually checks a test file.** Confirmed by running
      `tsc --noEmit --listFiles` in `ts/` — zero `.test.ts` files in the
      checked set — and separately: even an explicit `tsc … src/*.test.ts`
      invocation fails immediately on `Cannot find module 'node:test'`,
      because this zero-devDep package (by design, matching `sdk/go`) carries
      no `@types/node`. So a `// @ts-expect-error` in a test file (e.g.
      `identity-resolved.test.ts`) documents intent but is not gated by
      anything. `ts/src/tenants.test.ts`'s "decodes status/owner/config typed
      fields" test (finding #6, 2026-09-24) has the same limit — its typed
      local-variable assignments were verified RED/GREEN by hand with an
      isolated `tsc` invocation against `tenants.ts` alone, not by a script
      this repo runs. Fix needs a decision: add a slim
      `@types/node` (test-only devDependency, doesn't touch the shipped
      `dist/`) plus a second `tsconfig.test.json` that includes test files,
      wired into the `ts` CI job. *(Filed 2026-09-24 during the SDK usage
      audit fixes, item #6.)*
  **CLOSED 2026-12-16** (read in source): ts/package.json:29 tsc --noEmit && tsc -p tsconfig.test.json; @types/node :52; ci.yml:189 make test-ts; Makefile:134 typecheck. The 33 test files still excluded there have their own open item in TODO.md

- [x] `java/src/main/java/dev/realmid/sdk/middleware/RealmFilter.java` — the ingress full-URI fallback (matching the context path in the raw URI) is kept for one release only; remove it in 0.63.0 (breaking for context-path deployments; note under `### Breaking`).
  **CLOSED 2026-12-16** (read in source): RealmFilter.java:1057-1059 plain path.equals(configured); java/CHANGELOG.md:39-41 0.63.0 "Changed (breaking)"

- [x] ts verifier option is `cacheTtlMs` but SPEC §1 says `cacheTtl` generically — align the SPEC wording (sdk/SPEC.md §1)
  **CLOSED 2026-12-16** (read in source): SPEC.md:201 names `cacheTtl` (java) and `cacheTtlMs` (ts; go: not configurable); the JWKS paragraph near :222 names both too
