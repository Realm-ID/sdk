# Changelog — `@realm-id/web` (browser core)

All notable changes to the browser core SDK. Published to npm from
`.github/workflows/publish-npm.yml`; the monorepo-level `../../../CHANGELOG.md`
records cross-cutting items affecting every SDK at once.

> **This file starts at `0.4.5` (created 2026-08-24).** The package had shipped
> nine versions with no changelog of any kind — not a gap in this file, the
> absence of the file — so its history lives only in
> `git log -- web/packages/core`. Nothing is backfilled here rather than
> reconstructed from commit subjects and presented as a record; the versions
> before `0.4.5` are read from git.
>
> A release can no longer skip this file: `scripts/changelog-hygiene.sh npm`
> refuses to publish a version with no `## <version>` heading below.

## Unreleased (0.17.0) — a sign-in choice per domain (SPEC §18)

Needs an issuer with these routes; none is released yet.

**Added.** `TenantRef.directorySignInRequired` / `directory` and `LoginResponse.notOpened`, read from the snake_case names a BFF sends. `directory.provider` is absent for any company account of the domain.

**Changed.** A 403 `directory_sign_in_required` keeps its own code instead of `forbidden`; the session is kept.

**Fixed.** After a Firebase sign-in through one project, a sign-in for another project in the same page ran in the first one. The Firebase app is now named `@realm-id/web:<projectId>:<appId or apiKey>:<authDomain>`, not `@realm-id/web`; code that looked it up by the old name must use the new one.

**Changed (every app).** A `200` from `GET /me` is signed in only when it carries a user object with a value in `id`, `email` or `displayName`; `{}`, an HTML page, an error body and `user: null` are now signed out. An answer with such a user and no `tenants` is signed in with no organization, so `realm.fetch` has none to use a token for and throws `unauthorized`; before, it read as signed out.

A marked organization is never made the current one. A switch endpoint is not asked for one, so after a choice changes call `restore()` to read the marks again. A tenant entry built by the step-up and picker paths carries the two directory fields and nothing else new.

## 0.16.1 — a tab that follows another tab's organization switch stays signed in (2026-12-24)

**Fixed (`refresh.tokenless` only).** After another tab switched organization, this tab's next `switchTenant` or `realm.fetch` went out without `Authorization`, was refused, and signed every tab out. The same happened when another tab signed in and `/me` named an organization this tab had not used. The session's bearer now follows the tenant (BFF-SPEC, "The browser side"). With one token per organization nothing changes: a token is never copied.

**Added (type only).** `"mfa_too_many_fails"` joins the `ErrorCode` union as a "may arrive" literal (SPEC §3.3), so `e.code === "mfa_too_many_fails"` compiles without a cast. It is NOT registered: `isKnownErrorCode` and the envelope are unchanged, and outside the MFA routes the code still lands in `details.server_code`. Note: an exhaustive `switch` over `ErrorCode` with a `never` default now needs a case for it.

## 0.16.0 — `RealmError.details` is filled on every non-2xx answer; `tenant_mismatch` registered (SPEC §3.4, §3.1) (2026-12-04)

**Fixed.** The generic non-2xx path in `transport.ts` put the parsed body on `.body` and left `details` undefined, so a console had to read `body.error.server_code` by hand. It now sweeps the envelope siblings from both levels (nested wins a clash; `code`/`message`/`error` never copied) into `details`, and keeps a code the taxonomy does not name as `details.server_code`, put-if-absent (SPEC §3.2, §3.3). The sweep is `errorDetails` in `envelope.ts`, held equal to `@realm-id/sdk` by a parity test. The gate-matched path is unchanged.

**Added.** `tenant_mismatch` joins the `ErrorCode` union (BFF-only, passkey enrol-options 400; SPEC §3.1 amendment, owner ruling A), and `isKnownErrorCode`.

## 0.15.0 — passkeys: `realm.passkeys`, passkey MFA, and a login-tail 412 now enters the pending-MFA state (SPEC §16; ADR-126) (2026-12-02)

**Added.** `realm.passkeys` (`support`, `register`, `list`, `rename`, `remove`, `signIn`, `autofill`, `reenrolSuggested`), `realm.mfa.verifyPasskey`, `realm.mfa.enrollPasskey`, `passkeySupport` and the WebAuthn helpers.

**Added.** `StepUpAnswer` and `challenge.passkey`; `RealmConfig.stepUpPrompt`; the seven passkey `Endpoints` keys; request/response adapter slots; `PASSKEY_CODES` and the nine passkey error codes.

