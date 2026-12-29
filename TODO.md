# TODO — sdk/ (go · ts · java · web)


> **Open and actionable only.** Work that is decided-but-not-now lives in
> [`BACKLOG.md`](BACKLOG.md); anything needing an ADR or an owner ruling lives
> in [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md); closed and retired records live
> in [`TODO-ARCHIVE.md`](TODO-ARCHIVE.md). An entry belongs here only if
> someone could pick it up today and finish it.

Open work only; shipped items live in `CHANGELOG.md` + `DECISIONS.md`.
`SPEC.md` is law — if a language SDK and the SPEC disagree, fix the SDK.

> ⚠️ **`go/TODO.md` is GONE as of 2026-09-18 — this is the only TODO file in
> this repo.** It was orphaned (nothing referenced it, so its 🔴 sat outside
> every sweep), and linking it exposed a second problem: **a file under `go/`
> is inside the Go module.** `TODO.md` shipped in the published module zip at
> `go/v0.60.0` — 4,681 bytes, confirmed against `proxy.golang.org` — so every
> edit to it changed the module's content hash and `tag-hygiene.sh
> unreleased-go` correctly refused the push until `const Version` was bumped.
> A TODO sweep must not be able to force a Go SDK release. Go-only items now
> live here, under *Go SDK only*.

---

- [ ] **ts and java sdk-e2e (`tests/sdk-e2e`, live issuer) have not been run for the v0.63 session surface** (recovery-code redeem, the per-session
  refresh lock, `revoked_sids`, required session store); Go's was run (sdk-e2e/go). `tests/sdk-e2e/ts` and `tests/sdk-e2e/java` hold only the
  device-name, integration-install and org-access/password cases. Also no independent critic pass on the java v0.63 parity or the ts round (ts/java
  were released 2026-10-16 on test evidence alone: `V063*`/`V064*` java tests, `ts/src/v064-lock.test.ts`). Owner ruling 2026-10-16 asked for both before the tags.
  **Ruling 2026-10-17: run both now, after the fact; any defect ships as ts `0.55.x` / java `0.51.x`** (root `DECISIONS.md` 2026-10-17).


- [ ] Remaining partner-facing gaps (lower priority): `GET /me` caller identity;
  realm origin BIND (`POST /platforms/{id}/origins`). Tenant domain detach and origin delete shipped in
  go `0.67.0` / ts `0.55.0` / java `0.51.0` (`DetachDomain`, `Origins.Delete`, `detachDomain`, `OriginsClient.remove`).
  Operator/base-realm surfaces (platform create/rename, `/admin/*`
  suspend/rotate/notes) are intentionally out of the partner SDK.

## `@realm-id/web-admin` gaps (the UI carries shims until these land)

Consolidated from `ui/TODO.md` — the UI-side shim locations are tracked there;
this is the SDK-side work.

- [ ] **`RolesClient` is realmId-bound at construction.** A per-call `realmId`
  override would help cross-realm ops UIs. Not blocking today — the UI works
  around it with `useAdminForRealm(realmId)`, which returns a realm-scoped cached
  `Admin`.

## Web-package test infra

- [ ] **Nothing guards against nested `packages/*/node_modules/@realm-id/web` lock entries coming back.** The sibling devDependency ranges are now `^0.16.0`, but a core minor bump (0.17.0 does not satisfy `^0.16.0`) makes npm nest a registry copy again and siblings typecheck against it silently. Add a CI/preflight check on `web/package-lock.json` (or widen the ranges). Found in review of the 2026-12-11 sdk-5 fix.
- [ ] **ts: `createRealm` does not pass `jwksTimeoutMs` to its `Verifier`** (`ts/src/realm.ts` ~:398-423); only a directly constructed `Verifier` can tune the 5 s bound. Add the option and a test.
- [ ] **ts: `onAuthFailure` takes `stage` as a third positional argument, SPEC §10.5 shows it on the event** (`ts/src/middleware.ts`, `SPEC.md` §10.5). Decide the shape when the handler stages are routed through the hook.


- [ ] **`web/packages/firebase/` is untested, and `web/packages/react/` hooks are only partly tested**
  (`google/` was backfilled 2026-06-03 with 12 tests). LEFT: `firebase` has no
  test script and no test files; it statically imports `firebase/app` +
  `firebase/auth` at module top level, which `node --test` can't mock without a
  module-mock framework. `react` has tests for the device-approval and passkey
  hooks only. Needs a test-infra decision (add `vitest`/jsdom, or refactor
  firebase to inject its `signInWith*` seams) before the rest can be unit-tested.

## Integration-guide improvements from the partner exchange (2026-08-31)

Derived from a live partner incident and the two-round exchange that followed,
NOT from a review pass. Each item is something a partner actually got wrong, or
that we got wrong answering them. Ordered by what would have prevented the most.

2. **Document the scoped-token CUTOVER, not just the mint.** §4.2 says how to
   ask for a scope; nothing says how to adopt one on a running system. Needs:
   the mint must sit immediately after login and not only on the refresh path
   (because `/auth/login` can NEVER mint a scope, so a login-only population
   never converges); mint with the gate OFF, wait one refresh cycle — NOT
   `access_ttl_seconds` — then observe mode, then enforce; and if an overlap
   shim is needed, it must distinguish ABSENT scope (legacy) from
   PRESENT-but-insufficient, invert `scopeAllows`'s fail-closed default only
   inside the partner's own wrapper, and carry a date plus a removal ticket in
   the same commit.

3. **Warn that a partner's own test doubles can hide contract drift.** The guide already
   says an echoing stub passes a role the real issuer refuses with
   `400 unknown_role`, and recommends a smaller suite against a real issuer.
   LEFT: the guide's §9 ("Testing your integration") does not yet say that a
   typecheck is stronger evidence than a mocked-SDK suite, and does not list
   what a stub must validate to be worth anything.

4. **Document that service-account provisioning VALIDATES the role name.**
   The guide's service-accounts section says "any role except
   `owner`/`platform_api`" but not that an unknown role is `400 unknown_role`.
   LEFT: one sentence there. It is the difference between "re-provision onto
   the right role" being a recovery path and being a dead end.

5. **Pinning guidance, both ecosystems.** A caret does not cross a 0.x minor —
   `^0.4.3` never installs `0.5.0` and `npm update` is silent about it. And go
   `0.51.0` reports `const Version = "0.50.0"`; pin `0.51.1` if you read
   `realmid.Version`.

6. **A "what changes when RealmID changes" section.** The guide explains the
   surface but never tells a partner which of our changes can reach their
   runtime. Role vocabulary, claim shape and error codes all can; our
   `permissions` arrays cannot. That framing is what a partner needs to know
   which of our release notes to actually read.

Related: the incident write-up is in the umbrella repo
(the private partner handoff note), and the method
for handling this class of question is the `partner-integration-support` skill
in the same repo.

## Go middleware

- [ ] **A partner-hook refusal still leaks hook wording into the SPA's error `message`.**
      `go/middleware.go` `respondAuthFail` puts `err.Error()` of the wrapped chain into
      `message` (e.g. "OnIdentityResolved refused the min…"), although code, status and
      Details are correctly `401 server_error` (go/identity_resolved.go:192-194 says a hook
      refusal must not look like the partner's own error). Pre-existing before go v0.66.0;
      found by the v0.66.0 builder 2026-10-12. Fix: a fixed message for non-`*RealmError`
      refusals, plus a test asserting no hook text reaches the body. **Pending the owner ruling
      in `OPEN-QUESTIONS.md` § Partner handler and hook error text reaches the SPA body.** A
      conservative attempt was tried and reversed (0b6c41d, reversed in the following commit).

## Docs

- [ ] **The quickstart stops before a person can sign in** (`docs/quickstart.md`, read 2026-12-17, not tried). Two steps are missing: (1) create an organization first, because a new platform has no members and a person in no organization is refused (`user_not_invited`); (2) how to get the Google or Firebase ID token that `/login` needs. Fix with the short per-stack pages, or sooner if a timed run gets stuck there.
- [ ] **The other docs' code blocks do not compile** (`scripts/check_quickstart.py --doc docs/<file>.md`, run once 2026-12-16; only `docs/quickstart.md` is gated). Go blocks: middleware.md 0 of 1, integration-guide.md 0 of 15, partner-integration-guide.md 0 of 10 compile. ts blocks: middleware.md 0 of 2, integration-guide.md 0 of 22, partner-integration-guide.md 7 of 8. Java: 1 block in each, none with a Gradle block. Most are fragments, so the fix is a `<!-- quickstart: fragment -->` marker (plus a `prelude:` where a name is assumed) and, for the real failures, the sample. Then pass each file to the check in `make quickstart-*`.
- [ ] **Released features still marked "NOT BUILT" / "UNRELEASED"** in `SPEC.md` (30 lines) and `docs/` (22 lines), counted 2026-12-15. Checked example: `docs/partner-integration-guide.md` §6.10 and `SPEC.md` §15 say device login is not built, but `go/v0.73.0` is tagged and `DeviceHandlers` is in `go/v0.83.0`. Check each line against the tags and drop the ones that shipped. A heading change moves its anchor: search for links to it first.
- [ ] **Stale: user API key exchanged at `/auth/login`** (found by another project's review, 2026-12-12). Since R62 every bot grant at `POST /auth/login` answers `400 login_grant_removed` and the exchange is `POST /auth/token` (issuer swagger "Bot grants are REMOVED here"; `docs/error-reference.md` `login_grant_removed` row). Still saying `/auth/login`: `docs/claims.yaml` `user-api-key-grant` statement, `docs/migrating-to-realmid.md` (CI user-token FAQ, "No bearer" line and its Spec pointer), `docs/partner-integration-guide.md` §4.1 callout, `SPEC.md` (user_api_key section, "`POST /auth/login {grant_type: \"user_api_key\"}`"). The claim is "pinned" by issuer `internal/httpapi/doc_claims_test.go` `TestDocClaim_UserAPIKeyGrantAndNoTestUser`, which therefore cannot be checking the endpoint: fix the test to assert the refusal at login + success at `/auth/token` (issuer side) with the doc fix.

