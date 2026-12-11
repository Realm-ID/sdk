# OPEN-QUESTIONS — sdk/

Needs an ADR or an owner ruling before any code. See [`TODO.md`](TODO.md) for open, actionable items.

## `onAuthSuccess` exists only in Go, and only in middleware (OQ-4, deferred 2026-09-05)

`OnAuthSuccess` is a field on Go's `MiddlewareOptions` (`go/middleware.go:186`).
It has **no ts or java equivalent at all** — `grep -rin authsuccess ts/src
java/src web` returns zero hits; `ts/src/middleware.ts:71` has only
`onAuthFailure` and `java/.../MiddlewareConfig.java:67-80` exposes no hook
accessor. It is also absent from Go's own DIRECT-client path.

Deliberately NOT addressed by the `OnIdentityResolved` work (spec OQ-4): that
hook is configured on `Config`/`RealmConfig`/`Realm.Builder` and therefore
needed no middleware surface in any language. Whether ts and java should also
gain a post-auth hook is a separate question with its own consumers.

## The middleware has no tenant-choice route (OQ-6, filed 2026-09-05)

All three middlewares route only Login/Logout/Refresh/MFAVerify
(`go/middleware.go:368-390` and its ts/java analogues). `CompleteLogin` — the
tenant-choice mint — is a direct-API call the middleware never sees.

Consequence, and the reason this is filed rather than merely noted: all three
middlewares REQUIRE `tenant_id` on the refresh route, so in a BFF deployment
**the refresh route is doing the tenant-choice job**. That is what forced
`OnIdentityResolved` to fire on the refresh lane (OQ-1) — the alternative was a
known hole in exactly the deployment class that asked for the hook. A real
tenant-choice route would let the two concerns separate.

## `ui/sdk-ts` — structural decision needed

- [ ] `ui/sdk-ts/` is described in `ui/CLAUDE.md` as a mirror of `sdk/ts/`, but is
  in practice a **minimal JWT-verifier shim** (`verifier.ts` + `admin.ts` types +
  `index.ts`) whose `verifier.ts` predates the `errors.ts` taxonomy. `ui/web` does
  **not** consume it at build time. Decide: either make it a full `sdk/ts` mirror
  (drag in errors/auth/http/realm/token-manager/api-keys — a structural rebuild,
  not a file copy) or narrow `ui/CLAUDE.md`'s "mirror / do not let them drift"
  wording to "verifier + admin types only." Also: its verifier tests are mildly
  flaky (1/8 intermittent, timing/JWKS-mock related).

## The reference BFF does not follow `BFF-SPEC.md` — ADR needed (filed 2026-08-30)

> Given its own heading on 2026-09-13. It had been sitting under the partner
> partner-ask heading, which it has nothing to do with — it landed there only
> because that section happened to be last in the file when this file was
> split out of `TODO.md`.

- [ ] **The reference BFF does not follow RealmID's own `BFF-SPEC.md` — ADR
      needed.** `api.realmid.dev` deviates in SIX places (snake_case bodies, a
      status discriminator on `/login`, tokenless `/token`, a flat `/me`, and
      two 412-gated flows: MFA and session-limit), which is why
      `web/packages/bff-realmid` exists at all. The package is a correct
      quarantine of the symptom; the deviation itself is the boundary defect.
      Consequence, and this is the part that matters: the CANONICAL code path in
      `@realm-id/web` — the one every spec-following partner BFF takes — is the
      path RealmID itself never exercises. So the better-tested path is the
      non-canonical one, and a regression in the canonical one gets found by a
      partner, not by us.
      Two ways to close it, and choosing between them IS the ADR: converge the
      reference BFF onto the canonical shape (breaking `ui/`, the CLI's expected
      shapes, and any partner already on the `bff-realmid` preset), or amend
      BFF-SPEC to bless a shape it currently documents as a deviation (which
      makes the adapters permanent and the snake_case/`data`-envelope wire the
      contract). Either way the ADR must say what the canonical path's test
      coverage becomes, because "the reference impl exercises it" stops being
      available under both options.
      **Explicitly OUT OF SCOPE** of the 2026-08-30 SDK dogfooding refactor —
      recorded, not attempted. Numbering note: `issuer/docs/adr/` runs through
      101, so this would be 102+; the ADR belongs in that (private) directory,
      while the partner-visible statement of the problem lives in
      `web/BFF-SPEC.md` § Reference implementation.
      *(Filed 2026-08-30, W5 docs — REVIEW.md item C3.)*