**Changed (additive).** `StepUpPrompt` may resolve `StepUpAnswer`; `RequestAdapters.mfaVerify` canonical `code` is optional.

**Changed (OWNER RULING 2026-12-02, behaviour change).** On the shared login tail (password, provider token, OTP, invitation accept, passkey), a 412 `mfa_required` / `mfa_registration_required` that NO configured `gates` rule matched (no gates at all, or none for these codes) now enters the pending-MFA state instead of surfacing `bad_request`: the thrown `RealmError` carries the wire code and `realm.mfa.pending()` holds the challenge. An app whose `gates` already match these codes is unaffected.

**Changed (OWNER RULING 2026-12-02, behaviour change).** `realm.passkeys.signIn`, `realm.mfa.verifyPasskey` and `realm.mfa.enrollPasskey` (their options and verify calls, and the sign-in login tail) keep the server's own error code: a refusal whose code the SDK does not map (`passkey_needs_fresh_sign_in`, `passkeys_disabled`, `passkey_rp_id_unset`, `passkey_origins_unset`, `passkey_not_offered`, any other) is thrown with that code instead of the status class (`forbidden` / `bad_request` / `tenant_not_found` / `server_error` / `unauthorized`). Codes the SDK already maps (`token_stale`, `session_*`, `PASSKEY_CODES`, gate codes) and every other call are unchanged.

**Changed.** `realm.mfa.enrollPasskey({ sessionToken, tenantId })`: `tenantId` is now REQUIRED (owner ruling Q-W3c-1: the issuer never guesses the membership). A missing or empty one throws `bad_request` locally, before any request.

**Fixed.** `RealmConfig.stepUpPrompt` on a `fetch` that is already a `withStepUpRetry` wrapper no longer stacks two wrappers: the `realmidStepUp: "caller"` marker survives (a `realm.device.*` call never fires the host prompt, R41) and a gate that keeps refusing is replayed at most once. New export `unwrapStepUp`.

**Changed (OWNER RULING 2026-12-02).** When the step-up prompt (`stepUpPrompt`, or a host `withStepUpRetry` prompt) throws `passkey_cancelled` or `passkey_aborted`, it counts as a declined answer and the ORIGINAL 412 is returned; any other thrown error still propagates. A failure to adopt the verified session (`mfa_failed`) throws, never returns the 412.

**Changed (OWNER RULING 2026-12-02).** A step-up 412 on `passkeys.register`'s finish call is never replayed (its ceremony is single-use, so a replay could only fail `passkey_ceremony_invalid`): the 412 surfaces as the thrown error, nothing is saved, and the caller restarts "Add a passkey".

**Fixed.** `realm.mfa.enrollPasskey` accepts the camelCase `mfaChallengeToken` in the options answer (what the Go and ts SDK middleware emit), and refuses with `server_error` BEFORE `navigator.credentials.create` when the answer carries no challenge token, so no passkey is created on the device that could never be confirmed.

## 0.14.0 — `realm.mfa.recover(code)` (SPEC §4.3b) and the OIDC nonce check (2026-11-23)

**Added.** `realm.mfa.recover(code)` completes the pending MFA challenge with a single-use recovery code and resolves to the login response plus `reenrollRequired`, the backend's `reenroll_required` (true on a successful redeem). It posts `{ challengeToken, code }` to the new `Endpoints.mfaRecovery` (default `/mfa/recovery`); `RequestAdapters.mfaRecovery` reshapes the body. With no challenge pending it throws `RealmError("mfa_failed", "no challenge pending")` and sends nothing; a failed attempt keeps the challenge pending, and errors and lockout are the ones `mfa.verify` raises.

**`completeSignIn` refuses an `id_token` whose nonce differs from the one sent (2026-11-19).**

- Changed: the nonce sent with the authorize request is kept with the pending sign-in, and `completeSignIn` compares it with the `nonce` claim of the returned `id_token`. A mismatch, a missing claim, an undecodable token or an empty expected nonce throws `RealmError` `oidc_state_mismatch` ("OIDC nonce did not match") and strips the OIDC parameters from the URL. The signature is not checked in the browser; the issuer verifies it at login.

## 0.13.1 — keep the newest carried refresh token from any `/token` error reply (SPEC §4.2 `SPEC4_2_carry_all_web`) (2026-11-16)