> **Regrouped 2026-09-18.** This heading held **19 open items and only 3
> were about documentation** — the rest were parity gaps, web-package
> defects and drift-gate holes filed under `## Docs` because it was the
> last heading in the file. A catch-all section at the bottom is where
> items go to stop being read: nothing scanning for "SDK parity work"
> would ever have looked here. They now sit under the heading that
> describes them.

- [ ] `docs/partner-integration-guide.md` + `docs/integration-guide.md` — TWO
      partner integration guides now sit side by side (~1600 and ~1700 lines) and
      overlap substantially. The first arrived 2026-08-28 from the private
      `Realm-ID/issuer` repo, where partners could not read it. They are not
      reconciled; `docs/INDEX.md` currently tells the reader which is which and
      that `SPEC.md` wins on conflict, which is a signpost, not a fix. Decide:
      merge, or split cleanly by audience (SDK-shaped vs platform-shaped).
- [ ] `docs/partner-integration-guide.md` — the published copy is REDACTED
      (customer names removed) and the private issuer original is not. There is
      no check that a future edit does not reintroduce a customer name into the
      public copy. A CI grep over the public repo for the partner-name list would
      be cheap, but the list itself is then hand-maintained — see the failure
      class in the global notes before writing one.

## Cross-language parity gaps