## Partner handler and hook error text reaches the SPA body (filed 2026-11-14, audit-fixes wave 2 critic row 6)

The text of a partner's `customClaims` / `productRoles` / `scopes` handler error or `OnIdentityResolved` hook error reaches the browser as `error.message` of the middleware's `server_error` body (e.g. "...failed after 3 attempts for tenant t1: handler down"). Pre-existing in go, ts and java. SPEC `SPEC4_2_rotate_handover` rule 2 redacts the TOKEN only and §10.2 rule 3 is about partner logs; the spec is silent on the SPA body. Owner ruling needed: send a generic message for a `server_error` built from a partner error and keep the full text in the log only? Not decided by the dispatcher. *(2026-12-11: a go attempt, `0b6c41d` on branch `do-now/sdk-goj` — fixed text `authentication could not be completed`, cause kept on `Cause`, test `TestAsRealmErrorDoesNotLeakHookWording` — was reversed because this ruling is open; see that commit for reference. ts and java are unchanged.)*

## Should a verifier serve the expired JWKS set when its refetch fails? (filed 2026-11-20, parked, not yet decided)

When a realm's cached key set passes its TTL (10 minutes by default; ts and java let the partner set it, go's is fixed), the next verify refetches it. If that fetch fails (the issuer is briefly unreachable), the verifier today returns `jwks_fetch_failed` and every token in that realm is refused (401 through the middlewares) until a fetch succeeds. It does NOT fall back to the expired set. Current behaviour: no fallback, in go, ts and java.

The trade-off, in plain words. Serving the expired set would keep signed-in users working through a short issuer blip (availability). But a key the issuer has rotated out would stay accepted until a refetch succeeds, so a leaked or retired key keeps working for as long as the blip lasts (security). Parked: not yet decided, and no code change is planned until it is.

## Type `mfa_too_many_fails` in the web core `ErrorCode` union? (filed 2026-12-11, sdk-69; not built)

Goal: `RealmError.code` in `web/packages/core` can be compared to `"mfa_too_many_fails"` without a cast. Not built, because registering a code is a breaking change for callers already reading it elsewhere (SPEC §3.1 registration rule, §3.3).

Facts checked 2026-12-11:
- `web/packages/core/src/errors.ts` `ErrorCode` has no `mfa_too_many_fails`.
- The MFA calls use `classifyKeepingServerCode`, so on those routes the wire code already arrives on `code` (as a cast) today (`mfa-recover.test.ts:118-127` asserts it from `e.body`).
- Anywhere else, a 429 with that code goes through `errorDetails`: `code` is the status class and the wire code is in `details.server_code` (SPEC §3.3).
- SPEC §3.3 (~line 517/547): registering a code that has shipped moves it off `details.server_code` for existing callers.

Owner questions:
1. Register it (the code moves onto `code` everywhere and off `details.server_code`; a caller branching on `server_code` breaks), or only add it to the type as a documented "may arrive" literal without touching classification?
2. Which routes can answer it today: MFA verify, recover, passkey MFA, OTP MFA? SPEC §3.1 needs a row per route.
3. The TODO says it arrives as `rate_limited`, but `rate_limited` is not in the union either (a 429 classifies as a status-class fallback). Which is intended?

Plan once answered: (1) SPEC §3.1 row plus §3.3 note, with the Retry-After relay; (2) red tests: extend `mfa-recover.test.ts` to assert `e.code === "mfa_too_many_fails"` for verify and recover, one test per other route named in Q2; (3) add to `ErrorCode` and the `Record<ErrorCode, true>` set in `errors.ts`, classify it in `classifyHttpStatus` if Q1 is "register"; (4) CHANGELOG + DECISIONS entry.