- Fix: in body mode the token manager now keeps the newest refresh token carried by ANY `/token` error reply (a second `503 retry:true`, or a relayed `400`/`403`/`409`) and presents it on the next refresh, instead of only the first `503`'s. A relayed `400`/`403`/`409` is kept and never retried; the single retry still follows only a `503 retry:true`. A success, a lost session, sign-out or an adopted sibling result clears it. Held in the receiving tab's memory only, not posted to other tabs.

## 0.13.0 — `realm.device.*` (SPEC §15.8) (2026-11-03)

- `realm.device.inspect/approve/deny/signOut/completeStepUp`; paths from four new `Endpoints` keys.
- `withStepUpRetry` returns a request marked `realmidStepUp: "caller"` untouched; the verify half is factored out as `verifyStepUp`.
- `RealmError` gains `details` (the envelope siblings, plus `details.stepUp` for a device step-up 412) and `retryAfter` (the `Retry-After` header).
- Fix: `DeviceRequestView.subjectType` and `subjectLabel` are optional, as BFF-SPEC states (the BFF omits them once a request is collected or failed).

## 0.12.0 — invitation sign-up (ADR-117 D6) (2026-10-19)

Additive. Needs a BFF serving `POST /auth/invitations/inspect` and `/accept` (api 5d5bea4).

- **`realm.inspectInvitation(token)`** → `{ tenantId, tenantDisplayName, expiresAt }`. Anonymous (no cookie), token in the body, nothing consumed.
- **`realm.acceptInvitation({ token, username, password })`** → the `login` result. It rides `login`'s tail: session and tenant state, the tenant picker, and an MFA challenge (412 `mfa_required`, left pending for `realm.mfa.verify`). A taken username is `409 conflict` with `details.server_code: "identifier_collision"`.
- Types `InvitationInspection`, `AcceptInvitationRequest`.

## 0.11.0 — phone channels on discovery (ADR-115) (2026-10-17)

Additive. Issuer ADR-115 (bring-your-own phone-code delivery); the issuer release that serves these routes is spec `0.60.0`. SPEC §3.1, §4.1.4a, §6.5, §6.16, §X.1. Needs `@realm-id/web-bff-realmid` 0.8.0 to map `phone_channels`.

- **`phoneChannels`** on the discovery type (`("whatsapp" | "sms")[]`; absent is not `[]`) and **`offersPhoneLogin()`**.

## 0.10.0 — password reset links + change-at-sign-in (ADR-111) (2026-10-09)

Pairs with SPEC §4.1.4, §4.1.8, §4.10, §3.1. Additive. Needs `@realm-id/web-bff-realmid` 0.7.0 to emit
`new_password` and map `password_policy`.

- **`LoginRequest.newPassword`** — send it after a `403 password_must_change`,
  with `presented` = the current (administrator-set) password.
- **`ProvidersResponse.passwordPolicy?: { requireVerifiedEmail: boolean }`** —
  discovery's password promise. Absent = the server did not say.
- **`createPasswordReset({ baseUrl })`** → `inspectPasswordReset(token)` →
  `{ expiresAt }` and `consumePasswordReset(token, newPassword)` → `void`, against
  the BFF's anonymous `POST /auth/password/reset/inspect` and `/auth/password/reset`
  (token in the body, no cookies, `no-referrer`, never retried). `passwordResetCode(err)`
  and `PASSWORD_RESET_CODES` name `reset_token_invalid` / `_expired` / `_used` /
  `_superseded` and `password_too_short` / `_too_long` / `_unchanged`. A test reads
  SPEC.md so the list cannot drift from §3.1.
- **`password_must_change` is NOT registered in `ErrorCode`** (SPEC §3.1 note): the
  403 keeps `code: "forbidden"` and callers branch on the server code
  (`details.server_code` per SPEC §3.3; in this package it is on `RealmError.body`).

## 0.9.0 — cross-tab refresh, `logout({ all })`, 503 retry (2026-10-02)

**Additive; no breaking change.** Released alongside Go `v0.63.0`.
Pairs with BFF-SPEC § Cross-tab refresh and § Logout
(v0.63.0). **Upgrade order: upgrade this package BEFORE the Go backend** — it
works against a backend still on Go `v0.62.0` (which has no `503 retry` and
sends no `org_session_mode`): a plain `200` from `/token` refreshes as before,
the org mode defaults to `concurrent`, and the 503 path simply never fires.