- [ ] **ts: the direct-call lock bound does not cancel the issuer call (critic, 2026-10-16).** `HttpClient` takes no `AbortSignal`, so at the 10s bound the per-session lock is released while the issuer call may still be in flight; Go cancels it. A rotation that lands late is still stored, but a waiter can mint on the old token in that window. Thread an `AbortSignal` through `ts/src/http.ts` and the lock path.
- [ ] **go/ts/java: the `token\0` outcome fingerprint can collide with a crafted middleware refresh (critic, 2026-10-16).** A middleware refresh with `tenant_id:"token"` and matching `custom_claims` produces the same fingerprint string; self-session only, ends in a 500 (`ts/src/middleware.ts` `o.mint!`). Prefix the two namespaces so they cannot meet.
- [ ] **java `AuthClient.tokenLocked` stores refresh outcomes without `Retry-After`,** so the SDK token API (not the middleware route) drops it — `java/src/main/java/dev/realmid/sdk/auth/AuthClient.java`.
- [ ] **ts/java: no test pins that the SDK's own JWKS fetch failure does not relay `Retry-After`** (go has one) — `ts/test`, `java/src/test`.


- [ ] **`web-admin`'s browser transport keeps a SEPARATE, much smaller error
      taxonomy** — `web/packages/admin/src/transport.ts` holds **33** codes
      against `ts/src/errors.ts`'s **60** (measured 2026-08-24). So the admin
      console normalizes `platform_not_found` and 26 others to their HTTP-status
      fallback, no matter what the typed SDKs do. It is mitigated, not harmless:
      the transport stashes the raw code in `details.server_code`, so the
      information survives where a caller thinks to look for it.
      **Deliberately NOT folded into the 2026-08-24 taxonomy release** — it is a
      separate, older drift with its own release path (a `web-admin` repack plus
      a re-vendor into `ui/`), and fixing it inside a release about something
      else would have hidden it. `scripts/taxonomy-parity.py` does NOT cover
      this file yet; extending it there is the cheap half, and it should be
      done first so the gap is measured rather than re-discovered.

      ✅ **STILL LIVE — re-verified 2026-09-13.** `/usr/bin/grep -c
      platform_not_found` returns **0** in
      `web/packages/admin/src/transport.ts` against **3** in
      `ts/src/errors.ts`. Published as `@realm-id/web-admin` `0.17.0`, so the
      drift is in the package the console actually loads. Severity stays
      low-moderate on the strength of the `details.server_code` mitigation —
      but note that mitigation only helps a caller who already knows to look,
      which is precisely the caller who did not need the typed code.
- [ ] **`not_service` is declared by ts + Java and emitted by NOTHING.** A repo
      sweep of the issuer finds no handler returning it; the only near-match is
      the distinct `role_not_service_typed` (`integration_installations.go:138`).
      It is carried as a reviewed exception in `scripts/taxonomy-parity.py`.
      Removing it is safe in principle — nothing can be matching a code that
      never arrives — but it is a SPEC change across two languages and belongs
      in its own release, not smuggled into one about something else.
      *(Filed 2026-08-24 while registering `platform_not_found`.)*
- [ ] role predicates — go/java expose ONE `isRoleAssignableTo` that folds in
      the system-name and disabled guards; ts splits them into
      `isRoleAssignableTo` (pure server mirror) + `isRoleSeatable` (the picker
      predicate). Three languages, two shapes, and reaching for the wrong one in
      ts offers `owner`. Pick one shape before the SDKs are released together.
      *(Filed 2026-08-30.)*
- [ ] `ts/src/memberships.ts` — `MembershipActionCode`'s nine codes are all
      really emitted (verified 2026-08-30 against `internal/httpapi/`), but they
      are the ONE set `ts/src/roles-drift.test.ts` still cannot compare: the
      issuer declares them inline at ~20 call sites rather than in a single Go
      map, so there is nothing to parse. Either give the issuer a declared
      vocabulary for them or accept the gap knowingly — but it IS a gap, and the
      `platform_mgmt_api` miss is the evidence that an uncovered mirror rots.
      *(Filed 2026-08-30 from W1b.)*
- [ ] `ts/src/roles.ts` — the drift gate compares the SETS the predicates read,
      not the predicate LOGIC: the ADR-091 `is_system` exemption and the ADR-101
      ABSENCE of a per-role MFA floor are asserted by unit tests, so they would
      not go red if the ISSUER changed its mind. `sdk/java`'s gate does parse
      those from the Go source; ts should match. *(Filed 2026-08-30 from W1b.)*

## Web packages (`@realm-id/web*`)

- [ ] `web/packages/core/src/firebase-driver.ts` — the driver never signs out of Firebase; with one app per project a page can hold several signed-in Firebase users.
- [ ] **The default OIDC `redirect_uri` drops the page's query string** (`web/packages/core/src/realm.ts:822`, "Current page URL without query/hash"; found by ui W1c, built `realm.js:747-750` in 0.12.0). A sign-in started from `/device?code=ABCD-EFGH` returns to `/device` and loses the code, so the device page (SPEC §15, `docs/device-approval-component.md`) must carry the code across sign-in itself (ui `docs/device-approval-screens.md`). Decide: keep the query in the default, or document the limitation. Not fixed in the device docs wave (W1b, 2026-11-03).

- [ ] `web/packages/core/src/envelope.ts` + `memberships.ts` — `@realm-id/web`
      takes ZERO runtime dependencies, so it cannot import `@realm-id/sdk`,
      which OWNS `unwrapData` / `parseErrorEnvelope` / `MEMBERSHIP_ACTION_CODES`.
      They are held identical by parity TESTS (a devDependency + a shared
      fixture table) rather than by a single source. That is a real gate, not a
      silent copy — but it is still two implementations. Decide deliberately
      whether core should take `@realm-id/sdk` as a runtime dep (it is itself
      dep-free and browser-safe); the cost is the `ui/web` tarball-vendoring
      chain, which pins by filename. *(Filed 2026-08-30 from W2.)*
- [ ] `web/packages/core/src/envelope.ts` — **RE-SCOPED 2026-09-18 after checking
      source; the original framing was wrong.** It read as "two unwrappers that
      should be reconciled". They must NOT be: `envelope.ts:26-28` states in
      terms that *"Both rules are deliberate; do not collapse them"*,
      `transport.ts` matches BFF-SPEC's sole-key rule
      (`web/BFF-SPEC.md:33`), and `envelope.test.ts:90` deliberately PINS the
      divergence. Collapsing them would break the spec and a test written to
      stop exactly that.
      The real residual is smaller and is documentation: **`unwrapData` drops
      envelope SIBLINGS on a paginated body** (`next_cursor`, `has_more`,
      `total` alongside `data`), and that is not said at its call sites — only
      in the function's own doc comment. Name it where it is called, or return
      the siblings. *(Filed 2026-08-30 from W2; re-scoped 2026-09-18.)*
- [ ] `web/packages/admin/` — two `ui/web/src/api.ts` shims still have no SDK
      resource (the audit-events one is done, `admin/src/audit-events.ts`):
      `listTenantUsers` + `TenantUserSummary` (`GET /tenants/{id}/users`, the
      first page only), and `selfEnrollMfa` / `verifyMfa`
      (`/auth/mfa/{enroll,verify}`, which `withStepUpRetry` drives internally
      but does not expose). Wave 4 cannot empty `api.ts` without them.
      *(Filed 2026-08-30 from W2.)*
- [ ] `web/packages/admin/src/types.ts` — still hand-declares wire shapes the
      issuer serves (`PlatformNote`, `ApiKeyListItem`, …) with no drift test of
      any kind, which is the same class of defect W2 just removed for
      `ActiveSession`. Audit the file against `issuer/docs/swagger.yaml`.
      *(Filed 2026-08-30 from W2.)*
- [ ] `web/packages/core/src/stepup.ts` — `parseStepUp` hand-reads the 412
      instead of using `parseErrorEnvelope`, which is why it needed its own
      fix for the nested gate payload on 2026-08-30 after the parser already
      had one. `@realm-id/web` cannot import `@realm-id/sdk` (zero runtime
      deps) but it OWNS `parseErrorEnvelope` in the same package — route
      `parseStepUp` through it so there is one reader of that envelope, not two.
      *(Filed 2026-08-30 while settling the error contract.)*