**Range change for partners on `^0.5.0`:** a `0.x` caret never floats to the
next minor (`^0.5.0` means `>=0.5.0 <0.6.0`), so it will never reach `0.9.0`.
Change the range (for example `^0.9.0`) to take this release.

- **One `/token` at a time across tabs.** A Web Lock serialises refreshes; a
  tab that waited adopts a sibling's fresh token (shared over
  `BroadcastChannel`) instead of spending a second rotation. Without
  `navigator.locks` / `BroadcastChannel` it degrades to the old per-tab refresh.
- **`503 { retry: true }` from `/token` is retried ONCE** inside the same lock,
  carrying the rotated refresh token the 503 hands over. The retry body sets
  BOTH `refresh_token` and `refreshToken`: the SDK middleware reads
  `refresh_token` first, so a `requestAdapters.token` that emits the snake
  spelling would otherwise re-present the spent token (a second 503, then
  issuer reuse detection after the 5 s window). A second 503 fails as
  `server_error`; it never signs the user out.
- **`exclusive` org-session mode.** When the backend reports
  `org_session_mode: "exclusive"`, refreshing one org drops the other orgs'
  tokens and tells the other tabs to follow.
- **`realm.logout()` sends the held access token as `Authorization: Bearer`**
  (BFFs fronting an issuer older than Issuer A fall back to it to revoke the
  session). A 401/404 is still treated as already logged out.
- **New: `realm.logout({ all: true })`** logs the user out everywhere (SPEC
  §4.4). It sends `{ all: true }` to the BFF's `/logout`; a plain `logout()`
  still sends `{}`. The SDK middlewares relay `all` to the issuer from Go
  `0.63.0` (the middleware logout route reads it from the body); a hand-rolled
  BFF that does not relay it ends only this session — the local cleanup is
  identical either way. It also needs an issuer with Issuer A; an older issuer
  ends only one session.

## 0.8.0 — `completeSignIn` reports an OIDC error return (2026-09-18)

**Behaviour change.** An identity provider can come back two ways and the SDK
only knew one. On `?error=access_denied&error_description=…` — the user
declined, the app is misconfigured, the provider is down — `readCallback` found
no `code`, so `completeSignIn()` returned `null`: the exact value it returns for
"this page load is not a callback at all". An app could not tell a refused
sign-in from an ordinary load without re-parsing `window.location.search`
itself, and every one of them did, each with its own message map.

It now throws a `RealmError` with the new code `oidc_provider_error`, whose
`message` is a user-facing sentence and whose `body` carries the raw
`{ error, error_description }` for logs. The pending PKCE record is cleared
and the `error`/`error_description`/`error_uri` params are stripped from the
address bar, so a reload does not replay the refusal forever.

Two helpers are exported for callers that want the pieces:
`readCallbackError()` and `describeCallbackError()`. The latter maps the codes a
person can act on and strips Entra's `Trace ID: … Correlation ID: …` tail off
an unmapped description — a bare `AADSTS50011` in a dialog is not a message.

Callers that treated a `null` return as "not a callback" are unaffected; callers
that relied on `completeSignIn()` never throwing on a redirect return must now
catch.

## 0.7.0 — `token_stale` is a 401 that must never end the session (ADR-107) (2026-09-04)

### Changed — a demoted or promoted user is no longer signed out

`classifyHttpStatus` reads the `token_stale` wire code off the body BY NAME.
Deliberately not a blanket "trust the body's code" rule — `.code` stays a
classification and `.body.code` stays the fact — but this one code cannot be
inferred from a 401 whose message is prose, and misreading it as `unauthorized`
signs the user out on PROMOTION, on a grant that just widened their access.

`restore()` no longer drops the session to anonymous on it. Demotion narrows the
token; it does not end the session (ADR-107 D11).

### Added — the forced refresh is capped at once per token

`realm.fetch` refreshes once on `token_stale` and replays. A second
`token_stale` on a token that forced refresh itself produced surfaces the 401
instead of minting again — otherwise a marker sitting ahead of the issuer's
clock puts every tab into an unbounded refresh loop against the mint endpoint,
which ADR-107 C5 calls a worse outcome than the window it closes.

The cap is `token_stale`-specific: ordinary 401s still refresh as before, and a
test asserts that so the cap cannot silently widen.

## 0.6.0 — the credential grant reaches the browser core (ADR-103/104) (2026-09-01)

- `LoginRequest` gains `identifier` and `presented`, the handle and secret of a
  CREDENTIAL grant (`password` or `otp`). The identifier may be an email, an
  E.164 phone, or a username.