- [ ] `web/packages/core/src/transport.ts` — the gate-matched path passes `{...payload, raw}` as `body` while the generic path keeps `parsed` on `body`: decide whether `raw` belongs there (out of scope of the 2026-12-04 details fix, SPEC §3.4).
- [ ] `web/packages/core` — four `RealmError` throw sites do not go through `errorDetails` (SPEC §3.4 says EVERY non-2xx): `stepup.ts` (passes `parsed`, no details), `bff-call.ts` and `password-reset.ts` (put `{code, message, details, raw}` inside `body`, `.details` unset), `realm.ts` `unconfiguredMfaGate` (rebuilds the error and drops details); `realm.ts` raw-fetch path passes `env.details` but no `server_code`. Route each through `errorDetails` or amend §3.4, with a test per site.

- [ ] `<WhoCanOpen/>`: a person whose only second factor is a passkey cannot give the fresh code unless the realm has a `stepUpPrompt`; `@realm-id/web` exports no way to fetch the passkey options for a given challenge (`web/packages/react/src/whoCanOpenParts.tsx`).

- [ ] No check compares the closed value sets of the SDKs (for example the bulk status outcomes) with the issuer's OpenAPI document; `refused_platform_bot` was missing for that reason (`scripts/taxonomy-parity.py` compares only the three SDKs with each other).

- [ ] Flaky: "another tab's switch never makes a marked organization current here" failed once in the whole web suite at its positive control (the other tab's message had not arrived after 30 ms) and passed 5 of 5 alone and on the next full run; wait for the state, not for a time (`web/packages/core/src/directory-round2.test.ts`).

## Drift gates and test infra

- [ ] `ts/src/middleware.ts:923`, `java/src/main/java/dev/realmid/sdk/middleware/RealmFilter.java:543-546` — ts and java put a
      partner hook's / handler's error text into the `server_error` `message` (ts `(err as Error).message`, java
      `e.getMessage()`), the same as go. Pending the `OPEN-QUESTIONS.md` § Partner handler and hook error text
      reaches the SPA body ruling; do not change the wording in any language before the owner rules.

- [ ] `ts/src/v063-middleware.test.ts` — "SPEC10_1_4a body mode: loser's 503 carries
      refresh_token" FLAKES under full-suite load: got `200` where it expected `503` once in the
      pre-push `make check` (2026-10-03, failed the go 0.64.2 main push), then passed 6/6 in
      isolation and on the re-push. Its loser/winner ordering is timing-dependent; gate it on an
      explicit barrier, not a sleep, when the held ts v0.63 work resumes.
- [ ] `java/src/test/java/dev/realmid/sdk/roles/RolePredicatesDriftTest.java` —
      the drift gate compares `RolePredicates` against the issuer's own Go
      source, but `Realm-ID/issuer` is a separate private repo that this repo's
      CI never checks out, so the test ABORTS there and only returns a verdict
      on a machine with the workspace checkout. Wire the checkout into
      `ci.yml`'s java job (org-reader GitHub App or a read-only deploy key) and
      make the missing-checkout case a hard failure — a gate that cannot run is
      one release away from being a gate that stopped mattering.
      *(Filed 2026-08-30 with the A1-java predicate port.)*
- [ ] `ts/src/roles-drift.test.ts` — same limit as the Java gate above, and the
      same fix: the half that re-reads the LIVE issuer source cannot run in this
      repo's single-repo CI checkout, so it emits a diagnostic and
      `REALMID_DRIFT_STRICT=1` is what turns "issuer not reachable" into a
      failure. The pinned-snapshot half DOES run everywhere. Wire the issuer
      checkout into `ci.yml` (org-reader GitHub App or read-only deploy key) and
      set `REALMID_DRIFT_STRICT=1` there.
      *(Filed 2026-08-30 with the A1-ts predicate port.)*
- [ ] `go/roles_drift_test.go` — the cross-repo drift check
      (`TestRolePredicatesMatchTheIssuer` and its two siblings) can only run
      where an `issuer/` checkout is a sibling of `sdk/`. In `Realm-ID/sdk`'s
      own CI it finds none, logs `DRIFT CHECK DID NOT RUN` and returns — so the
      only CI that runs the Go suite is the one place the check is inert.
      Either give `.github/workflows/ci.yml` a read-only checkout of
      `Realm-ID/issuer` (see the `cross-repo-deploy-key` pattern) or move the
      comparison to the umbrella repo's cross-repo CI, which already has both
      trees. Until then the guard is a local-session guard. *(Filed 2026-08-30
      from W1a.)*
- [ ] **The `@realm-id/web` ↔ `@realm-id/sdk` parity gate's FIXTURE TABLE is hand-maintained.**
      `web/packages/core/src/envelope.test.ts` runs both implementations over a
      shared table, and `.github/workflows/ci.yml` now has a `web` job
      (`make test-web`) that runs it. LEFT: the table stayed GREEN through two
      real divergences on 2026-08-30 (the nested-sibling sweep and the
      legacy-message fallback) because it carried neither shape; five fixtures
      were added, which fixes those two cases and not the mechanism. Derive or
      widen the table. *(Filed 2026-08-30 while settling the error contract.)*

## Known contract debt

- [ ] `go/middleware.go` — `MiddlewareE` refuses an invalid
      `MiddlewareOptions.MFAProtectedPaths` rule, but `Middleware()` still only
      LOGS at error level and builds (it has no error return, and changing
      that is a breaking signature change for every existing partner). A rule
      that cannot fire reads as protection and is none. LEFT: decide at the
      next major whether `Middleware()` refuses too. *(Filed 2026-08-30 from W1a.)*


- [ ] `java/src/main/java/dev/realmid/sdk/auth/JwtPeek.java` — THREE private
      unverified-JWT peeks now exist in the Java SDK and none can see the
      others: `tokens/TokensClient.peek` reads `jti`+`exp`,
      `platformtoken/PlatformTokenManager.peekJwtIssuer` reads `iss`, and
      `auth/JwtPeek.subject` reads `sub`. Each was added because the previous
      one was unreachable from the new call site. Consolidate them into one
      package-visible helper (Go has exactly two, `peekJWTUserFields` and
      `peekJWTRevokeFields`, both in one file). Deliberately NOT done inside the
      derived-claims fix — a live-defect fix is the wrong place to move three
      security-adjacent decoders. Any consolidation must keep the "never
      authorize on this" warning attached and must not weaken the malformed-input
      behaviour, which differs per call site today (null vs "" vs null).
      *(Filed 2026-09-01, java `0.44.0`.)*

- [ ] `web/packages/firebase/package.json`
      — this browser package defines NO `test` script at all (every other
      web package does; `web/packages/react/package.json:35` has one, so
      `web-react` is covered). The `web` CI job (`.github/workflows/ci.yml`)
      runs `npm test --workspaces --if-present` across
      `web/packages/*`, which silently no-ops on `firebase` rather than
      failing — it is published to npm (`@realm-id/web-firebase`)
      completely ungated by any test. Do not paper
      over this with a placeholder test; write real coverage for its actual
      surface (the Firebase ID-token adapter) or explicitly decide "thin
      enough to skip" and record why. (Corrected 2026-12-15: the item named
      `web-react` as well, which has had a test script since.)
      *(Filed 2026-09-06, W1-A — sdk/ci.yml gains a `web` job.)*

- [ ] `sdk/scripts/contract-parity.py` — CONTRACTS covers 5 flat-object
      operations (`integrations.install`/`register`, `auth.listSessions`,
      `roleTemplates.create`, `userApiKeys.create`). Widen it one entry at a
      time; it deliberately does NOT attempt `/auth/login`'s grant-type
      `oneOf` or `RealmConfigPatch`'s nested JSONB knob groups — see the
      script's own header for why forcing those through the hand-rolled
      indentation reader would risk inventing drift rather than finding it.
      *(Filed 2026-09-06, W1-B.)*

- [ ] `java/src/main/java/dev/realmid/sdk/integrations/IntegrationsClient.java` — `mintToken` still POSTs `grant_type=integration_installation` with an `rk_live_` key to `/auth/login`, which R34 removed; the replacement is the pass mint (`POST /integrations/installations/{id}/pass`, platform token, no actor) then the pass in `X-User-Token` to `POST /auth/token`, a two-call two-realm change; Go has the same gap (the `go/integrations.go` line under Go SDK only), so this is the java half (split-signing S7b) Plan draft with 4 owner questions: `plans/2026-12-11-sdk-54-61-integration-install-pass.md`.
- [ ] `java/src/test/java/dev/realmid/sdk/FakeServer.java` — R44 login-echo shim answers an unstubbed user mint at /auth/token with the last login 200; replace with explicit /auth/token stubs in the ~20 legacy login tests (test-quality, accepted 2026-10-28)

## Tracked privately

Some items for this repo are tracked in a private tracker.

- [ ] `ts/src/` — the public `globMatch` export is deprecated (S6 canonicalMatch replaces it); remove it in the next minor and drop it from the docs.

## Documentation faults still open (2026-12-29)

- [ ] `docs/integration-guide.md` agent sample (`NewTokenManager` with no API key): `Auth.Token` always fetches a platform token first, so the sample cannot work as written. Needs a design.
- [ ] `docs/integration-guide.md` §1.2 says the backend returns the refresh response verbatim to agents; this conflicts with the cookie routes in §3.5.
- [ ] `web/packages/admin/README.md` quickstart uses `realmidBffPreset()` against a partner's own backend.
- [ ] `web/`: `@realm-id/web` defaults do not match the Go/TS middleware (snake_case answers; no `/providers`, `/me`, `/switch-tenant`).
- [ ] `docs/partner-integration-guide.md` credential sign-in section does not mention the company code.

## Go SDK only

- [ ] `go/invitations.go`: `InspectInvitation(ctx, token)` has no place for the end user's address, so its calls are counted against the caller's server; adding one changes the signature or needs a second method. (2026-12-29)