- ⚠️ **`identifier` is passed through VERBATIM.** The issuer classifies it ONCE
  against three disjoint grammars, so no layer between the input field and the
  issuer may reshape it — a transport that trimmed or lower-cased or "fixed" a
  phone number would make the resolved identity depend on which door the request
  came through. Normalising a phone is the UI's job, at the input, exactly once.
- `ProvidersResponse` gains `credentialMethods`: the non-IdP login methods the
  realm can actually complete. **Absent means "the server did not say", never
  "none"** — an older issuer omits the field, and reading absence as an empty
  list tells a login page that credential login is off when it is not.

## 0.5.0 — step-up retry, membership self-service, the pre-session revocation flow (2026-08-30)

Additive; nothing existing changed shape. The package stays **dependency-free at
runtime** — `@realm-id/sdk` is a devDependency, used only by the parity tests
described below.

- **`withStepUpRetry(fetch, deps)`** (ADR-096 D8) — wrap the `fetch` you hand to
  `createRealm` and every gated operation answers its own `412`: classify →
  prompt → verify → replay. The prompt is a CALLBACK on `deps`, so two realms on
  one page cannot share a dialog. Four behaviours it exists to get right, each
  silent when broken and each separately mutation-tested: `mfa_required` vs
  `mfa_registration_required` (ADR-096 D4 — an enroll challenge has no code to
  collect) vs **the session-limit 412, which must FALL THROUGH untouched**;
  ADOPT the session `/auth/mfa/verify` newly mints (the presented one is
  deleted, so reusing it logs the user out on a SUCCESSFUL verify); carry the
  current bearer on the verify so the proof lands on the tenant the user is
  acting in (ADR-059); replay through the RAW fetch EXACTLY once, so a gate the
  user cannot satisfy costs one prompt and not a loop.
- **`createMemberships(realm, {baseUrl})`** (ADR-092 D5) — `chooseTenant`,
  `acceptInvitation`, `rejectInvitation`, `leave` against the BFF's typed
  `/me/*` routes, with the SESSION bearer (marking them anonymous gets
  `401 session_missing`). Plus `MEMBERSHIP_ACTION_CODES` /
  `MembershipActionCode` / `membershipActionCode(err)` /
  `isMembershipActionCode(err)`. **The codes are contract; the sentences are
  not** — the wording is product voice and stays in the application.
  `membershipActionCode` reads the code from all three places a transport may
  park it (`.code`, `.details.server_code`, `.body`), because a browser app
  commonly holds two different `RealmError` classes at once.
- **`createRevocationSessions(realm, {baseUrl})`** — `list` / `revoke` bearing
  the one-shot `revocation_token` off a `session_limit_reached` envelope
  (BFF-SPEC item 6). Anonymous with an explicit bearer: there is no session yet.
  The row type `RevocableSession` is now the single owner of that shape;
  `@realm-id/web-admin` re-exports it as `ActiveSession` instead of declaring a
  second copy.
- **`unwrapData` / `parseErrorEnvelope` + `ErrorEnvelope`** — the GoFr wire
  envelope, including the CODE-LESS framework `401` that every hand-rolled copy
  forgets. `@realm-id/sdk` OWNS this contract; the implementation here exists
  only because this package takes no runtime dependencies, and
  `envelope.test.ts` runs both over the same fixture table (23 bodies × 7
  statuses) and fails on any divergence. NOT the same function as
  `unwrapEnvelope` in `transport.ts`, which unwraps only when `data` is the sole
  key — both rules are deliberate.
- **`ProvidersResponse.tenantId`** and **`IdentityProvider.nickname`** — the two
  fields a login page needed that discovery was already returning and the SDK
  was dropping, which is why every console re-fetched `/identity-providers` by
  hand. Mapped by `@realm-id/web-bff-realmid` `0.4.0`.

## 0.4.5 — `resolveTenant()` completes a tenant-picker gate without a second provider redirect (2026-07-05)

Provider-driven logins (`signIn` / `completeSignIn`) retain the exchanged
provider token across a `tenants_required` gate and expose
`realm.resolveTenant(tenantId)`, which re-submits the SAME token with the chosen
tenant instead of re-running the OIDC redirect. Fixes the Microsoft double
round-trip (IdP → picker → IdP → dashboard) on realm-root origins.

The retained token is single-use — cleared on session-issue and on
anon/logout. Additive and backward-compatible (peers pin `^0.4.0`). New error
code `no_pending_login`.