- [ ] `go/examples/admin/admin` — a compiled program committed by mistake. Remove it, and ignore it in git, as part of the NEXT Go release (owner, 2026-12-16).
      Not before: any change under `go/` changes the module and needs a new version.
- [ ] `go/ctexp_dudect_test.go` — `measure()` still times one fixed base for a whole run, the shape fixed for ts (2026-12-14) and java (2026-12-16) in
      `DECISIONS.md`. Carry the same harness over (fresh base per call in both classes, plus the A-vs-B subject) with the NEXT Go release, for the same reason as above.

Items that exist only in `go/`. They live here, not in `go/TODO.md`: a file
under `go/` ships inside the published module zip, so editing it changes the
module hash and demands a version bump (see the note at the top of this file).

- [ ] `go/mfa_self_test.go` — add `TestAuth_SelfEnrollMFA_UserTokenHeader` with the next go release (written and GREEN 2026-11-28; parked because a test-only change to `go/` would force a release). It pins that `SelfEnrollMFA` sends `X-User-Token` from `WithUserToken(ctx)` (`go/http.go:104`). Patch: root `plans/patches/sdk-go-selfenroll-usertoken-test.patch` (root plan 2026-11-28-console-bugfixes B3).

- [ ] `go/trust.go` — SPEC §14.6/§14.7/§14.5/§14.9 items Go lacks (S5c did not build them, SPEC names are proposals): `(*Realm).SplitReady(ctx)` startup handshake + readiness after every reload; metrics hooks `realmid_cosign_total` / `realmid_share_load_total`; `rotation_due` on the env source; `PublicKeyList` + `NewPublicKeySource` (verify-only services); `ShareWatcher` hook for pub/sub add-ons; `KEKRing` (`REALM_ID_SHARE_KEK` parsing, multi-KEK write-back); unpinned-kid log should name the key FINGERPRINT, not the kid (trust.go still logs the kid); a unit that gives ts/java the same pilot before S6/S7 green
- [ ] `go/integrations.go` — `IntegrationsClient.MintToken` still POSTs `grant_type=integration_installation` to `/auth/login`, which R34 removed; the replacement is `POST /integrations/installations/{id}/pass` (platform token, no actor) then the pass in `X-User-Token` to `POST /auth/token`; no Go method exists for the pass mint (split-signing S5b) Plan draft with 4 owner questions: `plans/2026-12-11-sdk-54-61-integration-install-pass.md`.
- [ ] `go/` — split-signing G16 startup handshake, `realmid_cosign_total` / `realmid_share_load_total` metrics (SPEC 14.6/14.7) and the integration-handler registration canary are not built; no red test covers them (split-signing S5b)


- [ ] **`RevocationCache` is revoke-by-jti only, so every partner builds the
  same `user → jti` index to work around it.** (a partner, 2026-09-03. FEATURE —
  needs an owner decision before any code; do not implement on this note.)
  The interface is `Revoke(ctx, jti, expiresAt)` / `IsRevoked(ctx, jti)`
  (`go/platform_token.go:315`), and the only caller is `Logout`, which works
  because the user presents their OWN access token. The actor in the common
  case is a DIFFERENT user: an owner demoting a colleague holds neither that
  colleague's token nor their jti.
  **Why it matters**: a role change lands only on the target's next refresh, so
  authority is stale for up to one `access_ttl_seconds` (default **900s**). The
  sharp case a partner names is not data exposure — where `POST /users/{id}/role`
  is callable by `admin`, a just-demoted admin can re-promote themselves inside
  that window. Bounded window, unbounded consequence.
  Same wall as `Auth.ListSessions`/`RevokeSession` since issuer `v0.66.0`: both
  need the target's own verified access JWT, and an admin acting on someone
  else never has one. **That restriction is correct and is not up for debate** —
  a platform key must not be able to act as any user. The question is whether
  "revoke this user's authority now" gets a supported path that does not
  require impersonation.
  Options a partner offered, in their order of preference: (1) `RevokeAllForUser(ctx,
  userID)` on the cache interface; (2) a way for a platform key to enumerate a
  target's live jtis without impersonating them; (3) if neither fits the model, a
  DOCUMENTED note that the index is the partner's job, so nobody assumes `Logout`
  is the whole story.
  ⚠️ Option 3 is not a cop-out and may be the right answer: the SDK cannot own a
  `user → jti` index without either persisting per-user token state it currently
  has no reason to hold, or asking the issuer for an enumeration endpoint that
  re-opens the impersonation question. But leaving it UNDOCUMENTED is the one
  choice with no defence — a missed index write is a token that silently
  survives revocation, and it looks fine until the day it does not.

- [ ] `ts/src/rotation.ts` (`splitExponent`, :38-46) — d_ri is drawn from `[0, lambda)` with no zero redraw; SPEC §14.14 wants uniform `[1, lambda)` and a redraw on a zero half. Held back (a constant-time measurement is queued against that file); also expose the pure split so check 1 can run in ts.
- [ ] `docs/partner-integration-guide.md` — say what a client that is no browser does after a failed refresh: read `refresh_token` (body mode) or `Set-Cookie` from EVERY answer, errors included, and retry with that token; after the 5 s window a lost answer means a new sign-in. Asked by a partner, 2026-12-24.
- [ ] `go/middleware.go` (`handleMFAVerify`), `java/src/main/java/dev/realmid/sdk/middleware/RealmFilter.java` (the MFA verify lane) — the MFA verify route takes only `challenge_token` / `challengeToken`, while the login answer names the field `mfa_challenge_token`, the recovery route accepts that name and ts accepts all three on verify. SPEC §10.1 step 5 documents only `challenge_token`. Fix: SPEC (accept `mfa_challenge_token` too), go and java, one test per language that feeds the login answer's own field name back. Reported by a partner, 2026-12-24.
- [ ] `java/src/main/java/dev/realmid/sdk/auth/MfaVerifyOtpRequest.java` — `mfaVerifyOtp` has no `onBehalfOfIp` (Go `MFAVerifyOTPRequest` and ts have it, ts since 2026-12-11); a direct OTP-MFA verify from a partner server shares its per-IP bucket on the issuer.
- [ ] `SPEC.md` §10.2 is silent on a negative or non-finite `maxAgeSeconds` (`mfaDefaultMaxAgeSeconds` and a rule's `maxAgeSeconds`). ts refuses NaN and ±Infinity at construction (`ts/src/middleware.ts`) but nothing refuses a negative value, and the test `SPEC10_2 a non-finite or negative maxAge is refused at construction` (`ts/src/middleware-spec-rules.test.ts`) names negatives it does not check. A rule is needed in the spec for all three languages (refuse at construction, or define a negative as 0), then the code and a test per language.
- [ ] `ts/src/middleware.ts` — `onAuthFailure` now gets the `stage` for the `origin` and `verify` failures only; the login/refresh/mfa-verify/logout handlers (`handleLogin` etc.) never call the hook, though `SPEC.md` §10.5 lists the `before_login`, `login`, `refresh`, `mfa_verify`, `on_success` stages. Route their failures through `respondAuthFailure` with the stage and add a test per stage.
- [ ] `web/packages/core/src/realm.ts` — `mfa.recover` / `mfa.verify` with no pending challenge throw `RealmError("mfa_failed", "no challenge pending")` (SPEC 4.3b) with status 0, which the SPEC does not state. Decide the status and state it in SPEC 4.3a/4.3b.
- [ ] `ts/tsconfig.test.json` — 33 ts test files are excluded from the test typecheck because of existing type errors; fix them, then drop the exclude list.
- [ ] `CHANGELOG.md` — confirm it records the burned `go/v0.57.0` tag and the `go 0.58.1` never-tagged entry (from memory review 2026-12-09)
- [ ] `scripts/test_claude_md_hygiene.py` — runs nowhere (not in `make script-tests`, not in CI): 9 of its 81 tests failed in a nested clone, cause not checked. Find the cause, fix the 9, then add it to `script-tests`.
- [ ] `ts/src/errors.ts:642` — a comment still says `make check`, which is retired (the hook runs `make prepush`). It ships to npm, so reword it with the next ts release.

## web: a new session bearer and the other tabs (tokenless, 2026-12-24)

- [ ] `web/packages/core/src/realm.ts` (`adopt`, `adoptVerified`, `login` in `onTabMessage`): the reference BFF's MFA verify mints a NEW `rsid_` and deletes the old one. A step-up (`adopt`) tells other tabs nothing and `mfa.verify` posts only `login`, after which a sibling calls `/me` with the dead bearer, gets 401 and clears the shared storage adapter. Read in code, not run. What a user sees: with the console open in two tabs, Asha confirms a second-factor code for a sensitive action in one tab; her next click in the other tab sends her to the sign-in screen, and the tab where she typed the code can be signed out with it or ask her to sign in again on reload. Decide how a new bearer reaches sibling tabs (never through the `storage` event); separate task.
- [ ] `web/packages/core/src/realm.ts` (`fetch` with `tenantId`), tokenless: a tenant this tab never held gets `/token` with no bearer, and the 401 signs the person out. Read in code, not run.

## web-admin: lists that stop at the first page (2026-12-23)

- [ ] `platforms.listTenants` sends no `limit` or `cursor` and returns only `items`, so a console shows at most 50 organizations and cannot know that there are more. Return the page with `next_cursor` in a new method (the old one keeps its shape), then check every other list method in web-admin for the same fault. The console then loads the rest (`OrgsList.tsx` in ui).
- [ ] `federationBindings.create` sends no `target`, so a keyless link for the management API cannot be made from a console (2026-12-24). Add `target` (`platform` default, `platform_mgmt`), then the console's Management API page gets "Add link".
- [ ] `ssoDomains.listForPlatform` returns only the first page of domain requests (50). Return the cursor.
- [ ] The realm patch type has no `user_api_keys`, so a console can show whether personal API keys are on but cannot switch them.
