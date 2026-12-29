# Realm ID SDK — cross-language specification

**Current as of 2026-10-17 — go `0.68.0` · ts `0.56.0` · java `0.52.0` · web `0.11.0` · web-admin `0.23.0` · web-bff-realmid `0.8.0`
(tagged 2026-10-17: go/v0.68.0, ts-v0.56.0, java-v0.52.0; all three languages implement the ADR-115 phone-delivery surface and the v0.63 surface below)** (see §13 for the tag matrix).

> ⚠️ **UNRELEASED, 2026-12-23: a platform's customers link their own cloud workloads (§17; go, ts, java; versions
> not chosen).** Specified ahead of code. Issuer contract: ADR-057 § Amendment 2026-12-23 and the swagger, both
> NOT BUILT; the swagger wins on the wire. Release 1 covers Google Cloud and GitHub Actions. This note is
> deleted in the commit that releases it.
>
> | § | Surface | Visible to an existing partner? |
> |---|---|---|
> | **§17.1** | `target` on the federation binding types. | No, additive. ⚠️ Java: the canonical constructor of the `FederationBinding` record gains a component. |
> | **§17.2** | `tenants.federationBindings.list` / `revoke`: an organization's own links. | No, new. But the platform-level `federationBindings.list` / `revoke` stop covering `service_account` bindings. |
> | **§17.3** | Realm setting `federation_bindings.managed_by`. | No: an unset realm reads `owner`. |
> | **§17.4** | `auth.workloadLogin`. | No, new. |
> | **§17.5** | `confirmLinks` on `tenants.updateUserRole`. | **Yes**: giving a service account with active links a role that confers authority answers `409` until confirmed. |
> | **§17.6** | Four new server codes. | No, new to the wire. |

> ⚠️ **UNRELEASED, 2026-11-28 — passkeys (WebAuthn) as a sign-in and a second factor (go `0.80.0` · ts
> `0.67.0` · java `0.64.0` · web `0.15.0` · web-react `0.7.0` · web-bff-realmid `0.10.0` · web-admin `0.31.0`;
> issuer ADR-126 as of its 2026-11-28 fix pass, swagger `0.71.0`; rulings in root `plans/2026-11-28-passkeys.md`).** Specified ahead of
> code. **Reconciled 2026-11-28 against ADR-126 (as of its 2026-11-28 fix pass) and swagger `0.71.0`** (both unreleased; the swagger is
> authoritative for the wire): every former `[W]` in §16 is confirmed or corrected, and the one that names a
> BFF route rather than an issuer one is re-marked `[B]` (§16.8). None of these tags exists; this note is
> deleted in the commit that releases them. All of it is additive.
>
> | § | Surface | Visible to an existing partner? |
> |---|---|---|
> | **§3.1** | Sixteen new server codes (`passkeys_disabled` … `passkey_not_found`, plus `last_mfa_factor`) and five browser-only `passkey_*` codes. | No — new codes on new routes. |
> | **§16.3-16.4** | `PasskeyLogin` / `PasskeyLoginOptions` / `MFAPasskeyOptions` / `MFAEnrollPasskeyOptions`, `Me.Passkeys.*`, `MFAVerifyRequest.Credential`, the admin `RevokePasskeys`; the middleware login route accepts `method: "passkey"`; two OPT-IN options routes. | No — additive; the new routes are off until configured. |
> | **§16.5** | Go-only `PasskeyHandlers`. | No — new. |
> | **§16.7** | `@realm-id/web` `webauthn.ts`, `realm.passkeys`, `realm.mfa.verifyPasskey`, `StepUpAnswer`. | No — a `string`-returning `StepUpPrompt` still type-checks and sends the same bytes. ⚠️ Every sibling web package must widen its peer range to `^0.15.0`. |
> | **§16.11** | `Authenticator` gains passkey fields. | No — all optional. |
>
> **Cite as** the `SPEC16_*` names in §16.15.

> ⚠️ **UNRELEASED, 2026-11-14 — claim and path-matching fixes (go `0.78.0` · ts `0.65.0` · java `0.62.0`,
> one combined release with issuer `v0.151.0`; owner rulings 2026-11-14; why in `DECISIONS.md` 2026-11-14).** Specified ahead
> of code. None of these tags exists yet; this note is deleted in the commit that releases them.
>
> | § | Surface | Visible to an existing partner? |
> |---|---|---|
> | **§10.1 step 4** | The middleware login, refresh, MFA-verify and recovery routes REFUSE a body carrying `custom_claims` / `customClaims` (`400 custom_claims_not_accepted`) and never forwards client-supplied claims. | **Yes, BREAKING** — a SPA that sends claims through any of those routes gets a `400`. Move the values into the §10.2 handler. |
> | **§10.2 handler** | New `customClaims(tenantId, userId)` handler, the ONLY source of custom claims on an SDK-run mint. | No — additive; unset = no custom claims, as for a refresh that sent none. |
> | **§4.2 claim fold** | Reserved claim names are compared by ASCII fold; custom-claim keys must be printable ASCII; `verify()` refuses a token with a non-ASCII top-level key or two keys that fold together. | **Yes** — a token carrying `Sub`, `Token_class`, `ſub` or a duplicate key that verified before is now `malformed`. The issuer from `v0.151.0` mints none. |
> | **§11.4.1 canonical matcher** | `exemptPaths`, `mfaProtectedPaths` and `ScopeRule` paths match ASCII case-insensitively and ignore ONE trailing slash; java matches `getServletPath()+getPathInfo()` and answers `400 invalid_path` to a raw `%2F %5C %25 %2E` or dot segment; go answers `400 invalid_path` to a raw `%2F %5C %25`, a literal `\`, or a dot segment. | **Yes** — more requests are gated (`/Admin/x`, `/admin/x/`); in java, a context path no longer prefixes the matched path; in go and java, encoded separators (`%2F %5C %25`, plus `%2E` in java) and dot segments get `400`, and in go so does a literal `\`. |
> | **§4.2 `SPEC4_2_carry_all`** (dispatcher decision 2026-11-14) | EVERY failure after the first mint rotated the refresh token (hook refusal, productRoles, scopes, customClaims, unreadable `sub`, a second mint refused with any status) surfaces as `RefreshHandedOverError` carrying the rotated session; on the middleware refresh route it answers `503` (or the issuer's own non-401 status and code), never `401`. | **Yes** — a hook refusal on the refresh route now answers `503` with the rotated token delivered (before: a bare error and no token in java, `401` in go); a refused second mint's `401` becomes `503`. |
> | **§11.4.1 `SPEC11_4_1_ingress`** (java) | `loginPath`/`logoutPath`/`refreshPath`/`mfaVerifyPath`/`recoveryPath` are compared on the context-relative servlet path only; a configured full request URI does not match. | **Yes, java under a context path** — a path configured with the context prefix (`/app/auth/login`) is written `/auth/login`. |
> | **§4.2 `SPEC4_2_carry_all` rule 4** (web, owner rulings 37 and 43, 2026-11-15/16; ships in web `0.13.1`, dispatcher decision 2026-11-16: no API change, so the five web packages' `^0.13.0` peer ranges stay valid) | `@realm-id/web` body mode keeps the newest refresh token carried by ANY `/token` error reply (a `503 retry`, a second `503`, or a `400`/`403`/`409` relayed under rule 2), presents it on the next refresh, and clears it on success. The token stays in the receiving tab's memory. | **Yes, as a fix** — a second `503`, or a relayed `400`/`403`/`409`, no longer leaves the next refresh re-presenting a spent token (reuse, session revoked). Cookie mode unchanged. |
> | **§11.4.1 `SPEC11_4_1_ts_exports`** (ts) | `canonicalMatch` is exported; `globMatch` is `@deprecated`. | No — additive; `globMatch` stays exported. |
>
> **Cite as** `SPEC4_2_carry_all`, `SPEC4_2_carry_all_web`, `SPEC11_4_1_ingress`, `SPEC11_4_1_ts_exports`, `SPEC4_2_claim_fold`, `SPEC10_1_4_no_client_claims`, `SPEC10_1_4a_fingerprint`,
> `SPEC10_2_custom_claims`, `SPEC10_4_match`, `SPEC11_4_1_canon`, `SPEC11_4_1_source`. Shared
> cases: `testdata/path-match-vectors/` and `testdata/claim-fold-vectors/`; a runner states how
> many cases it ran and fails at zero (each README).

> ⚠️ **UNRELEASED (ts/java), 2026-10-16 — password reset links and change at sign-in (issuer ADR-111 +
> ADR-104 § Amendment 2026-10-09 and R-e `revoked_sids`, issuer spec `0.53.0`).** go `0.65.0` is
> shipped; ts `0.55.0` and java `0.51.0` implement the same surface at Go parity and are being
> published together (owner ruling 2026-10-16), as is `@realm-id/web-admin` `0.22.0`. The ts/java
> tags do not exist yet; this note is deleted in the commit that releases them, and the version
> cells move to §13.
>
> | § | Surface | Visible to an existing partner? |
> |---|---|---|
> | **§3.1** | Ten new codes: `password_unchanged`, `password_change_not_required`, `reset_link_required`, `no_verified_email`, `verified_email_required`, `reset_throttled`, `reset_token_invalid`, `reset_token_expired`, `reset_token_used`, `reset_token_superseded`. | No — the issuer emits none of them before `0.53.0`. |
> | **§4.1.4** | Discovery gains `password_policy` (absent ≠ `false`). | No — additive. ⚠️ A BFF re-serialising discovery through an older SDK struct DELETES it. |
> | **§4.1.8** | `passwordLogin` gains `newPassword` — change at sign-in after `403 password_must_change`. | No — additive. |
> | **§4.10** | `auth.inspectPasswordReset` / `auth.consumePasswordReset` — the reset page's two calls. | No — new. |
> | **§6.3** | `tenants.users.sendPasswordReset` and `tenants.users.setCredentials` (new: NO SDK wrapped `PUT …/credentials` before this). | **Yes, at the ISSUER, not the SDK**: `PUT …/credentials` with a `password` on a member with a verified email answers `409 reset_link_required` where it answered `200` (ADR-111 P1). |
>
> **Cite as** `SPEC3_1_password`, `SPEC4_1_4_policy`, `SPEC4_1_8`, `SPEC4_10`, `SPEC6_3_reset`,
> `SPEC6_3_credentials` in test names, so a parity sweep can find each across languages.

> **RELEASED, 2026-10-16 — the v0.63 surface below is implemented in all three languages: go `0.63.0`, ts `0.55.0`, java `0.51.0` (and `@realm-id/web` `0.9.0`).** The behaviours were specified
> here ahead of code (owner rulings Q1-Q4 and the same-day v0.63.0 widening,
> 2026-10-01; why in `DECISIONS.md` 2026-10-01, both entries). The table below is the record of what changed for an existing partner:
>
> | § | Behaviour | Visible to an existing partner? |
> |---|---|---|
> | **§5.1** | `verify()` refuses an absent/blank `sub` with `malformed`, 401. No knob. | **Yes** — a token with no usable `sub` that verified before now fails. The issuer mints none, so only a forged, hand-built or third-party token is affected; with an ADR-107 cache configured, such a token also no longer skips the demotion check. |
> | **§5.1.1** | `verify()` refuses a token whose header `typ` is absent or is not `JWT`/`at+jwt`/`application/at+jwt` (case-insensitive — the issuer's own ADR-109 D9 allowlist), and any token carrying an `events` claim. `malformed`, 401. No knob. | **Only for a token the issuer does not mint as an access token** — every issuer access token is typed `JWT`; `events` is reserved from custom claims from Issuer A (see *Release preconditions*). Closes an ADR-110 Logout Token passing as a bearer. Partner TEST fixtures that build a header without `typ` start failing. |
> | **§6.7** | The partner-side session state is keyed on the SESSION (`sid`, falling back to `jti`), gains a refresh "not-before" record, and sits behind a `SessionStateStore` the partner MUST pass. | **Yes, BREAKING** — `NewRealm` / `createRealm` / `Realm.Builder.build()` FAIL without a session store (§6.7.5). `markRevoked` / `revokeOnLogout` revoke every access token of the session. |
> | **§6.7.6** | The ADR-041 `Config.Revocation` cache keys `Revoke` and `IsRevoked` on the session key too — every `jti` reader in the SDK moves (inventory below). | **Yes** — a logout pushed into a shared `RevocationCache` denies every token of the session, before and after Issuer B. |
> | **§10.1 step 3** | The middleware's logout route revokes the session named by the issuer's logout response (`sid`), or — against an older issuer — by a verified, UNEXPIRED bearer. `auth.logout` does the same. | **Yes** — after `POST /logout` every access token of that session gets `401` + `revoked: true` from this app. |
> | **§10.1 step 4a** | The middleware's refresh route — and its MFA-verify route when a refresh cookie is present — is single-flight per presented refresh token; a concurrent same-request loser receives the winner's outcome; a loser asking for something else gets a retryable `503` carrying the rotated refresh token. | **Yes, as a fix** — two tabs refreshing with one cookie no longer trip the issuer's reuse detection and kill the session. |
> | **§10.1 step 4b** + **§6.7.3** | A refresh that ROTATES refuses older access tokens (`iat < T`) — per org (`concurrent`, default) or per session (`exclusive`), by the realm's `realmid_org_sessions` discovery field (issuer config key `org_sessions.mode`, ADR-109 D10). Responses gain `org_session_mode`. No setting. | **Yes, BREAKING for a client that holds one access token per TAB** — see *Upgrade order*. A token older than the user's last refresh in that org (or, `exclusive`, in any org) is refused. |
> | **§10.1 step 6a** | The SDK middleware runs the §6.7 logout check on every bearer request. | **Yes** — a token the partner marked revoked now gets `401 unauthorized` + `revoked: true` from the middleware itself. A partner who already calls `gateRequest` sees no change. |
> | **§10.2 path syntax** | `/x/**` matches the bare `/x` in ts and java (Go already did); `{name}` works in `mfaProtectedPaths`; `exemptPaths` stays literal. | **Yes, BREAKING in ts and java** — an `exemptPaths` entry `/x/**` now ALSO exempts `/x`. |
> | **§11.4** | `ScopeDecision.missing` lists the rule's full scope set on an `anyOf` denial. | Server-side only; never on the wire. |
> | **§11.4.1** | `{name}` in a `ScopeRule` path matches exactly one non-empty segment. | Only for a rule that already contains `{` or `}`. |
> | **§11.5.1** | Optional `writeDenied` hook shapes the scope 403. | No — unset, the 403 is byte-identical to today. |
>
> **How to cite.** The SPEC is the source; each language implements the
> section. Builders put the section number in the test name or the test's first
> comment — `SPEC5_1`, `SPEC5_1_1`, `SPEC6_7`, `SPEC10_1_3`, `SPEC10_1_4a`,
> `SPEC6_7_5`, `SPEC6_7_6`, `SPEC10_1_4b`, `SPEC10_1_5`, `SPEC10_1_6a`, `SPEC10_2_paths`, `SPEC11_4`, `SPEC11_4_1`,
> `SPEC11_5_1` — so a parity sweep can `grep` one section across `go/`, `ts/`
> and `java/`. The per-language test list is kept beside the plan
> (`auth/.scratch/sdk-v063/sdk-test-cases.md`, scratch — the SPEC is the
> contract, the list is a checklist).
>
> **CHANGELOG — builders, read this.** This repo writes `CHANGELOG.md` per
> release heading (`## go 0.63.0 … (date)`), in the release commit, not as an
> `Unreleased` section. The v0.63.0 entry MUST carry a **Breaking** block naming:
> §5.1 (blank `sub`), §5.1.1 (`typ`/`events`), §6.7.5 (the session store is
> REQUIRED — construction fails without one; pass `NewMemorySessionStore()` for
> a single replica), §6.7.6 (`Config.Revocation` keys on the session), §10.1
> step 3 (logout revokes the session), §10.1 step 4b (refresh refuses older
> tokens — with the *Upgrade order* note below, verbatim in substance), §10.1
> step 6a (logout check by default), and — ts and java only — §10.2 `/x/**`
> matching `/x`. Plus a **Fixed** line for §10.1 step 4a (the refresh race; RCA
> in `DECISIONS.md`), for §5.1.1 (RCA in `DECISIONS.md`) and for §6.7.6 (RCA in
> `DECISIONS.md`). Each language's own `CHANGELOG.md` mirrors its half.
>
> **Upgrade order — `@realm-id/web` FIRST, then the backend SDK (owner ruling
> 2026-10-01; no setting).** §10.1 step 4b refuses an access token older than
> the session's last rotating refresh in that org. `@realm-id/web` v0.63 shares
> each new token across tabs (BFF-SPEC § The browser side); older versions keep
> one token per tab. With an old browser SDK and a v0.63 backend, two tabs in
> one org invalidate each other: tab A refreshes, tab B's next request gets
> `401` + `revoked: true`, B refreshes, then A's next request is refused, and
> so on. Every tab switch costs one `401`, one refresh and one retry. **Nobody is
> logged out** — each refresh succeeds, and `revoked: true` is not a terminal
> code to the browser SDK. The v0.63 browser SDK against a v0.62 backend works
> unchanged (the new body field is ignored, the bearer on `/logout` is
> ignored), so upgrading the browser first is always safe. The same churn hits
> any client that keeps one access token per tab — a custom SPA, or v0.63 in a
> browser without BroadcastChannel (BFF-SPEC: the `storage` fallback carries
> no token).
>
> **Issuer compatibility — v0.63.0 MUST work against all three:**
>
> | Issuer | `sid` claim | `jti` | discovery `realmid_org_sessions` | logout response `sid` | What the SDK does |
> |---|---|---|---|---|---|
> | prod `v0.126.0` (today) | absent | = session id | absent | absent | keys on `jti` (same session, §6.7.1); mode `concurrent`; logout falls back to a verified UNEXPIRED bearer (§10.1 step 3) |
> | **Issuer A** (ADR-109; purely additive) | present | = session id | present | present | keys on `sid`; mode from discovery; logout revokes the response `sid` |
> | **Issuer B** (unique `jti`, atomic rotation, issuer-side refuse-older) | present | unique per token | present | present | as Issuer A — no SDK path reads `jti` as a session id any more (§6.7.6) |
>
> Issuer A adds and changes nothing a v0.62 client observes; the atomic
> refresh rotation and the issuer refusing older tokens on its own routes are
> **Issuer B** (owner ruling 2026-10-01), gated on the BFF and a partner running
> v0.63.0. Nothing in v0.63.0 requires Issuer A.
>
> **Release preconditions owned outside `sdk/` (ADR-109 D1.1).** Issuer A
> reserves both `sid` and `events` from `custom_claims` / a realm's
> `access_token_custom_claim_keys`, so a partner can no longer mint either.
> Against prod `v0.126.0` `events` is NOT reserved
> (`issuer/internal/tokens/tokens.go`, `reservedClaims`): a realm whose custom
> claim keys name `events` would mint tokens every v0.63 verifier refuses. The
> issuer's read-only prod query for such realms must cover `events` as well as
> `sid`, and come back empty, before go `0.63.0` is tagged.

> **Every section of this revision is RELEASED.** The header carried an
> "UNRELEASED surface" warning for ADR-102/103/104/105 (`login` MINTS now,
> §4.1.1; `orgScope`/`orgIds` gone from §6.6) — those shipped in go `0.53.0` ·
> ts `0.46.0` · java `0.43.0` on 2026-09-01, and §4.1.7's `onIdentityResolved`
> shipped in the tags pinned above. A warning left standing after the release it
> warns about is worse than none: it tells a partner not to plan against a
> surface they can already install.

> **Every tag named here is a tag that exists.** The previous header pinned
> `go/v0.46.0` · `ts-v0.38.0` · `java-v0.36.0`, and **none of those three were
> ever published** — they were the versions a release train intended to cut, not
> the ones it cut. A partner planning against this line got three 404s. If you
> are updating this header, read it off `git tag`, not off the changelog.

> **Revision history.** This body is kept **current** — it always
> describes the shipped surface, not an amendment trail. The
> per-release changelog (what changed when, breaking-change notes,
> per-language rollout state) lives in `sdk/CHANGELOG.md` + git tags;
> design rationale lives in the referenced ADRs and `DECISIONS.md`.

This document is the contract every official SDK in this repository
implements. The TypeScript SDK is the canonical reference; the Go and
Java SDKs mirror it idiomatically.

### Browser SDK split

The `sdk/web/` sub-monorepo packages the browser surface as two
independently consumable SDKs:

| Package              | Role                                              |
|----------------------|---------------------------------------------------|
| `@realm-id/web`       | Tenant-app SDK. Auth, login, refresh, storage adapters, multi-tab. Partners building a customer-facing app use this directly. |
| `@realm-id/web-admin` | Admin-UI SDK. Tenants, users, roles, api keys, domains, platforms, notes, signing keys, BFF aggregates. Companion to `@realm-id/web` for partners building their own admin console. |

`@realm-id/web-admin` reuses the hand-written resource clients shipped
by the Node SDK (`@realm-id/sdk`) via a new `@realm-id/sdk/internal`
entry. That means SPEC §6.1 (tenants), §6.2 (invitations), §6.3
(users), §6.4 (domains), §6.5 (realm self / api keys), §6.7 (token
revocation) are **shared** between the node and browser admin
surfaces — same wire shapes, same semantics; only the transport layer
differs.

A partner application using a Realm ID SDK should never need to call
`auth.realmid.dev` directly. The SDK covers the full lifecycle:
**login, refresh, MFA, verify, and management** (tenants, users,
invitations, domains, platform admin, API keys).

## 1. Construction

The SDK exposes a single handle. Configuration is minimal:

| Field      | Required | Description                                                                 |
|------------|----------|-----------------------------------------------------------------------------|
| `realmId`  | **yes**  | Your realm's id (UUID-ish string).                                          |
| `apiKey`   | **yes**  | Realm API key (`rk_live_...`). Used for every operation, including login. The SDK exchanges it for short-lived platform tokens internally — your raw API key never crosses login traffic (see §4.0). |
| `baseUrl`  | no       | Override the issuer host. Default: `https://auth.realmid.dev`.              |
| `issuerUrl` | no      | The host the issuer stamps into `iss`. Default: `baseUrl`. Set it when you reach the issuer on a different URL than it publishes (e.g. `baseUrl` `http://api:8080` inside a compose network, `issuerUrl` `https://auth.realmid.dev`). Only the `iss` checks (§5, §14.4) read it; every fetch (JWKS, discovery, API calls) stays on `baseUrl`. A trailing slash is trimmed, as for `baseUrl`; a blank or whitespace-only value counts as unset (falls back to `baseUrl`); it is not validated further. |
| `origin`   | no       | Origin host the SDK announces on auth calls. If unset, derived from the realm's claimed domain via `realm.info()`. Override per-call on `auth.login()`. |
| `logger`   | no       | A `Logger` instance (see §9). No-op by default.                             |
| `tokenDelivery` | no  | `"cookie" \| "body"`. How the middleware returns refresh tokens (see §10.2). Default `"cookie"`. |
| `httpClient` / `cacheTtl` (java) / `cacheTtlMs` (ts; go: not configurable) / `leeway` / `clock` | no | Standard infrastructure overrides for tests and tuning. |

```ts
const realm = createRealm({
  realmId: "01HXYZ...",
  apiKey: "rk_live_...",
  sessionStore: createMemorySessionStore(), // one replica; use a shared store for several
});
```

> **Audience (ADR-064):** the token `aud` is the platform-intrinsic,
> immutable value `realmid:<public_ref>` — decoupled from the routing
> domain so it cannot collide on domain reuse or move on domain transfer.
> At first use of `verify()`, the SDK learns it from `GET /platforms/mine`
> (`audience` field) and caches it for the lifetime of the handle. There is
> **no fallback to the domain** — a realm always has an audience. In every
> language, a `/platforms/mine` row whose `audience` is absent, `null` or `""`
> MUST be an error from discovery, never an audience derived from `domain` or
> any other field.
> The token also carries an informational `domain` claim (display/routing
> only, **never** an isolation key). Override the expected audience per-call
> via `verify(token, { audience })`.

## 2. Caching

The **JWKS** is cached per realm: 10 min by default (ts `cacheTtlMs` and java
`cacheTtl` can change it; go's is not configurable). An unknown `kid` forces a
refetch, bounded as below. Other caches are described where their feature is:
the origin allowlist (§6.6 "Origin allowlist"), `realm.info()` (§1, §6.5), the
org-session mode (§6.7.3) and the platform access token (§4.0). The revocation and authority caches you
supply are in §6.7 and §5.3.

Request coalescing is per feature and described in each feature's section.

**JWKS refetch bound** (go `0.79.0`; ts and java: the next release after ts
`0.65.0` / java `0.62.0`. Earlier versions refetch on every unknown `kid`).
A verify whose `kid` is not in a still-fresh cached key set fetches the JWKS at
most **once per 5 seconds per realm**:

- Any fetch attempt, successful or failed, starts the 5-second window (go and
  java start it when the fetch finishes; ts starts it when the fetch starts, so
  a slow ts fetch leaves less of the window). Inside
  the window there is no new fetch: the caller gets the last attempt's answer,
  which is that attempt's `jwks_fetch_failed` error if it failed, or
  `unknown_kid` if it succeeded and the set lacked the `kid`.
- A `kid` already present in a set still within the TTL (10 min by default) is served
  from the cache and never touches the window.
- An EXPIRED (older than the TTL) or absent set is never gated by the window:
  every verify that needs it refetches. When that fetch FAILS there is no
  stale-set fallback (the expired set is not served). A failure surfaces as
  `jwks_fetch_failed` (401 through the SDK middlewares).
- ANY JWKS fetch, whether an unknown `kid` or an expired or absent set started
  it, is shared: callers that need a fetch while one is in flight join it and
  receive its outcome, success or failure, in go, ts and java, and none starts
  a fetch of its own (go `0.79.0`; ts and java: the next release after ts
  `0.65.0` / java `0.62.0`).
- Any status other than a `2xx`, or a response that cannot be parsed as a key
  set, is `jwks_fetch_failed` and is the recorded attempt. A `2xx` with an
  empty or absent `keys` list is `unknown_kid`. A key whose `kty` is not `RSA`
  is skipped, and so is a key without a `kid`. A key whose `kid` is present
  but is not a JSON string (a number, boolean, object, array or `null`) is
  skipped exactly like a key without a `kid`, and the rest of the set is used.
  An RSA `n` or `e` that carries base64url padding (a trailing `=`) is not
  decodable, so the whole set is `jwks_fetch_failed`, as for a missing, empty
  or otherwise undecodable `n` or `e`. A key that HAS a `kid` but
  unusable key material (an RSA `n` or `e` that is missing, empty or not
  decodable, or a key the runtime cannot import) makes the whole response
  unparseable, so `jwks_fetch_failed`: one unusable key fails the whole set.
  This bullet is the rule from go `0.79.0` and, for ts and java, from the next
  release after ts `0.65.0` / java `0.62.0`; earlier versions differ in these
  edge cases (for example unusable key material may be skipped, or surface a
  raw runtime error instead of `jwks_fetch_failed`).
- A caller's own cancellation (go: `ctx` canceled or past its deadline; java:
  an interrupted thread) is returned to that caller only and starts no window.
  ts takes no abort signal. A cancelling caller that started the shared fetch
  does not fail the others waiting on it (go `0.79.0`; ts and java: the next
  release after ts `0.65.0` / java `0.62.0`). Go runs the shared fetch
  detached from every caller's deadline and cancels it after 30 seconds, or
  sooner when the configured HTTP client's own timeout is shorter (go
  `0.79.0`). java's JWKS request has a 5-second timeout. ts bounds the JWKS
  fetch at 5 seconds too (`jwksTimeoutMs`, default 5000): it aborts the request
  and fails `jwks_fetch_failed` (message "timed out"), and the wait ends even
  when a custom `fetch` ignores the abort signal. The same deadline covers the
  response body, so headers followed by a stalled body also fail it.

## 3. Errors

**Success vs failure boundary.** Every SDK treats the **entire `2xx`
class** as success — never an exact `200` check. The API uses a uniform
`200` `{data:...}` envelope (issuer ADR-069): every endpoint returns
`200` on success, including all DELETEs (which carry a `{status:...}`
body), EXCEPT genuine resource-creation POSTs (`POST /platforms`,
`/identity-providers`, `/platforms/{id}/{api-keys,roles,origins,
federation-bindings}`, `/platforms/{pid}/tenants`, and the invitation
creates), which return `201 Created`. A response is an error iff its
status is `>= 400`; `204` (should not occur post-ADR-069) decodes to an
empty success. This is descriptive — the SDKs already behave this way
(Go: `< 400`; TS: `resp.ok`; Java: `200 ≤ s < 300`), so ADR-069 requires
no SDK code change and no version bump.

A single error type, `RealmError`, is thrown / returned for **every**
SDK failure. It carries:

- `code` — a stable, machine-readable identifier (see §3.1 for the full taxonomy).
- `message` — human-readable diagnostic.
- `httpStatus?` — set when the failure came from an API response, and on the verifier's `malformed` and `token_stale` refusals (`401`, §3.1, §5.3).
- `details?` — server-supplied envelope siblings (e.g. `revocation_token`,
  `mfa_challenge_token`, `active_sessions`, `tenant_id`).
- `cause?` — wrapped underlying error.
- `retryAfter` — the server's `Retry-After` response header, on ANY non-2xx response (a `429`, a
  `503`, ...). It is a wait, not a timestamp. The value is parsed as delta-seconds (a whole number
  of seconds, greater than zero); failing that, as an HTTP-date (RFC 9110), where the wait is the
  date minus now. Absent, unparseable, zero, negative, or a date already past all mean "no hint".
  Go: `RealmError.RetryAfter time.Duration` (`0` = no hint). ts: `retryAfterSeconds?: number`
  (whole seconds, `undefined` = no hint). Java: `RealmException.getRetryAfter()` →
  `Optional<Duration>` (empty = no hint). No other response header is carried, and the value is
  NOT copied into `details`. A BFF relaying a rate-limit refusal reads this field and sends it on
  as its own `Retry-After` (issuer ADR-116 A8); the SDK middlewares do this for you (§10).

### 3.1 Error code taxonomy

**Verifier codes** (used by `verify()`):

`malformed`, `wrong_algorithm`, `bad_signature`, `wrong_issuer`,
`wrong_audience`, `expired`, `not_yet_valid`, `unknown_kid`,
`jwks_fetch_failed`.

Every `malformed` verifier error carries `httpStatus` `401`, in every
language, whatever the cause: not three parts, an undecodable header, payload
or signature, a header or payload that is not a JSON object, a missing `kid`
or `iss`, a registered claim of the wrong JSON type (go), a null token (java),
the claim-key fold refusal (§4.2), or the `sub`, `typ` and `events` refusals
of §5.1 / §5.1.1 (from go `0.79.0` and the next ts and java releases every
`malformed` error carries `401`; earlier versions set it on only some causes). This covers errors from `verify()` and the middlewares; go's
`ParseClaimsUnverified` and java's split `CoSigner` also raise `malformed`, without
a status, because they are not verify results. A malformed token
authenticates no one, and the SDK middlewares already answer `401` for it.
Branch on `code`, not on `httpStatus`.

**Auth-flow codes** (used by `auth.*`):

`provider_token_invalid`, `mfa_required`, `mfa_registration_required`,
`session_limit_reached`, `tenant_required`, `tenant_invalid`,
`account_suspended`, `account_deactivated`, `realm_origin_mismatch`,
`realm_mismatch`, `missing_origin`, `refresh_invalid`, `token_stale`,
`user_suspended`, `escort_suspended`, `tenant_disabled`, `realm_suspended`,
`tenant_suspended`.

**Typed-error naming (R86).** A code is REGISTERED in all three taxonomies (Go `ErrCode<Stem>`, ts
`"<code>"`, java `ErrorCode.<STEM>`), gated by `scripts/taxonomy-parity.py`. A code the SDK also
raises LOCALLY, or that partners must branch on by type, additionally gets a typed error from the
same UpperCamelCase stem plus the language's idiomatic suffix: Go sentinel `Err<Stem>` carried in
`RealmError.Cause` (match with `errors.Is` or `Is<Stem>(err)`); ts `class <Stem>Error extends
RealmError` (plus `is<Stem>(e)`); java `final class <Stem>Exception extends RealmException` (plus
`RealmException.is<Stem>(t)`). A local occurrence and the matching server code are the SAME typed
error: each SDK's response decoder maps the code to it. A failure with no wire code (`ScopesError`,
`LoginMintError`) extends the language's base `Error`/`RuntimeException`, never the unified error.
Initialisms follow each language (Go `OTP`, ts/java `Otp`). First instance: `actor_required`
(§3.1 table, §14.10).

> `tenant_disabled` (403, issuer spec 0.59.0) means the org the token is for is
> suspended or deactivated. The session is NOT ended. Like `user_suspended`, the
> Go BFF middleware relays it as **403** with its real code and never tears the
> session down; it is not a token-level failure. Go: `ErrCodeTenantDisabled`,
> `IsTenantDisabled`.
>
> `realm_suspended` and `tenant_suspended` are the **410** counterparts: the
> realm (login, token, OIDC discovery/JWKS) or the target org of an integration
> route is suspended or deactivated. They are registered codes (Go
> `ErrCodeRealmSuspended`/`IsRealmSuspended` and `ErrCodeTenantSuspended`/
> `IsTenantSuspended`; ts `isRealmSuspended`/`isTenantSuspended`; java
> `ErrorCode.REALM_SUSPENDED`/`TENANT_SUSPENDED` with
> `RealmException.isRealmSuspended`/`isTenantSuspended`), not a status fallback.
> Neither is the 403 `tenant_disabled`.
>
> `user_suspended` (403, issuer ADR-104 R-d) means the token's subject row in
> THAT org is suspended or deactivated. `escort_suspended` (403 from the issuer)
> means the BFF's own `/auth/*` escort account is suspended or deactivated. The
> Go BFF middleware relays both with their real code and NEVER tears the session
> down (no cookie clear, no SessionStore revoke), because a session spans orgs:
> a person suspended in org B may still be active in org A.
> `user_suspended` reaches the SPA as **403**; `escort_suspended` reaches it as
> **503** (a service problem, not the user's own sign-out). `ProxyStatus` applies
> the same mapping. Neither code is a token-level failure. The issuer also sends
> `user_suspended` with **401** on the user-API-key exchange
> (`user_api_keys_handlers.go`); it is relayed with the status as sent.
> `OnAuthFailure` observes the status the SPA is shown (503 for `escort_suspended`).
> If an MFA verify / recovery succeeds at the issuer but the tenant mint after it is
> refused for ANY reason (the issuer, or a partner hook such as `OnIdentityResolved`) and
> the browser had a prior session, the middleware still hands back the ROTATED refresh
> token (cookie delivery: written to the cookie; body delivery: `refresh_token` in the
> error body), so the existing session survives and only that org is refused. The SPA is
> still told `server_error` for a partner-hook refusal. On first-login MFA (no prior
> session) nothing is written.
>
> **Breaking (go 0.66.0):** since issuer `8c1c216` callers received
> `code: forbidden` with `details.server_code = "user_suspended"`; registering the code
> moves it onto `code` and off `details.server_code` (§3.1 registration rule). Branch on both
> during migration.

> `mfa_registration_required` (412) is the first-factor-ENROLLMENT variant of
> `mfa_required`: the realm or tenant requires MFA and the user has no
> confirmed factor yet, so the remedy is an enrollment screen, not a code
> prompt. It carries `mfa_challenge_token` + `tenant_id` in the same 412
> envelope. **Registered in ts and Java as of `ts-v0.40.0` / `java-v0.37.0`** —
> Go has had it since ADR-061, and the two languages that lacked it collapsed
> it into the generic 412 mapping, losing the distinction for exactly the
> clients that must render the other screen.

> `realm_mismatch` is a **client-side** code (ADR-041 realm pin): the SDK
> decodes the platform access token it just minted and confirms the `iss`
> references the configured `realmId`. A mismatch (the SDK was constructed
> for realm A but the API key / workload credential belongs to realm B)
> is a confused-deputy bug; the SDK raises `realm_mismatch` locally
> **before** any subsequent management call rather than letting it surface
> as a cryptic downstream 4xx. It is never emitted by the issuer on the
> partner surface. **All three SDKs perform this pin.** A token whose payload
> cannot be decoded is deliberately NOT a mismatch — the pin answers "which
> realm is this token for", and an unreadable answer is left to the verifier,
> so an opaque access token from a mock or a future issuer does not become an
> auth failure.

> `refresh_invalid` is returned by `POST /auth/token` (and surfaced by
> `auth.token()` / the token manager) when the presented refresh token is
> **expired, revoked, or reuse-detected** — terminal for the caller, no
> retry will help. It is distinct from a generic `unauthorized` so
> long-lived clients can deterministically branch on "re-authentication
> required" versus a transient 401. The SDK does **not** subdivide
> expiry / revocation / reuse: all three collapse to `refresh_invalid`
> (the issuer does not distinguish them on the wire).

> `token_stale` (401, ADR-107) is a **verifier** code that appears in the
> auth-flow list because the caller's remedy is an auth-flow one. The presented
> access token was minted before the subject's authority changed, so its
> `role` / `scope` / `product_roles` no longer describe them. The remedy is a
> SINGLE refresh, which the client SDK performs transparently before replaying
> the original request.
>
> It exists as its own code for the same reason `refresh_invalid` does, in the
> opposite direction: a client that collapses every 401 into "sign the user
> out" would sign people out on **promotion** — on a grant that just widened
> their access. Callers MUST branch on `token_stale` **before** any generic 401
> handling, since it is also a 401.
>
> **A forced refresh is honoured at most ONCE per token.** A second
> `token_stale` on a token minted *by* that refresh is a hard failure, not
> another refresh (ADR-107 D13): a marker stamped ahead of the issuer's clock
> would otherwise put every replica into an unbounded refresh loop against the
> mint endpoint, which is a worse outcome than the window it closes.
>
> The issuer emits this code **nowhere**. It is produced by `verify()` when an
> `AuthorityCache` is configured (§5.3) and by nothing else.

**Membership self-service codes** (used by `realm.me.*`, §6.15, ADR-092):

`owner_cannot_be_revoked`, `single_tenant_not_required`, `not_invited`,
`not_pending`, `invitations_unavailable`, `owner_cannot_leave`,
`already_left`.

> Six of these arrive as 409s. They are registered as **known** codes in
> all three languages so the specific code reaches `error.code` rather
> than collapsing into the generic `conflict` — each has its own remedy
> (transfer ownership, use `leave` instead of `reject`, nothing to do),
> and the HTTP status alone cannot tell them apart.

**Service-account (ADR-071) + source (ADR-072) codes:**

`handle_taken`, `invalid_role`, `method_violates_kind`,
`service_account_not_found`, `source_not_found`, `user_not_found`.

> **Registered in Go as of `go/v0.47.0`.** ts and Java had carried all six
> since those ADRs shipped; Go had not, so for Go callers alone every one of
> them collapsed into the generic status code. `sdk/TODO.md` had recorded the
> taxonomy as "consistent across the three SDKs" — measured on 2026-08-24 it
> was eight codes out of sync. `scripts/taxonomy-parity.py` now measures it on
> every CI run instead of asserting it in prose.
>
> `not_service` is declared by ts and Java and is **deliberately not in Go**:
> no issuer handler emits it (its only near-match is the distinct
> `role_not_service_typed`). A code with no producer is a phantom; the parity
> gate carries it as a reviewed exception, and removing it from ts/Java is
> filed separately.

**Platform codes:**

`platform_not_found`.

> **Registered in all three languages as of `ts-v0.40.0` / `go/v0.47.0` /
> `java-v0.37.0`.** The issuer answers it on every by-id platform route (16
> call sites); before registration it fell back to the 404 mapping and callers
> saw a generic `not_found`.
>
> **BREAKING for a caller that matched `not_found` on a platform route** — it
> now receives `platform_not_found` instead. The migration is to match both,
> which is already the idiom for the sibling codes:
> `case "platform_not_found": case "not_found":`.
>
> It never distinguishes "not yours" from "never existed" — the issuer answers
> both identically on purpose (issuer `v0.78.0` oracle rule). That is a
> security property and no taxonomy change may erode it.

**Password-credential codes** (issuer spec `0.53.0`: ADR-104 § Amendment 2026-10-09 and
ADR-111; go `0.65.0` · ts `0.55.0` · java `0.51.0` · web-admin `0.22.0`; ts/java
UNRELEASED):

| Code | HTTP | Raised by | Meaning / remedy |
|---|---|---|---|
| `password_unchanged` | 400 | `passwordLogin` with `newPassword` (§4.1.8) | `newPassword` equals `presented`. Ask for a different one. |
| `password_change_not_required` | 400 | `passwordLogin` with `newPassword` | The credential is not must-change. Nothing changed and no session was created; change a self-chosen password with `PUT /me/password`. Decided only after `presented` verifies. |
| `reset_link_required` | 409 | `tenants.users.setCredentials` (§6.3) | The body carried a `password` and the member has a verified email. Nothing was written, the `username` included. Call `tenants.users.sendPasswordReset` instead. |
| `verified_email_required` | 409 | `tenants.users.setCredentials`; the issuer's `PUT /me/password` | The realm's `password_policy.require_verified_email` is on and the member has no verified email, so they may be given neither a password nor a username. |
| `no_verified_email` | 409 | `tenants.users.sendPasswordReset` | Nothing to send a link to. Hand over a temporary password with `setCredentials` instead, unless the realm's knob is on. |
| `reset_throttled` | 429 | `tenants.users.sendPasswordReset` | More than 5 links for this member in the last hour (counted per member, never per address). |
| `reset_token_invalid` | 400 | `auth.inspectPasswordReset` / `auth.consumePasswordReset` (§4.10) | Unknown or malformed token, the address it went to is no longer active and verified on that membership, or the platform bearer belongs to another realm. |
| `reset_token_expired` | 410 | same | Older than 30 minutes. Ask the administrator for a new link. |
| `reset_token_used` | 410 | same | Already consumed (including by a concurrent submission that won the compare-and-swap). |
| `reset_token_superseded` | 410 | same | A newer link was sent, or the password changed some other way. Use the newest mail. |

> **Registered as KNOWN codes in go, ts and web-admin**, so each reaches
> `error.code` instead of collapsing to `bad_request` / `conflict` / `rate_limited` / the
> generic 410 mapping: every one has its own remedy and the status alone cannot tell them
> apart (three different 409s; three different 410s). All ten are new to the wire in issuer
> spec `0.53.0`, so registering them breaks no existing `details.server_code` branch.
>
> **A 410 is new to the taxonomy's status mapping.** An SDK with no 410 entry falls back to
> its generic status-derived code; that fallback is never what a caller sees for these three,
> because the code is registered.
>
> **Java is at parity as of `java 0.51.0`.** The ten codes are registered in all three
> taxonomies, so `scripts/taxonomy-parity.py` needs no `EXCEPTIONS` entry for them (the
> interim "go + ts only until Java parity" entries are gone).
>
> **Deliberately NOT registered in this release: `password_must_change` (403),
> `password_too_short` and `password_too_long` (400).** They predate it (ADR-104) and today
> reach callers as `details.server_code` (§3.3) with `code` = `forbidden` / `bad_request`.
> Registering them would MOVE them off `details.server_code`, because a registered code is never
> duplicated there — a silent break for any caller already branching on `server_code`. Branch
> on both, as `@realm-id/web-admin`'s `isContactAdminRequired` does for its code. Whether to
> register them (with a changelog **Breaking** line) is an open question for a later release.
> `invalid_credentials` (401) and `login_throttled` (429) likewise stay `unauthorized` /
> `rate_limited` with the server code preserved.

**Phone-delivery channel codes** (issuer spec `0.60.0`, ADR-115; §6.16 and §X.1):

| Code | HTTP | Raised by | Meaning / remedy |
|---|---|---|---|
| `invalid_channel_config` | 400 | `messaging.put` | The body breaks a shape rule: neither or both auth forms, neither or both sender forms, a field that belongs to the other provider, or a `from_number` that is not strict E.164, or a secret under 20 characters. The message names the field. Nothing was stored. |
| `channel_validation_failed` | 422 | `messaging.put` | The provider refused the credentials when RealmID asked it (no message is sent for this check). The message carries the provider's reason, never a secret. Nothing was stored. Fix the credentials and save again. |
| `channel_not_configured` | 404 | `messaging.get` | The realm has no saved credentials for that channel. Not a failure for a first-time setup screen: show the empty form. |
| `phone_otp_rate_limited` | 429 | `otp.issue` with `deliveryMode` `sms` / `whatsapp` | This phone number has already been sent the realm's `phone_otp` limit within the window (one counter for both channels). Wait, then retry. The wait is the `Retry-After` header (seconds). |

> **All four are REGISTERED, in every language.** A registered code lands on `RealmError.code`
> and is never duplicated into `details.server_code` (§3.3), so a caller branches on it directly.
> Registering a code that has already shipped moves it off `server_code` and breaks callers
> already branching there, so a new code is registered in the release that introduces it, which is
> this one. All four are new to the wire in spec `0.60.0`, so no existing branch breaks. Two of
> them would otherwise hide among siblings: `invalid_channel_config` among every other 400, and
> `phone_otp_rate_limited` among the other 429s (`rate_limited`, `login_throttled`).
>
> **`delivery_unavailable` (503) is deliberately NOT registered.** It has shipped since ADR-103,
> so it reaches callers with `details.server_code` = `delivery_unavailable` (§3.3), and
> registering it would move it, a silent break for anyone already branching there. From spec
> `0.60.0` an `sms` / `whatsapp` request that cannot be sent carries one more body field,
> `channel` (`"sms"` or `"whatsapp"`), which §3.2 collects into `details.channel`. There is NO
> new `channel_unavailable` code (owner ruling 2026-10-17); the change is additive. The same 503
> covers a channel with no saved credentials and one marked `failing`, so the remedy a caller
> offers is the same either way: the other channel, if the realm lists one (§4.1.4a).
>
> **`Retry-After`.** The issuer sends it on `phone_otp_rate_limited`. The SDK surfaces it as
> `retryAfter` on the error in all three languages (§3), not in `details`; a BFF relaying the
> refusal reads it there. (Before this landed, no code in `go/` read the header.)
>
> A per-recipient refusal (this ONE number cannot receive on the channel: invalid, opted out, not
> on WhatsApp; Twilio `21608` and Meta `130497` are of this class) answers `400
> no_delivery_address`, the message naming the channel ("this phone number cannot receive codes on
> <channel>"). It is the existing registered code, so it lands on `.Code` like any other. It is
> the number's problem, not the realm's: it never marks the channel `failing`.

**Sign-in code send codes** (issuer ADR-116, spec `0.61.0`, NOT RELEASED; §X.4a):

| Code | HTTP | Raised by | Meaning / remedy |
|---|---|---|---|
| `sign_in_ip_rate_limited` | 429 | `auth.sendLoginCode` | The end user's IP (the `onBehalfOfIp` you passed) has used the realm's `phone_otp.sign_in_per_ip_per_hour`. Wait `Retry-After` seconds. Never raised when no IP was passed. |
| `method_not_enabled` | 403 | `auth.sendLoginCode` (also `400` on the ADR-094 domain-SSO routes) | The realm has one-time-code sign-in switched off (`otp_login_enabled = false`). Do not offer the phone option. |
| `invalid_on_behalf_of_ip` | 400 | `auth.sendLoginCode` | The `onBehalfOfIp` you passed is not a parseable IPv4 or IPv6 address. Nothing was counted or sent. Pass the end user's real address, or omit the field. |

> **All three are REGISTERED in every language.** `sign_in_ip_rate_limited` and
> `invalid_on_behalf_of_ip` are new to the wire in spec `0.61.0`, so registering them breaks no
> existing branch.
>
> **`method_not_enabled` is registered although it has already shipped: a BEHAVIOUR CHANGE (owner
> ruling 2026-10-18, issuer ADR-116 Q1).** It has been on the wire, unregistered, as `400` on the
> ADR-094 domain-SSO routes, so a caller there has been reading it from `details.server_code`.
> From the release that registers it, it lands on `.code` on those routes too and is no longer
> duplicated into `details.server_code`; a caller branching on
> `details.server_code == "method_not_enabled"` must switch to the code. The owner accepted this
> exception to the rule above for this one code. The go, ts and java CHANGELOG entries of that
> release each call it out as a behaviour change, and the partner notice for the release mentions
> it.
>
> `phone_otp_rate_limited` (429) is raised by this call too, for the SIGN-IN per-phone counter,
> which is separate from the counter `otp.issue` charges (ADR-116 N3). `delivery_unavailable`
> (503, with `details.channel`) stays UNREGISTERED, as above.
>
> **Helpers.** Go `IsSignInIPRateLimited(err)`, `IsDeliveryUnavailable(err)`; ts
> `isSignInIpRateLimited(e)`, `isDeliveryUnavailable(e)`; java
> `RealmException.isSignInIpRateLimited(t)`, `RealmException.isDeliveryUnavailable(t)`.
> `IsDeliveryUnavailable` is true when the code is `delivery_unavailable` on `.code` OR on
> `details.server_code`, because the code is not registered; it never needs to change if the code
> is registered later.

**Unique-contact-kind and contact-proof codes** (issuer spec `0.62.0`, ADR-117 and the ADR-116 third
amendment; UNRELEASED). Seventeen codes, registered in all three languages:

| Group | Codes |
|---|---|
| Realm config PATCH (`contacts.unique_kinds`) | `unique_kinds_requires_password` (400), `password_login_required` (409), `unique_kind_lockout` (409), `unique_kind_lockout_check_failed` (503), `unique_kind_duplicates` (409), `email_keyed_signin_enabled` (409), `require_verified_email_conflict` (409) |
| Identity providers and SSO | `idp_requires_identifying_email`, `idp_requires_identifying_phone`, `domain_sso_requires_unique_email` (all 409) |
| Invitations and ownership | `invite_contact_not_identifying` (400), `recipient_email_not_identifying` (400), `invalid_invitation_token` (400) |
| Contact proof (`/me/contacts/{id}/proof[/confirm]`) | `contact_not_found` (404), `contact_already_verified` (409), `contact_changed` (409) |
| Password reset | `reset_email_not_identifying` (409) |

> The config 409s carry the offender in the envelope siblings, available in `details`:
> `unique_kind_lockout` `{kind, locked_out, mfa_locked_out}`, `unique_kind_duplicates` `{kind,
> conflicting_values}`, `email_keyed_signin_enabled` `{identity_providers, sso_domains}`.
> `unique_kind_lockout` is escaped by the `confirm_lockout` QUERY parameter (never a header);
> `unique_kind_lockout_check_failed` is NEVER escaped, and a `-1` count means "could not count",
> never "none". `invalid_invitation_token` is ONE code for an unknown, used, expired, superseded,
> withdrawn or no-longer-invited link: there is no oracle. `invalid_config_value` and
> `identifier_collision` already existed on the wire and are NOT newly registered (so a caller
> reading `details.server_code` for them is unaffected); `invalid_purpose` was already registered.
> `no_email_to_resend` (409, invitation resend) is a swagger-only code and is not in this list.

**`assertion_replayed`** (409; 2026-10-26, UNRELEASED): a workload assertion the issuer has already
seen. Registered in all three languages (Go `ErrCodeAssertionReplayed`, java
`ErrorCode.ASSERTION_REPLAYED`); the SDK retries it for the workload grant only (§4.0.1), and never in
`auth.workloadLogin` (§17.4).

**Customer workload link codes** (issuer ADR-057 § Amendment 2026-12-23; NOT BUILT, UNRELEASED):
`binding_refused` (401), `binding_owner_only` (403), `binding_managers_only` (403) and
`service_account_has_links` (409). Registered in all three languages; meanings and names in §17.6.

**Actor-model codes (R60, R61, R62; UNRELEASED, §14.10):**

| Code | HTTP | Meaning |
| --- | --- | --- |
| `platform_bearer_required` | 401 | `Authorization` did not verify as a platform-class token of the path's realm (a user JWT, key session or SA session as the bearer). Send the platform token in `Authorization` and the person's token in `X-User-Token`. |
| `actor_required` | 403 | The call needs a user or service account and the request carried none. Typed error (R86): Go sentinel `ErrActorRequired` (carried in `RealmError.Cause`; also `ErrCodeActorRequired` and `IsActorRequired(err)`), ts `ActorRequiredError extends RealmError` (also `isActorRequired(e)`), java `ActorRequiredException extends RealmException` (also `RealmException.isActorRequired(t)`), raised for both the SDK's local refusal and this server code, with the hint "This action needs a user or service account. Send its token in X-User-Token." |
| `unpinned_kid` | 401 (local) | A split verifier met a token whose `kid` the partner's share bundle does not pin (§14.4). Raised by the verifier; no typed subclass. |
| `share_load_failed` | local | A split realm's share source could not be read, so no key can be pinned (§14.4, §14.9). Replaces `jwks_fetch_failed` on the split path, which never fetches JWKS. No typed subclass. |
| `share_source_read_only` | local | A rotation was asked of a share source with no write method (the environment source); nothing was sent. Rotate with the CLI, then reload the bundle (§14.5). No typed subclass. |
| `login_grant_removed` | 400 | A bot grant (`api_key`, `user_api_key`, token exchange, `platform_api_key`, the old integration grant) was sent to `/auth/login`. Send it to `/auth/token`. |

**Device-authorization codes (issuer ADR-122, spec `0.66.0`; §15; NOT BUILT, UNRELEASED).** Registered
in ALL THREE taxonomies (Q8, owner 2026-11-02: TS and Java get no device methods, only these codes),
gated by `scripts/taxonomy-parity.py`. Go `ErrCode<Stem>`, ts `"<code>"`, java `ErrorCode.<STEM>`;
initialisms per language (Go `ErrCodeInvalidClientID`, java `INVALID_CLIENT_ID`). Only
`device_approval_not_allowed` gets a typed error (R86: Go raises it locally in the handler set), as Go
sentinel `ErrDeviceApprovalNotAllowed`, ts `DeviceApprovalNotAllowedError`, java
`DeviceApprovalNotAllowedException`. Ships with go `0.73.0` and the next ts/java minor [I: the plan fixes
no ts/java number].

| Code | HTTP | Where | Meaning |
| --- | --- | --- | --- |
| `authorization_pending` | 400 | device-code grant (poll) | Not approved yet, or an approve was refused (the refusal's code is on the request, R-CLI2). Poll again after `interval`. |
| `slow_down` | 400 | device-code grant | Polled sooner than `interval`; the request's interval grew by 5 s (RFC 8628 § 3.5). |
| `access_denied` | 400 | device-code grant | Denied (also after approve, before collection, Q7), or the bot was suspended or deactivated before collection (DQ2), or the approving session was revoked before collection (the approval was withdrawn), or the approval can no longer be honoured (issuer ADR-122 AF-122.4/.6). Terminal; later polls answer the same (AF-122.5). |
| `expired_token` | 400 | device-code grant | Unknown, already collected, or expired: ONE answer for all three. Also: the approving session expired or no longer exists before collection (the approval lapsed, AF-122.4). Terminal; later polls answer the same (AF-122.5). |
| `device_code_attempts_exceeded` | 429 | inspect, approve, deny | 10 wrong codes by this actor in a fixed 15-minute window (Q2). `Retry-After` = seconds left in the window. |
| `subject_suspended` | 409 | approve | The service account is suspended or deactivated (DQ2). The request STAYS pending; unsuspend and approve within the 10 minutes. Approving never reactivates a bot. |
| `device_authorization_not_pending` | 409 | approve | Already approved, denied, collected, failed or expired. |
| `device_authorization_collected` | 409 | deny | The device has collected its tokens; use "Not you? Sign it out" (§15.5). |
| `revoke_existing_sessions_required` | 400 | approve | `revoke_existing_sessions` absent (Q3: stated, never inferred). |
| `invalid_client_id` | 400 | start | `client_id` over 64 characters or not printable (N5). |
| `tenant_not_member` | 400 | approve (self case) | `tenant_id` is not one of the approver's memberships. Named in ADR-122 D4 but missing from its Consequences list; registered here so the hook can branch on it. |
| `device_approval_not_allowed` | 403 (local) | `sdk/go` handler set | The partner's `CanApprove` returned false; no issuer call was made and no code was read, so it is no oracle (§15.3). |

`invalid_subject_ref` (400, approve) and `session_limit_reached` (412) were already registered. A device
`400 invalid_request` (a `device_name` or `subject_hint` over its limit) is not registered; it reaches the
caller as `bad_request` with `details.server_code` (§3.3). The issuer's unknown-or-ineligible answer is the
existing `forbidden` (403, message "no device request you can act on matches this code").

**Emailed sign-in codes and lockout guards** (issuer ADR-123 and ADR-124; five codes, registered in
all three languages, names per language as for the device codes; no typed error). Ships with go
`0.76.0`, ts `0.63.0`, java `0.60.0`, web-admin `0.28.0`.

| Code | HTTP | Where | Meaning |
| --- | --- | --- | --- |
| `acknowledgement_required` | 400 | realm config PATCH | `email_otp_login_enabled: true` without `acknowledge_mailbox_risk: true`. Nothing was written. |
| `email_otp_requires_identifying_email` | 409 | realm config PATCH | The result would have `email_otp_login_enabled` on while `email` is not in `contacts.unique_kinds`. |
| `email_otp_rate_limited` | 429 | `auth.sendLoginCode` (`email`) | This address used the realm's `email_otp.max_per_window` within `email_otp.window_seconds`. Wait `Retry-After` seconds. |
| `last_browser_sign_in` | 409 | config PATCH, identity-provider and source delete/disable | The change would leave the realm with no browser sign-in method. No override. |
| `last_machine_credential` | 409 | API-key and workload-binding revoke | The credential is the one that minted this request's bearer AND the realm's last active one. Mint the replacement first. |

**Passkey codes (issuer ADR-126, spec `0.71.0`; §16; ADDED 2026-11-28, NOT BUILT, UNRELEASED).** The
names and statuses below are the ADR-126 § Error codes table (as of its 2026-11-28 fix pass), checked
against swagger `0.71.0` on 2026-11-28. **Extra fields are SIBLINGS of `code` inside the wire's `error` object** (`error.tenant_id`,
`error.orphan_count`; swagger `components.schemas.Error`: there is no `details` object on the wire); the
SDKs surface them in `RealmError.details`, as every envelope sibling is (§3, `details?`). The SERVER codes are registered in all three taxonomies, gated by
`scripts/taxonomy-parity.py` (Go `ErrCode<Stem>`, ts `"<code>"`, java `ErrorCode.<STEM>`); they are new
on the wire, so registering them moves nothing off `details.server_code`. Typed errors (R86) for exactly
three: `passkey_second_factor_only` (partners must branch on it, §16.12), `passkey_sign_in_disabled`
(the realm's password sign-in is off, so the client falls back to another method, §16.1; added
2026-11-29) and `passkey_already_registered` (the browser SDK also raises it locally) — Go
`ErrPasskeySecondFactorOnly` / `ErrPasskeySignInDisabled` / `ErrPasskeyAlreadyRegistered`, ts
`PasskeySecondFactorOnlyError` / `PasskeySignInDisabledError` / `PasskeyAlreadyRegisteredError`, java
`PasskeySecondFactorOnlyException` / `PasskeySignInDisabledException` /
`PasskeyAlreadyRegisteredException`. Ships with go `0.80.0`, ts
`0.67.0`, java `0.64.0`.

**Amendment 2026-11-29 (ADR-126 round 2).** A fourth typed error: `passkey_wrong_org` (a passkey from
another org presented on a page pinned to an org, ADR-126 D1.7) — Go `ErrPasskeyWrongOrg`, ts
`PasskeyWrongOrgError`, java `PasskeyWrongOrgException`. It is typed because a client must branch on it:
the page stays where it is and offers another passkey or another sign-in method. **Author's choice, not
ruled:** making it typed, and the code name `passkey_wrong_org` itself, are choices of this reconcile (the
owner ruled the behaviour and the copy, not the name); review them with the W4 SDK build. Four more codes
are REGISTERED but not typed (ADR-126 D10, round 3 ruled 2026-11-30): `reason_required` and
`invalid_reason` (the SDK always sends a valid `reason`, so a partner should never see these two),
`delink_method_required` and `delink_method_not_linkable` (the SDK passes `method` through as a free
string and does not check it, so a partner CAN see both: `delink_method_not_linkable` when it passes
`password` or `otp`) (Go `ErrCodeReasonRequired`, `ErrCodeInvalidReason`, `ErrCodeDelinkMethodRequired`, `ErrCodeDelinkMethodNotLinkable`; java
`ErrorCode.REASON_REQUIRED`, `ErrorCode.INVALID_REASON`, `ErrorCode.DELINK_METHOD_REQUIRED`, `ErrorCode.DELINK_METHOD_NOT_LINKABLE`; names follow the
`ErrCode<Camel>` / UPPER_SNAKE rule below), plus Go `ErrCodePasskeyWrongOrg` / java
`ErrorCode.PASSKEY_WRONG_ORG` beside the typed error.

**Amendment 2026-12-03 (owner ruling A).** `tenant_mismatch` is REGISTERED, not typed, in all four taxonomies: Go `ErrCodeTenantMismatch`, ts `"tenant_mismatch"`, java `ErrorCode.TENANT_MISMATCH`, and the `@realm-id/web` `ErrorCode` union. It is the first BFF-only code in the taxonomy: the RealmID BFF answers it on the passkey enrol-options route, the issuer never does. `missing_tenant_id` stays unregistered (the ruling does not reach it). Ships with go `0.82.0`, ts `0.68.0`, java `0.65.0`, web `0.16.0`.

**Registered names, pinned** (the parity regex `ErrCode[A-Za-z]+` admits letters only, so no digits; Go
keeps its `RPID` / `MFA` initialisms): Go `ErrCodePasskeysDisabled`, `ErrCodePasskeyRPIDUnset`,
`ErrCodePasskeyRPIDNotProven`, `ErrCodePasskeyRPIDOrphans`, `ErrCodePasskeyCeremonyInvalid`,
`ErrCodePasskeyVerificationFailed`, `ErrCodePasskeyNeedsFreshSignIn`, `ErrCodePasskeyAlreadyRegistered`,
`ErrCodePasskeyNotForServiceAccounts`, `ErrCodePasskeyAttestationRequired`,
`ErrCodePasskeyAuthenticatorNotAllowed`, `ErrCodePasskeyMetadataUnavailable`,
`ErrCodePasskeyRelatedOriginNotProven`, `ErrCodePasskeyNotFound`, `ErrCodePasskeySecondFactorOnly`,
`ErrCodePasskeySignInDisabled`, `ErrCodeLastMFAFactor`, `ErrCodePasskeyOriginsUnset`,
`ErrCodePasskeyNotOffered` (the last two registered, not typed; dispatcher-attributed amendment,
2026-12-02; implemented in sdk `b67bb16` go, `fbeeef8` ts, `c92c045` java). java `ErrorCode.<CODE IN UPPER_SNAKE>` (`ErrorCode.PASSKEYS_DISABLED`,
`ErrorCode.PASSKEY_RP_ID_UNSET`, … `ErrorCode.LAST_MFA_FACTOR`). ts the code string itself.

| Code | HTTP | Where | Meaning |
| --- | --- | --- | --- |
| `passkeys_disabled` | 403 | every ceremony (login/begin, `grant_type: passkey`, MFA begin and verify, register, enrol begin) | The realm switched passkeys off (R3). Existing passkeys are kept and work again when it is switched back. |
| `passkey_rp_id_unset` | 409 | every ceremony; related-origins PUT and check | The realm has no RP ID yet, so passkeys are inert (Q3). |
| `passkey_rp_id_not_proven` | 400 | realm config PATCH | The RP ID is not one of `GET /platforms/{id}/passkeys/rp-id-candidates`. |
| `passkey_rp_id_orphans` | 409 | realm config PATCH | Changing a non-empty RP ID would orphan `details.orphan_count` active passkeys (wire `error.orphan_count`); re-send with `?confirm_orphans=N` (§16.10). |
| `passkey_ceremony_invalid` | 400 | login, MFA verify, register finish | The ceremony is unknown, expired, already used, or for another purpose. Start a new one; never retry the same credential. |
| `passkey_verification_failed` | 400 | register finish, enrol-scoped MFA verify | The attestation object is malformed, the origin or relying party does not match, or user verification was missing. |
| `passkey_needs_fresh_sign_in` | 409 | register begin, enrol begin, register finish, enrol-scoped MFA verify, `DELETE /auth/passkeys/{id}` | No MFA to step up with and no sign-in in the last 5 minutes (F2, owner-confirmed 2026-11-28), or a session that is not a person's own single-tuple sign-in (a device, API-key, workload or rollout-window session, ADR-126 D1.5). On register finish and the enrol-scoped verify: the identity the passkey would be made from (its seed) is no longer a live binding on the row, because it was delinked since begin (ADR-126 D1.5); nothing is stored and no recovery codes are returned. On DELETE it is answered only for an UNUSABLE passkey (orphaned, switch off, membership suspended) when the person has no OTHER usable MFA factor and signed in more than 5 minutes ago (ADR-126 D4; swagger `DELETE /auth/passkeys/{id}` `409`). Sign in again; never an enrolment screen. |
| `passkey_already_registered` | 409 (also local) | register finish, enrol-scoped MFA verify; browser `InvalidStateError` | This passkey is already registered. Server: the credential id already exists in the REALM (`UNIQUE (realm_id, credential_id)`, ADR-126 error table), which may be under ANOTHER account, so copy must not say "your account". Local: `excludeCredentials` matched one of the caller's own passkeys. One code for both (§16.7). |
| `passkey_not_for_service_accounts` | 403 | every passkey route on a `kind=service` row | Passkeys are for people only. |
| `passkey_attestation_required` | 422 | register finish, enrol-scoped MFA verify | The realm requires attestation and this registration had none, or it did not verify (Q5). |
| `passkey_authenticator_not_allowed` | 422 | register finish, enrol-scoped MFA verify | The authenticator's model is not on the realm's allow-list. |
| `passkey_metadata_unavailable` | 503 | register finish, enrol-scoped MFA verify | Attestation is required and the issuer holds no FIDO metadata yet; it fails closed (decision 5). Retryable. |
| `passkey_related_origin_not_proven` | 400 | related-origins PUT | An origin is not `https://`, its host does not EQUAL a proven candidate host (a subdomain of a candidate is refused), its host is the RP ID or under it, or it would exceed 5 registrable labels (the message names which; ADR-126 D7). |
| `passkey_not_found` | 404 | `PATCH` / `DELETE /auth/passkeys/{id}` | The id is not one of the caller's own passkeys (ADR-126 D1.9); never `403`. |
| `passkey_second_factor_only` | 403 | `POST /auth/login` `grant_type: passkey` (after the assertion verified; no session is created); `POST /auth/token` mint or refresh from an existing passkey session; device approval from one | The passkey's org, named in `details.tenant_id` (wire `error.tenant_id`), holds an `active` or `suspended` domain grant, so a passkey cannot open it alone (R7, §16.12). Sign in with the org's own account, then use the passkey at the MFA step. The login-time refusal was RULED by the owner on 2026-11-29, second round (R7, ADR-126 D1.7). On a page pinned to ANOTHER org the answer is `passkey_wrong_org` instead, which names no org. |
| `passkey_sign_in_disabled` | 403 | `POST /auth/passkeys/login/begin` (no ceremony written), `POST /auth/login` `grant_type: passkey` (before the assertion), and a first-factor mint from an existing passkey session | The realm's password sign-in (`password_login_enabled`) is off, so a passkey is a second factor only there (ADR-126 D1.6). Offer another sign-in method; the passkey still answers the MFA step. No `tenant_id`. Discovery predicts it (`passkey.sign_in: false`, §16.1). |
| `passkey_origins_unset` | 409 | every passkey ceremony, begin and finish (ADR-126 error table: "any ceremony when the realm has an RP ID but no accepted origin"); swagger at issuer `640d577b` documents it on `POST /auth/passkeys/register/begin`, `POST /auth/passkeys/login/begin`, `POST /auth/mfa/passkey/begin`, `POST /auth/mfa/enroll/passkey/begin`, `POST /auth/passkeys/register/finish`, `POST /auth/mfa/verify` (only `method=passkey`), `POST /auth/login` (only `grant_type=passkey`), and, for a write that would leave passkeys on with no accepted origin, `PATCH /platforms/{id}/config`, `PATCH /identity-providers/{id}` and `DELETE /identity-providers/{id}` (swagger `0.71.0`) | The realm has an RP ID but no enabled web origin under it, so no ceremony can run (owner ruling Q-W3c-7, 2026-12-01); an admin adds the origin first. Registered, not typed. |
| `passkey_not_offered` | 409 | `POST /auth/mfa/passkey/begin` | The challenged row has no usable passkey, so none can answer (owner ruling 2026-12-01, Q-W3c-2); the challenge's `methods` would not have listed `passkey`. Registered, not typed. |
| `last_mfa_factor` | 409 | `DELETE /auth/passkeys/{id}` | It is the person's last MFA factor and MFA is required for them (realm `enforced` or the org's `required_for_all`). Add another factor first. New: no issuer code sends it today. |
| `passkey_wrong_org` | 403 | `POST /auth/login` `grant_type: passkey` with a `tenant_id` | The request named an org and the passkey belongs to a different one (ADR-126 D1.7, owner 2026-11-29 round 2). Answered after the assertion verified; no session is created. The error object carries `code` and `message` ONLY: it never names the passkey's org, and an SDK must not add one (no `details.tenant_id`, nothing derived from the credential). It is checked before `passkey_second_factor_only`, so a domain-SSO org's passkey presented on another org's page gets this code. Copy: "This passkey can't be used here. Use another passkey or sign in another way." |
| `tenant_mismatch` | 400 | `POST /auth/mfa/enroll/passkey/options` on the RealmID BFF (`api.realmid.dev`) only; the issuer never sends it | The `tenant_id` sent is not the org of the session (owner ruling A, 2026-12-03: registered in all four taxonomies, go/ts/java and `@realm-id/web`). Registered, not typed. The BFF also states it as `error.server_code`; an SDK older than this registration sees `code: "bad_request"` with `details.server_code: "tenant_mismatch"`. Copy: "This passkey is being set up for a different organization than the one you're signed in to. Switch to that organization and try again." |
| `reason_required` | 400 | `POST /tenants/{id}/users/{uid}/contacts/{contactId}/delink` | The delink was sent with no body or no `reason` (ADR-126 D10; R3-Q1 ruled A, 2026-11-30). The SDK delink methods always send one, so this means an old SDK or a hand-built call. |
| `delink_method_not_linkable` | 400 | delink with `reason: not_this_person` whose `method` is `password` or `otp` | Nothing was revoked, deleted or recorded (ADR-126 D10, OQ-f). Only a provider (IdP) method may be named; a stranger's password goes by the reasoned address edit. Not breaking: `method` is new in this ADR. The code name is the ADR reconcile's choice. |
| `delink_method_required` | 400 | delink with `reason: not_this_person` and no `method` | Nothing was revoked (ADR-126 D10, P1). The SDK delink methods take `method` as a required argument, so this means a hand-built call. The code name is the ADR reconcile's choice (P1 left it to the builder). |
| `invalid_reason` | 400 | delink; `PATCH /tenants/{id}/users/{uid}` with a `reason` | The `reason` is not `not_this_person`, the only value accepted in v1 (ADR-126 D10). |

Existing codes the passkey lanes also answer, NOT new and not re-registered: `401 invalid_credentials`
(every passkey LOGIN failure, including a suspended membership; it stays
`unauthorized` with the server code preserved, as for a wrong password); a failed passkey MFA assertion is
the ordinary wrong-code `401` with the same miss counters; `403 login_confined_to_tenant` (a passkey
session minting into ANY org other than the one its passkey belongs to, ADR-126 D1.4); `404 user_not_found` (admin passkey revoke on
a row outside the tenant); `403 forbidden` (admin passkey revoke by a caller without `users:manage` in
the tenant, ADR-126 D10, P4 ruled 2026-11-30; any caller holding it, a service key included); `403 actor_required` (enrol begin with the platform
token alone outside the first-login "must enrol" state); the public-auth limiter's `429` on all three
begin routes (`login/begin`, `mfa/passkey/begin`, `enroll/passkey/begin`; ADR-126 D3, swagger `0.71.0`).
`webauthn` as a method stays `400 unknown_mfa_method` (and `unsupported_method` on `POST /auth/mfa/enroll`).

**Browser-only passkey codes (`@realm-id/web`, §16.7).** Raised locally from a `DOMException`, never sent
by a server, so they live in `web/packages/core/src/errors.ts` only and NOT in the three server
taxonomies (`scripts/taxonomy-parity.py` checks ts, Go and java only, so a browser-only code added there
would be a code no server sends): `passkey_cancelled`, `passkey_aborted`, `passkey_origin_mismatch`, `passkey_unsupported`,
`passkey_failed` (plus the shared `passkey_already_registered` above).

**Management / generic codes:**

`unauthorized`, `forbidden`, `not_found`, `conflict`, `rate_limited`,
`bad_request`, `network`, `server_error`.

### 3.2 412 envelope sibling extraction

When the server returns a 412 error envelope with siblings (e.g.
`mfa_required` carrying a `mfa_challenge_token`), the SDK populates
`error.details` with the full server-supplied object. Callers branch on
`error.code` and read `error.details.mfa_challenge_token` directly — no
second round trip to fetch context.

**Siblings live at TWO levels and every SDK collects BOTH.** The issuer is a
GoFr service, and GoFr's `createErrorResponse` merges every key an error's
`Response()` map adds into ONE object which it renders under the top-level
`error` field. So an issuer gate payload is **nested inside** `error`:

```json
{"error": {"code": "mfa_required", "message": "…",
           "mfa_challenge_token": "chal-xyz", "methods": ["totp"],
           "reason": "stale_mfa", "max_age_seconds": 300}}
```

while the reference BFF's own step-up envelope (ADR-096 D9) puts the same keys
**beside** `error`. An SDK that reads only one level hands a caller an empty
`details` and a step-up challenge with no token to answer it, so both are swept
into one flat `details` map. **A nested key wins a name collision** — on the
shape carrying both, the inner one belongs to the refusal itself. The envelope's
own three keys (`code`, `message`, `error`) are never copied into `details`.

**A typed accessor reads the step-up challenge (go `0.77.0` · ts `0.64.0` · java `0.61.0`).**
`AuthClient.MintMFAChallenge` / `mintMfaChallenge` returns the challenge on success but, on
`412 mfa_registration_required`, throws an error whose enroll-scoped `mfa_challenge_token` and
`methods` exist only in `details`. Each SDK's error type carries one accessor that returns both,
so a caller (the BFF, a partner) never reads `details` keys by hand: go
`func (e *RealmError) MFAChallenge() (token string, methods []string)`; ts
`RealmError.mfaChallenge(): { mfaChallengeToken: string; methods: string[] }`; java
`RealmException.getMfaChallenge()` returning `AuthClient.MfaChallengeMint(challengeToken, methods)`.
It works for any error (`mfa_registration_required` and `mfa_required` alike). A missing or
mistyped value yields `""` and an empty list, never a panic or a null; non-string `methods`
entries are skipped. A `412 mfa_required` for a service principal carries no token, so the token
is `""`. The middlewares (§10.4 step 4) use this same accessor: one read path.

### 3.3 `details.server_code` — a code the taxonomy does not name

The `code` on `RealmError` is narrowed to the §3.1 taxonomy. A code the server
states that the taxonomy does not name is **preserved, never dropped**: `code`
falls back to the status-derived value and the stated code is written to

```
error.details.server_code
```

**`server_code` is the key in all three SDKs.** It is not `code`: `details`
carries envelope siblings VERBATIM, so `details.code` means "the body literally
stated a top-level `code`" and `details.server_code` means "the SDK preserved a
code its taxonomy does not name". Preservation is put-if-absent — a body that
literally states `server_code` keeps what it sent — and a code the taxonomy DOES
name lands on `code` alone and is never duplicated into `details`.

This is what lets a console branch on a specific remedy the union has not yet
absorbed: ADR-101's `role_owner_only` is a 403 whose `code` is `forbidden` and
whose `details.server_code` is `role_owner_only`.

**A "may arrive" literal (web core, owner ruling 2026-12-12).** A code may be
TYPED on `ErrorCode` without being REGISTERED: the union lets a caller write
`e.code === "mfa_too_many_fails"` with no cast, but the code is deliberately
absent from the known set, so `isKnownErrorCode` and the envelope are
unchanged and nothing is re-classified. `mfa_too_many_fails` (`429`) arrives on
`code` only on the MFA routes that use `classifyKeepingServerCode` (verify,
recovery redeem); everywhere else it stays in `details.server_code` exactly as
before. Registering it (moving it onto `code` everywhere) is a separate,
breaking decision and is not made here. An exhaustive `switch` over
`ErrorCode` with a `never` default needs a case for it.

### 3.4 `@realm-id/web` fills `details` on every non-2xx answer (web `0.16.0`)

The browser SDK's `RealmError` carries the same `details` as the three server
SDKs, built by the same rule: on EVERY non-2xx answer the transport sweeps the
envelope siblings from BOTH levels (inside `error` and beside it) into one flat
`details` map, a nested key wins a name collision, and the envelope's own keys
`code`, `message` and `error` are never copied (§3.2). A code the browser
taxonomy does not name is kept as `details.server_code`, put-if-absent (§3.3).
The parsed body stays on `RealmError.body` as well. `details` is `undefined`
only when the body is not a JSON object or carries no sibling at all.

Before `0.16.0` the generic non-2xx path put the parsed body on `.body` and
left `details` undefined, so a console had to read `body.error.server_code`
by hand. That was a bug against §3 (`details?`) and §16 ("the SDKs surface
them in `RealmError.details`"), not a design choice. `@realm-id/web` takes no
runtime dependency, so the sweep is its own copy of `@realm-id/sdk`'s
`parseErrorEnvelope`, held equal to it by a parity test.

## 4. Authentication surface (`realm.auth.*`)

### 4.0 Two-endpoint auth surface (ADR-051)

The public auth surface is exactly two endpoints:

```text
POST /auth/login   credentials → refresh token (+ access if resolved)
POST /auth/token   refresh token → rotated refresh + access pair
```

`/auth/login` accepts a `grant_type` discriminator. Six values:

| `grant_type`       | Inbound bearer        | Subject minted | Used by SDK for |
| ---                | ---                   | ---            | --- |
| `provider_token`   | platform access JWT   | `user`         | `auth.login({ method: "firebase" \| "google" })` |
| `password`         | platform access JWT   | `user`         | (roadmap — native u/p) |
| `otp`              | platform access JWT   | `user`/`service` | `auth.otpLogin(...)` (ADR-071 §4 renamed from `otp_internal`) |
| `api_key`          | none (raw key in body) | `service`     | (server-only today) |
| `platform_api_key` | none (raw key in body) | `platform`    | the SDK's platform-session bootstrap |
| `urn:ietf:params:oauth:grant-type:token-exchange` | none (workload OIDC JWT in body) | `platform` | the SDK's zero-config workload bootstrap (§4.0.1) |
| `integration_installation` | none (source platform's `platform_api` key in body) | `service` | the brokered cross-realm mint, `realm.integrations.mintToken(...)` (§6.14, ADR-082/083) |

> ⚠️ **UNRELEASED, supersedes this table and steps 1-3 below (one release, R62; see §14).**
> `/auth/login` authenticates PEOPLE only (`provider_token`, `otp`, `password`) and returns the
> refresh token, user and tenants, never `access_token`. Every bot or platform grant in the table
> (`api_key`, `platform_api_key`, token exchange, `user_api_key`) moves to `POST /auth/token`; sent
> to `/auth/login` it is `400 login_grant_removed`. `integration_installation` is on
> `/auth/token` only and carries the install pass in `X-User-Token` with the TARGET realm's
> platform token (R67.2), not the source's key in the body. There is NO SDK fallback to the old
> `/auth/login` behaviour (R71): where steps 1 and 3 say `POST /auth/login`, read `POST /auth/token`.
> Step 2's "platform access token in `Authorization`" stands, and is now the rule for every call
> (§14.10).

Login is a **two-step exchange** internal to the SDK; partners see one
call. The raw API key is **never** sent on user-login traffic. The SDK
keeps a per-handle session manager that:

1. **Platform login** — `POST /auth/login` with body
   `{ grant_type: "platform_api_key", api_key: "rk_live_..." }`.
   Response: `{ status, subject_type: "platform", access_token,
   expires_in }`. The SDK caches the access token.

   **ADR-089: there is NO `refresh_token` in this response.** An SDK
   that *requires* the field fails hard against issuer `v0.68.0`+ on the
   very first call; treat it as absent, and ignore it if a
   pre-`v0.68.0` server still sends one.
2. **User session mint** — `POST /auth/login` with the cached platform
   access token in `Authorization: Bearer ...` and a user grant in the
   body (`grant_type: "provider_token"`, `provider`, `token`). The
   server validates both — the platform token authorizes the *caller*;
   the provider token authenticates the *user*.
3. **Access re-mint** — when the cached platform access token enters
   its 30 s pre-expiry window, the SDK repeats step 1. Concurrent
   callers MUST collapse into a single in-flight login. The window is
   measured on the WALL clock (Go: strip the monotonic reading with
   `Round(0)`), because the issuer judges `exp` on the wall clock: a
   process or VM paused past `exp` must see the token as expired the
   moment it resumes.
4. **Re-mint on refusal** — any call that sent the cached platform
   access token as its bearer and got a GENERIC `401` (the issuer's
   "invalid bearer": expired by the issuer's clock, session revoked, key
   rotated) discards that token,
   re-mints it (step 1, collapsed as in step 3) and retries the call
   ONCE with the new token. GENERIC means the body states the code
   `unauthorized` OR states no code at all: the issuer answers a refused
   bearer in two shapes, `{"error":{"code":"unauthorized","message":"invalid bearer"}}`
   from a handler and the code-less `{"error":{"message":"your session has
   expired, please log in again"}}` from GoFr's auth middleware. It never
   retries twice, never on another stated code (`x_user_token_invalid` is the PERSON's token and a re-mint
   cannot fix it; `platform_bearer_required`, `bff_bearer_realm_mismatch`
   and the rest are deterministic), never when the call carried a bearer
   other than the cached platform token, and never when the refused token
   was minted under 5 s ago (a refusal a fresh token cannot fix must not
   become a mint per call). A caller that sent an already-discarded
   platform token retries with the current one rather than minting again.
   Without this a refused token is reused until its own pre-expiry
   window, up to ~4.5 min of `401`s (sdk DECISIONS 2026-12-14).

   **Amended 2026-12-21 (plan `console-fixes-audit-v2` item 5; ADDED; BUILT 2026-12-21 in go 0.84.0, ts 0.71.0, java 0.67.0, UNRELEASED).**
   Step 4 as written above retries EVERY generic `401`, and the issuer's generic `401` is not only
   "your platform token is no good": `errUnauth` stamps the code `unauthorized` on 49
   different refusals (issuer `internal/httpapi/types.go:132`), among them `"invalid bearer"`
   (`verify.go:105`, the refused platform token) and `"invalid code"` (`auth.go:1692`, a wrong MFA
   code). So a wrong MFA code was a "generic 401", the SDK re-minted and sent the SAME one-use code
   a second time: two misses counted against a person's five-per-session budget for one typed code,
   and two `MFAVerifyFailure` audit rows. Owner ruling 2026-12-21, two rules that replace "any
   generic `401`" above (4a and 4b are both settled; neither is built yet):

   - **4a. Only a platform-token refusal is retried.** The re-mint and the one retry fire only on a
     `401` that says the PLATFORM token itself was refused (expired by the issuer's clock, its
     session revoked, its key rotated). A `401` about the caller's credential, code, challenge,
     refresh token or person token is returned to the caller unchanged, and the cached platform
     token is NOT discarded for it. Every other clause of step 4 stands (never twice, never on a
     non-platform bearer, the 5 s floor, the shared re-mint, the already-discarded token).
     **How the SDK recognises it (owner ruling 2026-12-21, sdk `DECISIONS.md` 2026-12-21 Q1 = A).**
     The issuer gives the refused-platform-token `401` its own code, `invalid_bearer`
     (`{"error":{"code":"invalid_bearer",…}}`), and ships it in the same F2 release as the SDKs that build 4a (release order below); the
     issuer ADR-121 § Amendment 2026-12-21 owns the WIRE (which code, on which gate) and this SPEC owns
     the RETRY RULE; where they disagree on a code, the ADR wins and this section is corrected. The SDK re-mints and retries once only when the `401` states
     the code `invalid_bearer` or states no code at all (the code-less shape kept from step 4). It
     never retries any other `401`, `unauthorized` included, and it never reads or matches the
     message text: `"invalid bearer"` under the code `unauthorized` is NOT a retry signal.
     The code-less clause rests on the 2026-12-14 observation of GoFr's middleware; that response
     shape was not found in the GoFr v1.64.0 module source and remains unverified.

     **Release order (owner ruling 2026-12-21 09:26; the window below ACCEPTED by the owner).** The
     issuer change (`invalid_bearer` on every gate and `GET /me/search`) and the BFF (`api/`) re-pinned
     to the new SDK ship together in ONE F2 release. The SDK is not released through F2: its tags
     (`go/v*`, `ts-v*` with web-admin, `java-v*`) are cut shortly BEFORE that release, and a `go/v*`
     tag is public and immutable the moment it is pushed. That SDK release carries, together: rule 4a,
     rule 4b, the permission words (§6.3) and web-admin `me.search` (§7.5). **The window:** from the
     SDK tag until the F2 release is live, anyone running the new SDK against the live issuer (which
     still answers `unauthorized` and `bff_bearer_*`) gets NO re-mint on a refused platform token; a
     refused token is replaced only by the 30 s pre-expiry re-mint (step 3), exactly as before
     2026-12-14, and `me.search` meets an issuer that has no such route. RealmID's own BFF is not
     exposed, because it is re-pinned only in the F2 release itself.

     **The `/auth/*` escort-gate codes are renamed (owner ruling 2026-12-21 09:26, BREAKING, same
     release).** The issuer's escort gate on `/auth/*` refuses a platform token today with
     `401 bff_bearer_expired` ("platform_token expired") and `401 bff_bearer_invalid` (bad signature,
     audience mismatch, revoked session, other verify failures) (`issuer/internal/httpapi/bff_gate.go:190`,
     `:251`, `:255`, `:259`, `:261`). Both become `401 invalid_bearer`, in the same release as the rest
     of 4a. The escort gate's other refusals keep their codes: `401 bff_bearer_required` (no bearer,
     `bff_gate.go:115`), `401 platform_bearer_required` (`:161`, `:284`), `403 escort_suspended` (`:185`),
     `403 tenant_disabled` (`:188`), `401 bff_bearer_invalid_tenant` (`:195`) and
     `401 bff_bearer_realm_mismatch` (`:257`, `auth.go:953`). No issuer code emits
     `bff_bearer_invalid_role`: its rows in `docs/error-reference.md:89` and the `claude-plugin/` copy
     (`:92`) are stale and are retired in the same release. Every reader in this repo
     switches in that same release. Readers found on 2026-12-21 (`grep` over `go/`, `ts/src`,
     `java/src`, `web/packages`, `docs/`, `claude-plugin/`, `mcp/`, `node_modules` and build output
     excluded):

     | Reader | What changes |
     | --- | --- |
     | go, ts, java SDK code | NONE: no code in any of the three reads `bff_bearer_expired` or `bff_bearer_invalid` (they were never a retry signal, step 4 named only `unauthorized`) |
     | `@realm-id/web` `web/packages/core/src/realm.ts` | NONE by code: it reads no `bff_bearer_*` code; it talks to the BFF, and its sign-out test (`:453`) keys on any `401` status, which a relayed `invalid_bearer` also meets |
     | `docs/error-reference.md:85-86` | the two rows merge into one `invalid_bearer` row ("the platform token was refused; the SDK re-mints and retries once, except on a 4b route"), written WITH the release, not before, because the live issuer still sends the old codes |
     | `claude-plugin/skills/realmid-integration/references/error-reference.md:88-89` | the vendored copy, refreshed from `docs/error-reference.md` |
     | `mcp/src/generated/index.json` | regenerated from the docs |
     | this SPEC | no `bff_bearer_expired` / `bff_bearer_invalid` text existed; `bff_bearer_realm_mismatch` (step 4, §4.0.1) is unchanged |

     **The rename does not make a 4b route retryable.** A route on the 4b list is sent exactly once
     whatever code comes back, `invalid_bearer` included. **Settled by the OWNER (2026-12-21 09:56; sdk `DECISIONS.md` 2026-12-21 Q4 = A):** only
     routes on the 4b list are never resent. An `/auth/*` route NOT on the list (for example
     `POST /auth/mfa/challenge`, `POST /auth/otp/issue`, `GET /auth/sessions`, `POST /auth/logout`) keeps
     ONE retry on `invalid_bearer` like any other platform-bearer call, because `invalid_bearer`
     means the bearer was refused before the handler did anything. This is a behaviour change on the
     escort gate: its `bff_bearer_*` codes were never a retry signal.
   - **4b. A call that carries a one-use secret is never resent.** Whatever the `401` says, the
     routes below are sent exactly once. Each carries something the issuer consumes or counts on use
     (a code, a recovery code, a challenge answer, a passkey ceremony, a refresh token, a reset or
     invitation token, a device approval, a current password), so a resend is a second use, not a
     retry. The list is CLOSED and is matched on method and issuer path (query string ignored,
     `{…}` matching one path segment):

     | Method | Issuer path | What is spent |
     | --- | --- | --- |
     | POST | `/auth/login` | every grant: OTP code, password, passkey assertion, provider token |
     | POST | `/auth/token` | refresh token (rotation, ADR-109), OTP grant, device code, install pass |
     | POST | `/auth/token/partial` | as `/auth/token`, split-signing realm |
     | POST | `/auth/refresh` | refresh token |
     | POST | `/auth/mfa/verify` | MFA code / passkey assertion; a miss counts (5 per session, 10 per membership) |
     | POST | `/auth/mfa/recovery` | recovery code (consumed) |
     | POST | `/auth/otp/verify` | one-time code |
     | POST | `/auth/password/reset` | reset-link token (ADR-111 consume) |
     | POST | `/auth/invitations/accept` | invitation token |
     | POST | `/auth/passkeys/register/finish` | registration ceremony |
     | POST | `/auth/device-authorizations/approve` | device authorization (RFC 8628 approval) |
     | PUT | `/me/password` | current password (a replay of a committed change presents a dead one, `java/.../HttpTransport.java:187-189`) |
     | POST | `/me/contacts/{contact_id}/proof/confirm` | contact-proof code |
     | DELETE | `/auth/mfa` | TOTP code (step-up proof to disable MFA; a miss counts) |
     | POST | `/tenants/{tenantId}/users/{uid}/mfa/confirm` | TOTP code confirming the caller's own enrolment |
     | POST | `/auth/device-authorizations/deny` | device authorization (the refusal ends it) |
     | POST | `/platforms/{id}/signing-keys/split/{kid}/handshake/complete` | signature over the handshake challenge (listed conservatively: whether the challenge is spent was not checked) |
     | POST | `/platforms/{id}/signing-keys/split/downgrade` | `cosig` over the downgrade challenge (listed conservatively, as above) |

     **How "closed" was established (2026-12-21, issuer `docs/swagger.yaml` at issuer HEAD
     `9f3f0dc6`):** every one of the 160 paths and 195 operations was read for request-body
     properties, query and header parameters (188 distinct field names), and each field name was
     judged. Checked and NOT listed, with the reason: `POST /auth/mfa/enroll` and
     `POST /auth/mfa/enroll/passkey/begin` (the `refresh_token` is only the handle to the session;
     the code entry is `/auth/mfa/verify`, swagger `/auth/mfa/enroll` description); `POST /auth/logout`
     (revoking twice changes nothing); `POST /auth/mfa/passkey/begin` (the challenge token is spent at
     `/auth/mfa/verify`, not here); the three inspect routes (`/auth/password/reset/inspect`,
     `/auth/invitations/inspect`, `/auth/device-authorizations/inspect`, read only); routes that SET a
     secret rather than present one (`PUT /tenants/{tid}/users/{uid}/credentials`,
     `PUT /platforms/{id}/messaging/{channel}`, `PATCH /platforms/{id}/config`); the split-key upload
     (`lease_id` is a ticket reused while the lease is held). A new issuer route that takes a one-use
     secret is added here in the same change that adds it to the swagger.

     The platform mint itself (`grant_type: platform_api_key` or the token-exchange grant on
     `/auth/token`) carries no platform bearer, so step 4 never reaches it; listing `/auth/token`
     changes nothing for it.

     The rule applies on EVERY path that implements step 4: go `httpClient.do` (`go/http.go:84-94`)
     and the BFF passthrough `Realm.Do` (`go/passthrough.go:103-113`, where the path is the
     caller's, so the match is on that path, not on a typed method); ts `HttpClient`
     (`ts/src/http.ts:222-229`, `refreshOnRefusal` `:237-253`); java `HttpTransport.exchange`
     (`HttpTransport.java:206-217`). ⚠️ java's existing `Request.noRetry()` (`:468`, `:481`) gates
     only the EOF resend (`:190`), NOT the `401` re-mint at `:206`: 4b is a separate check, and
     reusing the flag without wiring it into `:206` fixes nothing.

     What the caller sees: the `401` exactly as the issuer sent it, body intact. A consequence,
     inferred and accepted with the ruling: if a one-use call really was refused for a stale platform
     token, the person is asked to try again. The issuer judges the platform bearer BEFORE it reads
     the code on `/auth/mfa/verify` (`gateBFFForChallenge`, `auth.go:1647`, precedes
     `VerifyMFAWithGrant`, `:1659`), so that code was not spent, and the next attempt goes out on
     the token re-minted by the 30 s window or by the next non-one-use call.

   **Tests each SDK MUST carry (W1, red first):** a `401 {"code":"unauthorized","message":"invalid code"}`
   on `POST /auth/mfa/verify` reaches the server ONCE and returns that `401`, in go, ts and java,
   and in go's passthrough; the same for one other listed route (`/auth/mfa/recovery`) and a
   code-less `401`; a non-listed platform-bearer call re-mints and retries once on a `401
   invalid_bearer` and on a code-less `401`; and the same call does NOT retry on `401 unauthorized`,
   whatever its message, `"invalid bearer"` included. The 2026-12-14 tests that expect a retry on
   `unauthorized` are rewritten to `invalid_bearer`, not deleted. Each test counts requests at the fake
   server; a test that only inspects the returned error proves nothing about the resend.

**There is no platform refresh step (ADR-089).** A session bootstrapped
from a re-presentable credential — an API key or a workload assertion —
is issued an access token only. The rule: *a session keeps its refresh
token iff the credential that created it cannot be presented again.* A
refresh token here would be a strictly weaker duplicate of a credential
the caller is already holding, and one that outlives revocation of its
source; the two lanes guarding that gap had both silently failed in
production. `POST /auth/token` answers `401 m2m_refresh_withdrawn` for
such a session.

This changes the cost profile, not the security posture: one
`/auth/login` per access-token lifetime (5 min by default) instead of one
`/auth/token`. The same single round trip, with the credential attached.

This is the marketing talking point: API keys never travel over user
login traffic, and a leaked login-route capture cannot be replayed
past the platform access token's TTL.

> **Hard cut from pre-v0.10 SDKs**: the legacy `POST /auth/service-token`
> and `POST /auth/platform-token` endpoints are gone. SDK 0.10+ does
> not call them; older SDKs will fail loudly against an api `v0.7.0`+
> server.

### 4.0.1 Workload identity federation (token-exchange grant, ADR-057)

A partner workload running with an **ambient** cloud identity (a GCP
Cloud Run/GKE/GCE service account or a GitHub Actions workflow) can mint
a short-lived OIDC token on demand and present it **in place of** a
stored API key. The token is a bootstrap credential equivalent to the
API key: it is exchanged once at `POST /auth/token` for the *identical*
`class="platform"` session, and never re-sent on subsequent traffic
(the SDK rides the platform access token exactly as it does for the
API-key path).

This section is the platform's OWN sign-in: a binding with a `platform`
target. A binding can also yield a token for a service account; a
platform's customers use that for their own workloads (§17).

**Wire — the exchange (step 1 substitute for `platform_api_key`;
`/auth/login` refuses this grant with `400 login_grant_removed`, §14.1):**

```text
POST /auth/token
{
  "grant_type":         "urn:ietf:params:oauth:grant-type:token-exchange",
  "subject_token":      "<workload OIDC JWT>",
  "subject_token_type": "urn:ietf:params:oauth:token-type:jwt"
}
→ { status, subject_type: "platform", access_token, expires_in }
```

The response shape is identical to the `platform_api_key` exchange —
including ADR-089's absence of `refresh_token`. Steps 2 (user-session
mint) and 3 (re-mint) are unchanged; a workload re-mints by exchanging a
fresh assertion.

**`platform_id` on the exchange (ADDED 2026-11-20, UNRELEASED).**
The exchange body carries an optional `platform_id`: the id of the platform
whose federation binding the workload authenticates against (the `{id}` the
binding was created under). When it is sent, the issuer considers only that
platform's bindings. A later issuer release makes it required, announced in
advance, so every SDK sends it from the release that implements this
paragraph:

- **Default, zero-config.** The platform-token manager (§4.0) adds
  `platform_id` = the handle's configured `RealmID` to every token-exchange
  body it sends, whichever `CredentialSource` produced the assertion
  (`GoogleWorkloadIdentity`, `GitHubActionsOIDC`, auto-detect or a custom
  source). `RealmID` is already required, so no new configuration is needed.
- **Override.** A `Credential` may carry its own platform id, which wins over
  the default: Go `Credential.PlatformID string`; ts `Credential.platformId?:
  string`; java `Credential.ofWorkloadToken(subjectToken, platformId)` beside
  the existing one-argument form. Empty or absent means "use the default".
- **`platform_api_key` grant.** Unchanged: `platform_id` is sent only with
  the token-exchange grant.
- **Errors.** A `platform_id` that names no platform, or a platform with no
  matching binding, is the same `401` as no matching binding. On a
  `service_account` or `platform_mgmt` target, whose exchange carries a
  platform token, one that names another realm than that token is
  `401 bff_bearer_realm_mismatch`; the default `platform` target reads no
  platform token. Neither is retried, and a refused exchange has used up its
  assertion: a later attempt fetches a fresh one.

**`CredentialSource` (SDK).** The per-handle session manager's credential
is generalized from a fixed API-key string to a `CredentialSource` that
yields a fresh credential at login time:

- `StaticAPIKey(key)` — today's behavior; emits `{ grant_type:
  "platform_api_key", api_key }`. Selected when `APIKey` is configured.
- `GoogleWorkloadIdentity` — fetches an ID token from the GCP metadata
  server.
- `GitHubActionsOIDC` — fetches a token from `ACTIONS_ID_TOKEN_REQUEST_URL`.
- **auto-detect** (the zero-config default when no `APIKey`/explicit
  source is set): probe GCP metadata, then GitHub Actions, in that
  deterministic precedence. Each workload source emits `{ grant_type:
  "...token-exchange", subject_token: <fresh OIDC JWT> }`.

The OIDC token is fetched only on initial login + refresh-death and
cached until ~its `exp`; it is never sent per request. `RealmID` stays
required and continues to power the client-side realm-pin (§4.0, ADR-041)
— it is identity, not a secret.

**Audience.** A zero-config SDK bakes the requested `aud` in, so it is a
single well-known global constant (the RI public API origin), not
per-platform. This is safe because the **tenant boundary is the binding's
claim-allowlist, not `aud`** (see below); `aud` only blocks cross-RP
replay.

**Trust binding (RI-side, no SDK config).** The platform owner registers,
per source, a `federation_binding` describing *where their workload runs*
via `POST /platforms/{id}/federation-bindings` (admin-gated, §6). A
binding pins `issuer` + `audience` + a `match_claims` allowlist (AND
semantics) → mapped role/scope. v1 issuers are RI-known and RI-pinned
(GCP `accounts.google.com`; GitHub `token.actions.githubusercontent.com`)
so the partner never supplies a JWKS URL. A binding **must** constrain at
least the provider's mandatory claim — GCP `sub` (the SA's immutable
numeric `uniqueId`, never the reassignable email); GitHub `repository` —
and the `(issuer, match_claims)` tuple must be unambiguous. **A new GitHub
binding must also pin `repository_id` and `repository_owner_id`** (the
numeric ids from the Actions token, as strings), whatever its target — the
default `platform` target included; creating one without both answers `400`.
Look them up with `gh api repos/OWNER/REPO --jq '.id, .owner.id'`.

**Security / replay.** The issuer verifies the assertion against the
RI-pinned JWKS (RS256, `exp`/`nbf`), enforces `aud` == the binding's
audience, rejects assertions whose `iat` is older than ~5 min (30 s
leeway), and rejects **reuse** via a one-time-use cache keyed on the
assertion's identity (its `jti` when present — GitHub — else a hash of
the raw assertion — GCP Google ID tokens carry no `jti`). The SDK mints a
fresh token at exchange time, so freshness never bites a real caller.
Federation is **additive** — `platform_api_key` is unchanged and not
deprecated — and **issuer-direct** (the exchange hits `auth.realmid.dev`
directly; the BFF is not in the path).

**Replayed-assertion retry (2026-10-26; owner rulings 2 and 3).** A GCP
ID token is deterministic per (service account, audience, `iat`-second):
two instances that start in the same second fetch the byte-identical
token, and the issuer's one-time-use rule (above) accepts only the first.
The issuer therefore answers a replayed assertion with **`409 Conflict`,
error code `assertion_replayed`** (a transient condition, not a credential
rejection; every other federation rejection stays 401). A conforming SDK
MUST, for the platform login of a **workload** credential (the
token-exchange grant) that fails with HTTP 409 **and** code
`assertion_replayed`:

1. wait 1 s, **re-fetch the credential from the credential source** (a
   fetch at least 1 s later yields a different token), and retry the
   login; if that is also replayed, wait 2 s, re-fetch and retry again;
2. make at most **3 attempts in total** (waits of 1 s then 2 s);
3. honour the caller's cancellation/deadline during each wait (Go
   `ctx`, ts `AbortSignal`, java thread interruption): return promptly
   with that cancellation, not after the wait;
4. when the attempts are exhausted, return the LAST `assertion_replayed`
   error unchanged.

It MUST NOT retry a static API-key credential, any other status, or a 409
carrying any other code. The backoff is injectable so tests do not sleep.
The code is registered as Go `ErrCodeAssertionReplayed`, ts
`"assertion_replayed"`, java `ErrorCode.ASSERTION_REPLAYED` (§3.1). The
retry exists so a BFF that scales out never dies at boot on a race it
cannot see; a 401 there is still a definitive rejection.

### 4.1 `login(req)`

Exchanges a provider token for a realm-scoped session. On the wire the
SDK posts to `POST /auth/login` with a `grant_type` discriminator
(ADR-051):

| SDK `method`     | Wire `grant_type`  | Extra body |
| ---              | ---                | --- |
| `"firebase"`     | `"provider_token"` | `provider: "firebase_phone"`, `token: <id token>` |
| `"google"`       | `"provider_token"` | `provider: "google"`, `token: <id token>` |
| `"otp"`          | `"otp"`            | `identifier`, `presented` (use the `auth.otpLogin` helper; ADR-071 §4 renamed the grant from `otp_internal`) |

Request: `{ method, providerToken, origin?, deviceName?, rolePermissions? }`
- `method`: `"firebase" | "google" | "otp"`. `otp` (ADR-071 §4;
  formerly `otp_internal`) is the partner OTP login (see §X), gated
  server-side by `realms.config.otp_login_enabled`. When `method == "otp"`,
  callers should use the typed helper `auth.otpLogin(...)` /
  `Auth.OTPLogin(...)` rather than the generic `login()` — it
  carries the `identifier` + `presented` body shape directly.
  Other methods are roadmap.
- `providerToken`: opaque string from the upstream IdP.
- `origin`: optional override. If unset, the SDK auto-attaches the
  Origin derived from the realm's claimed domain (see §1).
- `deviceName` (ADR-062): optional human-readable label for the device the
  login happens on — a CLI hostname, a browser name. It travels as the
  **`X-Device-Name` header**, never in the body, and **only on the user
  grant**: the platform bootstrap that precedes it is an M2M mint the issuer
  records no device for. The issuer persists it on the created session and
  echoes it back in `listSessions` (§4.6, `device_name`), which is the point —
  a user revoking a session needs to tell their sessions apart. Absent means
  **no header at all**; a present empty value reads server-side as a supplied
  label. All three SDKs send it (Go `LoginRequest.DeviceName`, TS `deviceName`,
  Java `LoginRequest.withDeviceName(...)`).

- `rolePermissions` (wire `role_permissions`, ADR-100 D16): the permissions the
  holder's ROLE confers, in **your** vocabulary, used to narrow a
  user-API-key-derived token's `permissions_cap` claim **per org**. Supply it
  from your own role→permission map; RealmID stores no partner catalog and will
  not resolve it for you (D17).

  **Optional.** Omitted means unnarrowed — the stored cap travels as-is, which is
  exactly the pre-ADR-100 behaviour, so every existing caller keeps working. The
  claim minted is `stored_cap ∩ role_permissions`, and `A ∩ B ⊆ A` for every
  `B`, so a wrong or hostile list can only NARROW, never widen past the stored
  cap. That is what makes a caller-asserted value acceptable at all; it is
  audited as ASSERTED and unverified, the convention `source_org_id` already
  uses.

  Ignored for a token that is not key-derived, and ignored for an **uncapped**
  key, whose claim stays absent whatever you send (D7). **An empty intersection
  is `403`, never an empty claim** (D8). ⚠️ **ADR-105 changed this refusal's
  shape:** the narrowing used to be per-org, so the same key could mint in one
  org and be refused in another and the error named which. A key now has exactly
  one org, so the refusal is **unconditional** — the key IS broken for the only
  org it has — and the error no longer carries a tenant id. There is no "try
  another org" recovery to point at.
  **Sanitizing is split, and the split is deliberate.** The server strips
  control characters and caps the value at **120 characters**
  (`sanitizeDeviceName`); no SDK duplicates the CAP, because that is policy and
  a client-side copy drifts the day either end changes. Each SDK does strip
  what an HTTP header field value cannot carry (C0 controls and DEL), because
  that is a TRANSPORT constraint, not a policy: undici, the JDK client and Go's
  `net/http` all refuse such a value outright, so before this the whole login
  failed with an error naming the network rather than the argument. The stripped
  value is byte-identical to what the server would have stored; a label
  consisting only of control characters sends no header.

The wire response includes a typed `subject_type` ∈ `{user, service,
platform}` (ADR-051 §3). `service` is minted for a **service account**
(ADR-071: a `kind=service` user logging in via a `view_bff`-delivered
OTP, or a raw `api_key` grant) — its session is `class="service"` with
its own refresh-TTL clamp. For user grants the SDK exposes the
high-level fields:

Response: `{ accessToken, refreshToken, expiresIn, refreshExp?, idleTtl?, expiresAt, user, tenants }`
- `tenants`: array of `{ id, role, displayName }` the user belongs to.
- `idleTtl` (wire `idle_ttl`): the realm's **idle-session timeout** as a
  sliding-window **duration** in **unix seconds** (a JSON number), ADR-070 —
  the maximum inactivity before the session is force-logged-out, distinct from
  `refreshExp` (an absolute instant) and from `expiresIn` (the access-token
  lifetime). It is per-realm config (`idle_ttl_seconds`), passed straight
  through with no min-of-N computation, and **sliding**: activity resets the
  clock. Enforced by the interactive-session holder (the BFF session store),
  not by machine-to-machine consumers. **Optional / forward-compatible:** a
  realm with no idle timeout, and any older issuer, omit it; the SDK decodes an
  absent field as `0` (Go/Java) / `undefined` (TS), meaning **no idle timeout**.
- `refreshExp` (wire `refresh_exp`): absolute wall-clock expiry of the
  **refresh token**, in **unix seconds** (a JSON number) — the instant past
  which the refresh token can no longer be rotated. The issuer computes it as
  the minimum of the rolling `refresh_ttl_seconds` ceiling, the ADR-054
  scheduled daily cutoff (when the realm opts in), and the ADR-058 absolute
  user-session cap. Distinct from `expiresIn`, which is the **access token**
  lifetime in seconds. **Optional / forward-compatible:** older issuers omit
  it; the SDK decodes an absent field as `0` (Go/Java) / `undefined` (TS), and
  a consumer that sizes a session from it (e.g. the BFF session store) MUST
  fall back to its own ceiling on the zero/absent value rather than treating
  the session as already expired.
- `tenantChoiceRequired` (wire `tenant_choice_required`) + `tenantChoices`
  (wire `tenant_choices`: `{ tenantId, displayName, isOwner }`), ADR-092
  D5 — the caller holds more than one ACTIVE membership in a realm that
  requires single-tenant membership and must give the extras up. **The
  login SUCCEEDED**: an access token and a refresh token are returned as
  usual, so this is a *reconciliation prompt, not an authentication
  failure* — refusing the login would strand exactly the users the drain
  exists to resolve. Settle it with `me.chooseTenant` (§6.15). `isOwner`
  marks a membership that CANNOT be given up (releasing it would leave the
  org ownerless); do not offer it — the server refuses it regardless.
  **Optional / forward-compatible:** both are omitted unless the realm has
  `single_tenant_membership` on, and decode as `false`/absent (Go, Java)
  or `undefined` (TS) everywhere else.
- If the server replies with a 412 `mfa_required`, the SDK throws
  `RealmError` with `code: "mfa_required"` and
  `details.mfa_challenge_token` set. Caller follows up with `mfaVerify()`.

> Custom claims are **not** accepted on login. The refresh token carries
> identity only. Custom claims belong on the access token (see §4.2).

#### 4.1.1 `login` MINTS. Behaviour change, ADR-102 D10 — read this before upgrading

⚠️ **BREAKING for every consumer.** `login` no longer returns whatever
`/auth/login` happened to give it. Once the tenant is settled it follows up with
a `/auth/token` mint, and the ADR-102 `productRoles` handler (§4.1.2) runs
there. This is a changed entry point, not a new one: a separate `loginAndMint`
would have been non-breaking and would have left the default wrong — every
consumer who never knew to re-mint keeps a role-blind token.

**Two branches, and they are the two branches `/auth/login` already has:**

| login resolved | `login` behaviour |
|---|---|
| **exactly one tenant** | **mints immediately** — runs the handler for that tenant, calls `/auth/token`, returns a fully-minted session in one call, as today |
| **several tenants** (`tenantsRequired`) | **does NOT mint.** Returns the tenant list and the refresh token. Your app presents the choice — your labels, your role names, your decision — and calls the mint step on selection, which runs the handler for the CHOSEN tenant |

⚠️ **`selectTenant` must NOT be used to settle the multi-tenant branch.** It
falls back to `tenants[0]` when nothing is preferred, so wiring the branch
through it would mint for an ARBITRARY tenant and resolve THAT tenant's roles —
a silent wrong answer, not an error. The auto-pick is for a caller that has
already decided; it is not a tenant-selection mechanism.

Unrelated to ADR-092 D5's `tenantChoiceRequired` / `tenantChoices`, which is a
single-tenant-membership RECONCILIATION prompt on a login that already
succeeded. Same words, different mechanism; do not conflate them.

**What moves for you.** The `412 mfa_required` gate now surfaces from `login`
where it previously surfaced from your own `token()` call. Callers that handled
it around `token()` and not around `login()` will see it in a new place.

**The session `login` created is NOT discarded on a mint failure.** It is the
recovery anchor, and every mint-time refusal is recoverable from the one refresh
token you hold:

| refusal at mint | recovery, same refresh token |
|---|---|
| role handler failed for org A | choose org B — handler failures are often tenant-specific |
| `412 mfa_required` | verify, then mint |
| ADR-092 concurrent-session limit | the issuer returns the active-session list and a revocation token; let the user revoke one, then mint |

**Costs, accepted:** one extra issuer round trip per login on the happy path, and
one extra refresh-token ROTATION (the token minted inline by login is
immediately superseded). Both are per-login, not per-request.

#### 4.1.2 The `productRoles` handler (ADR-102 D3/D11)

A caller-supplied resolver, wired at construction:

```
(tenantId, userId) -> string[]
```

Wired per language, following the existing hook precedent in each — Go a
**`Config` field**, TS a field on **`RealmConfig`**, Java a `Realm.Builder`
method.

> **Corrected 2026-09-05.** This paragraph previously said "Go a functional
> option alongside `WithRefreshSink`, TS a field on `TokenManagerOptions`". The
> code has never done that: it is a `Config` field in Go, with a written
> rationale at `go/realmid.go:112-116`, and `RealmConfig` in TS. Root
> `CLAUDE.md`'s "when prose and code disagree, code wins" governs, so the SPEC
> was corrected to match the code rather than the SDKs changed to match the
> SPEC. This matters because `sdk/TODO.md` records "SPEC.md is law", and the two
> rules collide exactly here — see `DECISIONS.md`, 2026-09-05
> (`OnIdentityResolved`).

Four rules:

1. **No handler configured -> the claim is omitted, no error.** §4.1.1 already
   changes `login` for everyone; making the handler mandatory on top would break
   every existing integration for a feature they did not ask for.
2. **Empty or nil -> the claim is omitted**, not `[]`. Absent and empty mean the
   same thing — every token minted before this shipped has no claim, so readers
   must handle absence anyway. This is `scopesFrom`'s rule verbatim.
3. **An ERROR -> the SDK RETRIES, then REFUSES to mint.** Not swallowed, not
   best-effort. Minting anyway would say "this principal has no product roles",
   which is indistinguishable from the truth for a principal who genuinely has
   none — a silent under-grant that surfaces as a 403 storm in YOUR product with
   a `200` in our logs.
   - **3 attempts total** (initial + 2 retries), backoff ~50ms then ~150ms. This
     is the login hot path with a human waiting; the ~200ms ceiling is part of
     the contract, not an implementation detail. Not exponential-unbounded.
   - **Abort immediately if the context is cancelled or past its deadline.** A
     retry loop that outlives its context turns a client timeout into a
     server-side pileup.
   - **Every error is retried; there is no taxonomy** and no sentinel for you to
     wrap. The SDK cannot tell your transient DB error from a permanent one.
   - **The final error is YOURS and says so** — a distinct SDK error wrapping the
     last handler error, never mapped into a `RealmError`. "Your role handler
     failed 3 times" and "RealmID refused your mint" are different incidents and
     must not look alike in your logs.
4. **It runs on EVERY mint, refresh included.** No caching. That freshness is the
   whole point of a handler, and it only holds if nothing caches. Since
   2026-11-14 `customClaims` is filled the same way, by the §10.2 handler on
   every SDK-run mint; the contrast that remains is with a value a client sent,
   which the middleware now refuses (§10.1 step 4).

⚠️ **Side-effect freedom is a CONTRACT, not a suggestion.** Retrying is only
legal because the handler is a pure read. It is called an unspecified number of
times per mint and MUST NOT write, bill, audit, or emit. A partner who logs
"role resolved" inside it will see triple entries and be right to call it a bug.

**Cross-language parity prerequisite.** `session.needsTenantChoice()` /
`session.selectTenant()` and `tenantRef.mfaRequired` existed only in Go. §4.1.1's
multi-tenant branch depends on them, so they ship in TS and Java as part of this
work. A hand-mirrored surface with a hole in it is how that hole survived.

#### 4.1.3 New grants and identifiers

- **`method: "password"`** (ADR-104) — native username/password. Body
  `{ identifier, presented, tenantId?, tenantCode?, onBehalfOfIp? }` (the last
  two are **not released yet**: they come with the Go SDK 0.85.0, and only the
  Go SDK has them on this call). `identifier` may be an email, an
  E.164 phone, or a **username**; it is classified ONCE, never tried as several
  kinds in turn.
  ⚠️ **Usernames are unique per TENANT, not per realm.** A username login needs
  a tenant: `tenantId` if you send it, else the tenant derived from the
  request's subdomain / `Origin`. **Explicit wins**, including when the two
  disagree. Neither yielding one is `400 tenant_required` — a named code, not a
  credential failure, because it is an integration mistake rather than a wrong
  password. The SDK does not guess a tenant and does not fall back to
  `tenants[0]`.
  `kind=service` accounts may not hold a password.
  **The organization's company code** (not released yet; from the Go SDK
  0.85.0). A company code is the short, permanent name of one organization on
  your platform, which a person can type to say which organization they sign in
  to.
  `PasswordLoginRequest.TenantCode`, sent as `tenant_code`: Optional. The
  organization's company code, as typed. Send it instead of `TenantID`, not
  with it. Password sign-in only. Sending both answers `400 ambiguous_tenant`.
  The SDK sends it unchanged; the server ignores letter case and surrounding
  spaces. An unknown code answers `401 invalid_credentials`, the same as a
  wrong password. In Go, read these two names from
  `RealmError.Details["server_code"]`.
  **The end user's address** (not released yet; from the Go SDK 0.85.0).
  `PasswordLoginRequest.OnBehalfOfIP`, sent as the `X-On-Behalf-Of-IP` header:
  Optional. The IP address of the person signing in, as your server determined
  it. Without it, sign-in limits count your server's address. Never copy an
  `X-Forwarded-For` value that the client sent.
  - The server reads the header only on a call made with your platform token.
    The SDK makes this call that way.
  - A value that is not an IP address is ignored on this call. There is no
    error, and your server's address is counted.
  - Over the limit the answer is `429 rate_limited` with a `Retry-After`
    header. In Go, `Code` is `realmid.ErrCodeRateLimited` and `RetryAfter` says
    how long to wait.
  - The SDK sends the address on the sign-in call only, not on the token call
    that follows it.

  An empty `TenantCode` is left out of the body; an empty `OnBehalfOfIP` sends
  no header.

  A sign-in with a company code (Go SDK 0.85.0, not released yet):

  ```go
  package signin

  import (
      "errors"
      "net"
      "net/http"

      realmid "github.com/Realm-ID/sdk/go"
  )

  var (
      ErrWrongDetails = errors.New("wrong company code, username or password")
      ErrTooMany      = errors.New("too many attempts, try again shortly")
  )

  // SignIn signs a person in with the company code, username and password they typed.
  func SignIn(realm *realmid.Realm, r *http.Request, code, username, password string) (*realmid.Session, error) {
      // The address of the connection. Behind a proxy, use the value your own
      // proxy sets instead.
      ip, _, err := net.SplitHostPort(r.RemoteAddr)
      if err != nil {
          return nil, err
      }
      sess, err := realm.Auth.PasswordLogin(r.Context(), realmid.PasswordLoginRequest{
          Identifier:   username,
          Presented:    password,
          TenantCode:   code,
          OnBehalfOfIP: ip,
      })
      var rerr *realmid.RealmError
      switch {
      case err == nil:
          return sess, nil
      case errors.As(err, &rerr) && rerr.Code == realmid.ErrCodeRateLimited:
          return nil, ErrTooMany
      case errors.As(err, &rerr) && rerr.Details["server_code"] == "invalid_credentials":
          return nil, ErrWrongDetails
      default:
          return nil, err
      }
  }
  ```

  An ADMIN-set password answers `403 password_must_change` (code `forbidden`,
  `details.server_code` = `password_must_change`, §3.1); the remedy is the
  `newPassword` resend in §4.1.8, not a reset flow.
- **Phone OTP login** (ADR-103) — `otp.issue` accepts
  `deliveryMode: "sms"`, and `purpose: "login"` now accepts it for principals of
  ANY kind, not only `kind=service`. `view_bff` on a login OTP is still
  `kind=service` only (the PARTNER reads the plaintext there; over SMS the
  SUBJECT does), and `email` on a login OTP is still refused. See §X.1.

#### 4.1.4 Discovery reports the CREDENTIAL methods separately

`realm.providers()` gains `credentialMethods: string[]` — the non-IdP login
methods a realm can complete (`"password"`, `"otp"`).

⚠️ **They cannot ride in `providers`, and this is not a stylistic choice.** That
array is `identity_providers` rows: a closed enum of IdPs, each carrying a
`clientId`. A password is not an IdP and has no client id, so a login screen
driven off `providers` alone can never offer one — which is exactly what
happened to RealmID's own console, whose `password` label and keyboard shortcut
predated any button that could render.

**Advertised only when COMPLETABLE.** `password` appears only when the
deployment has a credential store wired AND the realm's `password_login_enabled`
is set (issuer `v0.131.0`; before it, the knob was not consulted and a realm
with it off advertised a button that answered `400 unknown_method`); `otp` only
when the realm's `otp_login_enabled` is set. Offering a method the deployment
cannot finish is the "coming soon" failure — a user picks it and nothing happens.

**ABSENT means "the server did not say", never "none".** An older issuer omits
the field; do not read absence as "credential login is off" and hide a working
method.

**`passwordPolicy` — the promise a login screen shows (ADR-111 P9; go `0.65.0` ·
ts `0.55.0` · java `0.51.0`, ts/java UNRELEASED).** Discovery gains
`password_policy: { require_verified_email: boolean }`, present EXACTLY when
`credential_methods` contains `password`.

| Language | Field |
|---|---|
| Go | `IdentityProvidersResponse.PasswordPolicy *PasswordPolicy` with `json:"password_policy,omitempty"`; `PasswordPolicy{ RequireVerifiedEmail bool \`json:"require_verified_email"\` }`. A POINTER: `nil` = absent, never `false`. |
| ts (`@realm-id/sdk`) | `password_policy?: { require_verified_email: boolean }` — the ts discovery type keeps the wire's snake_case, as its `credential_methods` does. |
| `@realm-id/web` | `passwordPolicy?: { requireVerifiedEmail: boolean }`, camelCase like its `credentialMethods` — IF this release adds it (not yet decided: it is needed only where a login screen reads discovery through `@realm-id/web`). |

- `require_verified_email: true` → "Your password is set by you, through a link
  sent to your verified email. Administrators never see it."
- `false` → "An administrator may set your first password. If they do, you must
  change it the first time you sign in."
- **ABSENT → show no promise.** Absent means "the server did not say" (an issuer
  older than spec `0.53.0`, or `password` not advertised); it is never `false`.
  A screen that reads absence as `false` makes the weaker promise on the
  server's behalf.

⚠️ **Same trap as `credential_methods` in go `0.53.0`:** a BFF that decodes
discovery into the Go struct and re-serialises it to the browser DELETES any field
the struct lacks, silently. The reference BFF does exactly that, so the field must
exist on the Go type even though no Go code reads it, and a round-trip test
(decode → encode → field still present, and still absent when absent) is the
proof. A pointer is required for the second half: a plain `bool` would encode
`false` for an absent policy and invent a promise.

#### 4.1.4a Discovery reports the PHONE channels (ADR-115 B3a; issuer spec `0.60.0`)

Discovery gains `phone_channels`: an array whose items are `"whatsapp"` or `"sms"`, in that fixed
order, listing only the channels the realm has configured AND that are `operational` right now
(§6.16). Anonymous like the rest of the response: it says which channels exist, never a credential.

| Language | Field |
|---|---|
| Go | `IdentityProvidersResponse.PhoneChannels *[]string` with `json:"phone_channels,omitempty"`. A POINTER TO A SLICE, because `omitempty` on a plain slice drops `[]`, and an absent field and an empty list would become the same thing. `nil` = absent; non-nil and empty = `[]`. Helper `OffersPhoneLogin()`. |
| ts (`@realm-id/sdk`) | `phone_channels?: Array<"whatsapp" \| "sms">`, wire snake_case like `credential_methods`. |

- **ABSENT means an older issuer ("the server did not say")**; `[]` means "this realm has no working
  phone channel". They are different facts: a screen that reads absence as `[]` hides a phone option
  the realm may well have.
- **A login screen offers a phone option only when `credential_methods` contains `otp` AND
  `phone_channels` is present and non-empty.** Absent therefore offers nothing, which is the safe
  direction: against an older issuer there is no channel the SDK can promise.
- Offer exactly the listed channels, each as its own choice. The caller picks the channel and the
  issuer never falls back (§X.1). **Keep "send by SMS instead" visible beside WhatsApp whenever
  `sms` is listed:** WhatsApp can fail to deliver silently after the issuer has accepted the message
  (the recipient is not on WhatsApp, or Meta holds it back), and the `200` cannot tell you that.
- ⚠️ The same BFF trap as `credential_methods` and `password_policy`: a BFF that decodes
  discovery into the SDK struct and re-serialises it DELETES a field the struct lacks. The
  round-trip test covers both halves: a present list survives, and `[]` stays `[]` rather than
  vanishing.

#### 4.1.5 `login` is not the only lane that mints

`passwordLogin` (§4.1.3) and `otpLogin` (§X.4) follow the SAME ADR-102 D10 rule
as `login`: once the tenant is settled they run the handler and mint. A
credential login must not be the one lane that hands back a role-blind token, or
the claim's freshness guarantee holds everywhere except where a partner actually
uses it.

#### 4.1.6 A mint failure hands the SESSION back

**ADR-102 OQ8.** When the post-login mint fails, the session `/auth/login`
already created is NOT discarded and NOT revoked. It rides on a dedicated error
— Go `*LoginMintError`, TS `LoginMintError`, Java `LoginMintException` — because
it is the RECOVERY ANCHOR:

| refusal at mint | recovery, same refresh token |
|---|---|
| the role handler failed for org A | choose org B — failures are often per-org |
| `412 mfa_required` | verify, then mint |
| `412 mfa_registration_required` | enroll a first factor, then mint |
| ADR-092 session limit | the issuer returns the ACTIVE SESSION LIST and a revocation token — a surface that only makes sense while you still hold a usable refresh token |

⚠️ **Returning the session in the return value would not have worked**, and the
reason is idiomatic rather than theoretical: every Go caller writes
`if err != nil { return nil, err }`, and a TS/Java `catch` has no other handle on
it. The anchor has to be ON the error or it is dropped — and the users dropped
are exactly the ones those affordances exist for.

The residual risk (a partner whose role DB is down for every tenant burning
ADR-092 session slots) is bounded by D11's retries and by the sessions' own
expiry, and is the cheaper failure of the two.

#### 4.1.7 The `onIdentityResolved` handler — the seam before the derived claims

A caller-supplied hook, wired at construction on the same object as §4.1.2's
resolver (Go `Config.OnIdentityResolved`, TS `RealmConfig.onIdentityResolved`,
Java `Realm.Builder.onIdentityResolved`), **never on middleware options** — it
must work for direct-client callers, and no middleware file changes in any
language.

It fires after the principal's identity and tenant are known and **before the
derived claims are resolved**, so a relying party may write its own local
mirror and have §4.1.2's `productRoles` resolver and the scopes resolver read
what it just wrote.

> **It is NOT a "pre-mint" hook, and must not be documented as one.** The first
> mint IS `POST /auth/login`, and identity and tenant are only knowable from its
> response. The seam is before the DERIVED-CLAIMS mint. The name reflects the
> guarantee that actually exists.

Rules:

1. **Fires on the login lanes AND on refresh.** All three middlewares require
   `tenant_id` on the refresh route and none has a tenant-choice route, so in a
   BFF deployment the refresh route IS the tenant-choice route; login-only would
   leave that deployment class uncovered.

   **On refresh it is the MIDDLEWARE's seam, and only that.** The refresh-lane
   firing lives in the SDK's refresh-enrichment step, whose only caller is the
   middleware (Go `middleware.go`, TS `middleware.ts`, Java `RealmFilter`). A
   relying party that brokers the refresh itself — its own endpoint calling
   §4.2's `token()` directly, with no middleware in the path — gets NO hook on
   that lane, and no error either: the mint simply carries whatever claims it
   was passed and the hook never runs. Go makes this structural (the enrichment
   is unexported); TS and Java expose it on `AuthClient` as an explicitly
   `@internal` method a caller may invoke, but `token()` alone never does.
   **The login lanes are NOT so restricted** — that firing is inside `login`,
   `otpLogin`, `password`, `mfaVerify` and tenant-choice themselves, so a
   direct client with no middleware still gets it.
2. **Its error refuses the mint, unconditionally. There is no fail-open knob.**
   A relying party expresses fail-open by returning without doing anything. This
   is not a new veto: a failing §4.1.2 resolver already fails the same mints. On
   the login lanes the session rides back on the error rather than being
   discarded, so what fails is the DELIVERY of a session, never an
   authentication — the issuer-side session already exists.
3. **Not retried, and must be idempotent.** This is the whole reason the hook
   exists: §4.1.2's resolver is contractually side-effect-free BECAUSE the SDK
   retries it, so it could never be used for seeding.
4. **No SDK-imposed deadline.** The caller's own context/timeout is the bound.
   The SDK does not bound §4.1.2's resolver either, so bounding only this hook
   would be theatre.
5. **The guarantee is "once per derived-claims resolution", not "once per
   authentication".** It is vacuous on the credential-bootstrapped and token
   exchange lanes, which resolve no derived claims at all — and this document
   says so rather than implying coverage it does not have.

   **That vacuity is TOTAL for the identity, not merely for its first mint.**
   Those lanes are issued no refresh token at all (ADR-089 — the credential is
   simply re-presented), so there is no later derived-claims mint for the hook
   to fire on either. Do not read "vacuous at bootstrap" as "it fires on the
   next mint instead": for a credential-bootstrapped principal the hook never
   fires, for the whole life of that session and of every session the same
   credential re-presents into.

6. **Each lane reports its own flow** (Go `AuthFlow`, ts `AuthFlow`, java `AuthFlow`): `login`, `otp`, `password`,
   `mfa_verify`, `tenant_choice`, recovery (`FlowMFARecovery`, §4.3a), `refresh`, and `passkey` for a
   passkey sign-in (`PasskeyLogin`, §16.3). `passkey` is its own value, not `password` (owner ruling
   2026-12-02; implemented in sdk `b67bb16` go, `fbeeef8` ts, `c92c045` java). A hook that switches only on `FlowPassword`
   / `"password"` does not match a passkey sign-in; one that alerts on sign-in methods adds the case.

Design and the full reasoning: `docs/design/pre-mint-hook.md`.

#### 4.1.8 Change at sign-in — `newPassword` (ADR-104 § Amendment R14-R21; go `0.65.0` · ts `0.55.0` · java `0.51.0`, ts/java UNRELEASED)

A password an administrator handed over is an assertion, not a proof, so the
login that presents it answers `403 password_must_change` (the password was
CORRECT). The holder replaces it IN THE SAME CALL that signs them in: resend the
identical request with `newPassword` added.

| Language | Field | Wire |
|---|---|---|
| Go | `PasswordLoginRequest.NewPassword string` | `new_password`, omitted when empty |
| ts | `passwordLogin({ identifier, presented, tenantId?, newPassword? })` | same |
| Java | `PasswordLoginRequest.newPassword()` (`withNewPassword(String)`) | same |

- **Send it only after `password_must_change`.** `presented` is then the CURRENT
  (temporary) password. An empty `newPassword` is treated as absent and is not
  put on the wire.
- **Input is validated first, never counted by the per-identifier throttle:**
  `400 password_too_short` (< 12 bytes), `password_too_long` (> 1024),
  `password_unchanged` (equal to `presented`). The SDK does NOT pre-validate
  length: the issuer owns the rule, and a client copy is a second list that
  drifts. A UI may check that two typed copies match; that is not a policy.
- `presented` wrong → `401 invalid_credentials`, as without the field; nothing is stored.
- Credential not must-change → `400 password_change_not_required`, decided only
  after `presented` verifies. Nothing changes and no session is created.
- Identifier throttled → `429 login_throttled`; nothing changes.
- **Success is an ordinary login** (§4.1, §4.1.1 minting included): the new
  password is stored, the obligation cleared, EVERY other session of that
  membership revoked, and the holder notified (no link, no code). The sessions
  ended are reported in the result's `revoked_sids` (ADR-104 R-e) and the SDK
  writes each into the SessionStore before returning, like logout (§10.1):
  Go `Session.RevokedSIDs`, ts `session.revokedSids`, Java
  `Session.revokedSids()` (an immutable list, empty when none). MFA gates apply
  unchanged, so `mfa_required` / `mfa_registration_required` may still follow,
  carrying the session as in §4.1.6.
- **A `5xx` may leave the NEW password in force.** The SDK does not retry this
  call. The caller's recovery is to retry with `presented = <the new password>`
  and NO `newPassword`; a retry that resends `newPassword` would answer
  `password_change_not_required` (or `invalid_credentials`) and look like a
  failure of a change that succeeded.
- Ignored on every other `grant_type` (the issuer answers with a `Warning: 299`),
  so the SDK never sends it outside `passwordLogin`.

### 4.2 `token(req)`

Refresh-token rotation, tenant switch, and **custom claims on
the minted access token**. Wire: `POST /auth/token` with the refresh
token presented as `Authorization: Bearer ...` (or in the body as
`refresh_token`).

Request: `{ refreshToken, tenantId, customClaims?, scope?, productRoles?, rolePermissions? }`
- `tenantId`: required for multi-tenant user picks; ignored on service
  refresh tokens (ADR-051). There is no *platform* refresh token to ignore
  it on — ADR-089 withdrew it (§4.0). "Service" here means the ADR-071
  OTP-bootstrapped account, the one `class=service` lane that keeps a
  refresh token.
- `customClaims`: object of extra claims to merge into the minted
  **access token**, subject to a per-realm server-side allowlist. Use
  this to carry app-state fields (e.g. `outlet_ids`) that downstream
  services need to authorize without a database lookup.

  **The values come from the partner's SERVER, never from a browser (owner
  ruling 2026-11-14).** So:
  - On every mint the SDK runs for you (the §10 middleware's refresh and
    MFA-verify routes, the §4.1.1 enrichment re-mint, the §4.2.1 token manager),
    `customClaims` is whatever the §10.2 **`customClaims` handler** returns, and
    nothing else. No handler configured means no custom claims.
  - A direct `auth.token(req)` call is partner SERVER code: the `customClaims`
    it passes are sent as given. If the call omits them and a handler is
    configured, the SDK fills them from the handler. Never copy a value from an
    inbound request body into this field.
  - The SDK never forwards a client-supplied `custom_claims`; the middleware
    refuses one outright (§10.1 steps 2, 4, 5 and 5a). **That refusal is the
    SDK middleware's ALONE** (the issuer does not repeat it). A partner BFF
    that does not use the middleware must never copy a value from a request
    body into `custom_claims`.

  **`SPEC4_2_fill` — the fill is required on the Go direct `Token` call and on
  the `TokenManager`, not only in ts (audit row 1, 2026-11-14).** "Omits" means
  Go `TokenRequest.CustomClaims == nil`, ts `customClaims === undefined`, java
  `null`; an EMPTY non-nil map is a caller's explicit "none" and is sent as
  given. With a handler configured, Go `AuthClient.Token` (and so
  `TokenManager`, which calls it), ts `auth.token()` (and so its
  `TokenManager`) and java `AuthClient.token(...)` (and so its manager) MUST
  fill an omitted `customClaims` from the §10.2 handler. The handler needs the
  subject, which only the mint resolves, so the fill is: mint, read `sub` from
  the minted access token (the unverified reader, rule 2 of `SPEC4_2_claim_fold`
  below), call the handler with `(tenantId, sub)`, and re-mint on the ROTATED
  refresh token when the handler returned a non-empty map. A tokenless-rotation
  response (no refresh token in the first mint, e.g. a service class that does
  not rotate) is returned as minted. An implementation that mints with no custom
  claims where a handler is configured under-grants silently, which §10.2 rule 3
  forbids.

  **`SPEC4_2_rotate_handover` — the fill MUST NOT lose the rotated refresh token
  (audit row 2; owner decision 2026-11-14, applies to go, ts and java alike).**
  The fill is two mints: the first ROTATES the refresh token (the one the caller
  presented is now spent; presenting it again is reuse, and the issuer then
  revokes the whole session, ADR-031), and only then can the handler run. So:
  1. If the handler fails (the §10.2 handler error after its 3 attempts, or the
     key-check error of `SPEC4_2_claim_fold` rule 1), or the second mint is
     refused or fails for any reason (a key the realm allowlist does not hold, a
     5xx, a network error, the caller's cancellation), AFTER the first mint
     returned a rotated refresh token, the SDK MUST NOT return or throw an error
     that drops it. The failure surfaces as the §10.2 handler error type (Go
     `*CustomClaimsError` (a key-check failure is wrapped in it as `Err`; Go has
     no separate key-error type), ts `CustomClaimsError` /
     `CustomClaimKeyError`, java `CustomClaimsException` /
     `CustomClaimKeyException`), or, for a refused or failed second mint, as that
     mint's own error, and in both cases it CARRIES THE ROTATED SESSION: the
     rotated refresh token and the access token the first mint returned (that
     token verifies but lacks the handler's claims).
  2. The carrier is the §4.2 *An error after a hand-over* mechanism, unchanged:
     the error is wrapped in `RefreshHandedOverError` /
     `RefreshHandedOverException` with the rotated token as its held token, the
     original error stays reachable (Go `errors.As` through `Unwrap`, ts
     `cause`, java `getCause()`), and the same redaction applies (the token is a
     live credential). The carrier additionally exposes the first mint's access
     token (Go `AccessToken()`, ts and java `accessToken()`), empty where a
     hand-over hop never had one. The exceptions are the same: a token-level
     error (`refresh_invalid`, any 401) from the FIRST mint carries nothing,
     because nothing was rotated.
  3. `TokenManager` adopts the carried session before it gives up the
     acquisition, exactly as §4.2.1 *Adopting a carried token* says: replace its
     in-memory refresh token, hand it to `refreshSink` and wait, then fail this
     acquisition. The next acquisition presents the rotated token, so a handler
     outage costs one failed acquisition and never a refresh-token reuse. A
     caller of a direct `Token` call presents the carried token on its next
     call, never the one it sent.
  4. A caller MAY use the carried access token to serve the request in flight;
     it is valid and merely lacks the handler's claims, so it MUST NOT be
     cached or treated as the fully claimed session.
  5. The same holds on the middleware's refresh route, where the same re-mint
     runs (`enrichRefreshMint`, §10.1 step 4): a handler or second-mint failure
     after the rotation answers the error AND hands the rotated refresh token to
     the browser exactly as the §10.1 step 4a `503 retry` hand-over does (the
     same `Set-Cookie` in cookie mode, `refresh_token` in the body in body
     mode); the stored step 4a outcome carries it, so a retry within the window
     presents the rotated token, not the spent one. **Rules 1 and 5 name the
     handler and the second mint; `SPEC4_2_carry_all` below widens the set to
     EVERY failure after the rotation and pins the status. Read them together.**

  **`SPEC4_2_carry_all` — every failure after the first mint rotated carries the
  session (dispatcher decision 2026-11-14, owner may overrule; applies to go, ts
  and java alike; supersedes the narrow failure list of rules 1 and 5 above).**
  Why the list had to widen: the three SDKs had each carried a different subset
  (ts: hook, productRoles, scopes, customClaims, second mint; go: the same minus
  the hook; java: customClaims and second mint only; critic row 1, audit-fixes
  wave 2). Any failure that does not carry the rotated token R1 sends the
  browser back with the spent R0 on its next refresh, which is reuse, and the
  issuer revokes the whole session (ADR-031 / ADR-109 D6).
  1. **Carry-all (MUST).** After the first mint of an SDK-run mint (the §4.2
     fill, the §4.2.1 token manager, the §10.1 step 4 refresh route's
     `enrichRefreshMint`) has returned a rotated refresh token, EVERY later
     failure in that same SDK-run mint surfaces as `RefreshHandedOverError` /
     `RefreshHandedOverException` carrying the rotated session (refresh token and
     the first mint's access token, redaction as rule 2). The set is closed under
     "any": the `OnIdentityResolved` hook refusing (§10.2), the `productRoles`
     handler, the `scopes` handler, the `customClaims` handler or its key check
     (`SPEC4_2_claim_fold` rule 1), a `sub` the SDK cannot read from the first
     access token, and the second mint refused or failed with ANY status,
     **including 401** (a token-level error from the SECOND mint carries; the
     "token-level error carries nothing" exception of rule 2 is the FIRST mint
     only, because only there is nothing rotated). Go's and Java's `carriesSession`
     style status exclusions are removed; ts's unconditional carry is the rule.
     *Example.* `R0` presented on the refresh route, the first mint answers
     `A1`/`R1`, the partner's `OnIdentityResolved` hook then returns an error
     refusing this org: the SDK throws the carrier holding `R1`, the middleware
     hands `R1` to the browser (rule 5) and answers per rule 2 below. The next
     refresh presents `R1`, the session lives, and only this org is refused.
     **Relation to the 2026-10-12 ruling** (sdk `DECISIONS.md`, "2026-10-12 (Go
     v0.66.0, ADR-104 R-d)", Amendment item 3): "what the SPA is TOLD is separate
     from what the browser KEEPS, so a hook refusal is still `server_error`
     while the session survives and only that org is refused". This rule applies
     that principle to the refresh route and the direct/manager fill as well; it
     does not contradict it. **The go test assertion "`/token` writes no cookie
     for a hook refusal" (`go/suspended_codes_test.go:322-344`) is SUPERSEDED** by
     this rule: that clause exists only in a test comment and assertion, never in
     the 2026-10-12 ruling text, and it would drop `R1`. Go flips the `/token`
     branch of that test to assert the rotated token IS delivered.
  2. **Status on the refresh route (MUST).** A carried failure on the middleware
     refresh route (§10.1 step 4) answers **`503`** with
     `{ error: { code: "server_error", message: … }, retry: true }`, the rotated
     token delivered per rule 5, and NEVER `401`: the browser SDK treats any
     `401` as a sign-out and discards its storage, which would lose `R1` in body
     mode and show a signed-out user holding a live cookie in cookie mode. Where
     the inner cause is an issuer refusal that carries its own status and code
     (e.g. `400 reserved_claim_key`, `403 user_suspended`, `409
     session_limit_reached`), the middleware relays THAT status and code, as the
     2026-10-12 R2 relay rule says, with the rotated token still delivered. Where
     the cause's status is `401` (a refused second mint, or any other 401), or
     the cause has no issuer status (partner handler or hook error, network,
     unreadable `sub`), the answer is `503`. `escort_suspended` keeps its `503`.
     *Examples.* Handler down after 3 attempts: `503 server_error`, `R1` set.
     Second mint `403 user_suspended`: `403 user_suspended`, `R1` set. Second mint
     `401 refresh_invalid`: `503 server_error`, `R1` set. **Go:** `asRealmError`
     MUST unwrap a `*RefreshHandedOverError` exactly ONE level, as it does for
     `*LoginMintError` (a type check, NOT `errors.As`, so a partner hook's own
     wrapped error never leaks its code to the SPA), so the inner `*RealmError`'s
     code and status are relayed instead of flattening to `401 server_error`.
     ts (`errors.ts` constructor copies code and status) and java (`codeOf` /
     `statusOf`) already keep the inner code; the 401-to-503 mapping is new in all
     three. The carrier's `message`, `String(e)` and JSON stay token-free.
  3. **A waiter for another tenant (MUST).** On the step 4a path, a request
     whose fingerprint (tenant) differs from the stored failed outcome of the
     winner, and whose stored outcome carries a rotated token, answers the
     `503 { error: { code: "server_error", message: "refresh superseded, retry" },
     retry: true }` hand-over of that token (step 4a, loser bullet), NEVER the
     other tenant's handler or hook error, whose message names that tenant. A
     same-fingerprint waiter still receives the winner's outcome, including the
     status and code of rule 2. ts previously relayed every failed outcome to
     every waiter and MUST change; go and java already take this path.
     *Example.* Tab 1 refreshes for tenant `t1`, the `t1` handler fails; tab 2,
     same cookie, asks for `t2`: tab 2 gets `503 refresh superseded, retry` with
     `R1`, and its retry mints for `t2`.
  4. **`@realm-id/web` body mode keeps the newest carried token (MUST; owner
     rulings 37 and 43, 2026-11-15/16; ships in `@realm-id/web` `0.13.1`).**
     Rules 1 to 3 hand the rotated token to the browser in the body of an ERROR
     reply; the browser SDK must not then drop it. The app's
     `requestAdapters.token` body still holds the spent token, so a dropped
     carried token makes the next refresh present the spent one: reuse, and the
     issuer revokes the session.
     - The token manager holds ONE carried refresh token, session-wide (the
       refresh token belongs to the session, not to a tenant). EVERY `/token`
       error reply whose body has a string `refresh_token` (or `refreshToken`)
       replaces it, whatever its status: a `503 retry: true` (the first answer
       or the retry's), a second `503`, and an issuer status rule 2 relays with
       the rotated token (`400`, `403`, `409`). Newest wins.
     - An error reply with no string token leaves it as it was. A failure is
       never what clears it, except one that ends the session (below).
     - While it is held, EVERY `/token` request the manager sends sets it in both
       spellings over the app-built body, as the retry already does: the first
       request of a later refresh too, for any tenant.
     - It is cleared by a successful `/token` answer (the app's `adapters.token`
       persists that answer's token, so the app-built body is current again), by
       adopting a sibling tab's newer result inside the lock (same reason), and
       by sign-out or a lost session (an error the manager treats as ending the
       session, with or without a token in its body).
     - Unchanged: ONE retry inside the lock, and only after a `503 retry: true`;
       a relayed `400`/`403`/`409` is not retried. The second `503` still
       rejects as `server_error`, and a relayed status rejects with its own code;
       both are a failed refresh, not a lost session (`onLost` silent). The
       thrown `RealmError` keeps the response `body`, so an app with its own
       storage can persist `body.refresh_token` from it.
     - Cookie mode needs nothing: the `Set-Cookie` already moved the token.
     - The carried token lives in the memory of the tab that received it
       (dispatcher decision 2026-11-16): it is not written to storage and not
       posted on the multi-tab bus, whose messages carry no refresh token. A
       sibling tab that refreshes before this tab next succeeds presents the
       app's stored token.
     *Vector (web, body mode; prose like the vector below: the `testdata/` sets
     do not cover carry-all).* The app's adapter builds `{ refresh_token: "R0" }`.
     a) `/token` with `R0` answers `503 retry:true` carrying `R1`; the retry
        presents `R1` and answers `503 retry:true` carrying `R2`; `refresh()`
        rejects `server_error` with `body.refresh_token == "R2"`, after exactly
        two requests, `onLost` not called.
     b) The next `refresh()`, for the same or another tenant, presents `R2` in
        both spellings, not `R0`, and answers `200` carrying `R3`.
     c) The refresh after that sends the adapter-built body unchanged (cleared).
     d) Held `R2`, a `503 retry:true` with no token: `R2` is still held and the
        following refresh presents it.
     e) For each of `400 reserved_claim_key`, `403 user_suspended` and `409
        session_limit_reached`: `/token` with `R0` answers that status carrying
        `R1`; `refresh()` rejects with that code after exactly ONE request,
        `onLost` not called; the next `refresh()` presents `R1` in both
        spellings.
     f) The retry after a `503 retry:true` carrying `R1` answers `403
        user_suspended` carrying `R2`: the next `refresh()` presents `R2`.
     g) A `400`/`403`/`409` with no token in its body: nothing is held, or the
        held token is kept; the adapter-built body or the held token is
        presented next.
     Cite as `SPEC4_2_carry_all_web` in test names.

  *Test vector.* A handler that always fails; a refresh token `R0` presented to
  `token({refreshToken: "R0", tenantId: "t1"})` with no `customClaims`.
  1. The issuer rotates: the first mint returns access token `A1` and refresh
     token `R1`. `R0` is now spent.
  2. The handler is called with `("t1", sub-of-A1)`, fails three times (50 ms,
     150 ms backoff).
  3. `token()` returns/throws a `RefreshHandedOverError` whose original is the
     handler error (`errors.As(err, &*CustomClaimsError)` true in Go, `cause
     instanceof CustomClaimsError` in ts, `getCause() instanceof
     CustomClaimsException` in java), with `refreshToken() == "R1"` and
     `accessToken() == "A1"`. `R1` appears nowhere in `message`, `String(e)`,
     `toString()` or JSON.
  4. A `TokenManager` over `R0` set `R1` as its in-memory token and passed `R1`
     to `refreshSink` before failing. When the handler recovers, its next
     acquisition presents `R1`, the issuer rotates it to `R2`, and the session
     is intact. Without this rule the manager presents `R0` again and gets
     `refresh_invalid`: a handler outage became a logout.
  Same vector with the second mint refused (`400 reserved_claim_key` from the
  issuer) instead of the handler failing: the carried original is that
  `RealmError`, the token and the manager's behaviour identical.
  Cite as `SPEC4_2_fill` and `SPEC4_2_rotate_handover` in test names.

  **`SPEC4_2_claim_fold` — reserved names are compared by fold, and keys are
  printable ASCII (owner ruling 2026-11-14).** Normative cases:
  `testdata/claim-fold-vectors/`. `fold(k)` maps ASCII `A`-`Z` to `a`-`z` and
  nothing else. The reserved set is the issuer's `reservedClaims` from
  `v0.151.0`: `iss sub aud iat nbf exp jti azp tenant_id role mfa_at amr
  token_class scope product_roles sid events acr`. **`acr` joins it in this
  release (owner ruling 8, 2026-11-14):** the SDKs read `amr`/`acr` as an MFA
  marker, so `acr` is reserved. The vectors' drift check holds the issuer to
  this set.
  1. **A custom-claim key** is valid only when it is non-empty, every character
     is printable ASCII (`%x20-7E`), and its fold equals the fold of no reserved
     name. The issuer applies this at the allowlist write and at the mint
     (`400 reserved_claim_key` / `400 bad_request`; issuer ADR-097 AF-097.3),
     so a key stored before `v0.151.0` that fails it (`région`) is refused at
     the mint rather than minted into a token every SDK refuses; the SDK applies it to the
     `customClaims` handler's output BEFORE sending and refuses the mint with a
     distinct SDK error naming the key (the handler is yours, so the failure
     is too, as in §4.1.2 rule 3).
  2. **A token** is refused by `verify()` as `malformed` (401) when, among its
     TOP-LEVEL payload keys taken after JSON unescaping, any key is not
     printable ASCII, any two keys have equal folds (exact duplicates
     included), or a key not byte-equal to a reserved name folds to one. Keys
     are read with a duplicate-preserving tokenizer, never from a decoded map.
     The same check runs on the unverified readers (`parseClaimsUnverified`,
     `peekSession`), so one token never reads as two principals. **Go's
     `peekJWTUserFields` (`go/platform_token.go`) is named explicitly, and so is
     `peekJWTIssuer` beside it:** each decodes the unverified payload with
     `encoding/json` into a struct, which binds a key by Unicode simple fold
     (rule 3). Each MUST run `checkClaimFold` on the raw payload first and
     treat a refusal as "no subject" / "no issuer".
     **Exempt:** the ts and java unverified readers (`JSON.parse` and Jackson
     read exact keys, so no fold binds), when their input is an issuer-minted
     token or a bearer that already passed `verify()` (which refuses). Duplicate
     keys resolve last-wins there, the way the verifier would have seen them
     before refusing. They MAY apply the check for consistency (the ts derived-claims reader does); the
     rationale is the mechanism, not the language: a reader that binds by fold
     must check, a reader that matches exact keys of a token this SDK or the
     issuer produced need not.
  3. **Why ASCII fold is enough.** Go's `encoding/json` binds a struct field to
     any key equal under Unicode SIMPLE folding (`encoding/json/fold.go`,
     `foldRune` over `unicode.SimpleFold`), so `ſub` (U+017F) and `toKen_class`
     (U+212A) bind to `sub` and `token_class`. The charset rule refuses every
     non-ASCII key first, and on ASCII text ASCII folding and Unicode simple
     folding are the same relation. A Unicode fold was rejected because Java and
     JavaScript have no primitive identical to `unicode.SimpleFold` (U+0130 is
     the known split), so three hand-rolled tables would drift.
  4. ts and java read exact keys, and their `verify()` applies the same rule so that one token is never two
     different users depending on the language reading it. Their unverified
     readers are governed by the exemption in rule 2.
- `scope` (wire `scope`, ADR-097): **granted authority** — your OWN scope
  strings, minted into the access token's `scope` claim and read back by the
  SDK's enforcement layer (`scopesFrom` / `scopeAllows` / `ScopePolicy`).

  **This is the operand that layer evaluates.** RealmID stores no partner
  catalog and a scope string is opaque to it: shape is validated, meaning never
  is. Supply it from your own role→scope map.

  **A list in every SDK, a single space-delimited string on the wire** (RFC 6749
  §3.3, by reference from RFC 9068 §2.2.3). The SDK joins with `" "` and
  **refuses an entry that could not survive the join** — a space inside one
  entry is not a parse error on the wire, it SPLITS one scope into two and mints
  authority the caller never asked for. The charset is
  `1*( %x21 / %x23-5B / %x5D-7E )`: printable ASCII minus SPACE, `"` and `\`.
  Comparison is case-sensitive and there is no normalization — `Read` and `read`
  are two scopes.

  **Accepted on `/auth/token` only, never on `/auth/login` (§4.1).** The ADR-041
  escort runs on this route for every refresh class, so a confidential backend is
  structurally always in the path and a user cannot reach it to self-assert a
  scope. It also cannot ride in `customClaims`: `scope` is a reserved claim key
  and a collision is refused with `400 reserved_claim_key`.

  **Optional; empty and absent are the same request** — unlike
  `rolePermissions`, an empty scope carries no instruction, because the issuer
  trims and treats `""` as absent. The list is bounded by the realm's
  `user_api_keys.max_permission_strings` / `max_permission_string_len`
  (`400 too_many_scopes`, `400 scope_too_long`, `400 invalid_scope`), and it is
  refused outright on a service-class refresh (`400 scope_not_supported`).

  Where the token is ALSO user-API-key-derived, the claim minted is the
  intersection with `permissions_cap`; see `rolePermissions` below.

- `productRoles` (wire `product_roles`, ADR-102): **the name of the role the
  bearer holds in YOUR system** — for display ("Signed in as: Dispatch"),
  routing, report defaults and your own audit trail.

  Normally you do not set this by hand: configure the §4.1.2 handler and the SDK
  populates it on every mint. The field is here because the mint accepts it.

  ⚠️ **`scope` carries authority; `productRoles` carries a NAME. Do not branch
  AUTHORIZATION on it.** A name is a label, a scope is a grant. Keying
  authorization off the name re-creates exactly the coupling ADR-101 spent four
  migrations removing. Both claims ride the same token and answer different
  questions.

  ⚠️ **Not the `role` claim.** `role` is RealmID's OWN vocabulary and is a
  trusted authorization lookup key on the direct-bearer lane. The two are never
  merged, and `product_roles` reaches no RealmID gate — a test in the issuer
  asserts the claim name appears nowhere in its authorization surface.

  **A list on the wire too**, unlike `scope`: partner role names are not
  constrained to the RFC 6749 §3.3 charset and a legitimate `"Regional Manager"`
  must survive. The element rule is only non-empty, valid UTF-8, no control
  characters — there is no delimiter to break.

  **Bounded by CONSTANTS, not realm config**: at most **16** elements of at most
  **64 bytes** each (`400 too_many_product_roles`, `400 product_role_too_long`,
  `400 invalid_product_role`). Deliberately NOT the
  `user_api_keys.max_permission_strings` knobs, which already govern two
  unrelated things.

  **Absent and empty are the same request.** An empty list mints no claim rather
  than `[]`, matching `scopesFrom`'s fail-closed reading of an absent `scope`.

  **`/auth/token` only, never `/auth/login`** — and that is structural, not
  taste: the handler is `(tenantId, userId) -> roles`, and at the moment login is
  called the caller holds NEITHER input. Login resolves the identity, and on the
  multi-tenant path login is what RETURNS the tenant options. The handler's
  inputs are login's outputs. §4.1.1 is how the SDK closes that gap.

  **Nothing is stored.** Re-resolved per mint; never snapshotted onto the
  session. Reserved, so it cannot be smuggled through `customClaims`
  (`400 reserved_claim_key`).

- `rolePermissions` (wire `role_permissions`, ADR-100 D16): the permissions the
  holder's ROLE confers, in **your** vocabulary, used to narrow a
  user-API-key-derived token's `permissions_cap` claim **per org** — on REFRESH as well as login (D18). Supply it
  from your own role→permission map; RealmID stores no partner catalog and will
  not resolve it for you (D17).

  **Supply it on every mint.** A user-API-key session IS refreshable, so a
  refresh that omits the list comes back WIDER than the token it replaces —
  silently. **Optional.** Omitted means unnarrowed — the stored cap travels as-is, which is
  exactly the pre-ADR-100 behaviour, so every existing caller keeps working. The
  claim minted is `stored_cap ∩ role_permissions`, and `A ∩ B ⊆ A` for every
  `B`, so a wrong or hostile list can only NARROW, never widen past the stored
  cap. That is what makes a caller-asserted value acceptable at all; it is
  audited as ASSERTED and unverified, the convention `source_org_id` already
  uses.

  Ignored for a token that is not key-derived, and ignored for an **uncapped**
  key, whose claim stays absent whatever you send (D7). **An empty intersection
  is `403`, never an empty claim** (D8). ⚠️ **ADR-105 changed this refusal's
  shape:** the narrowing used to be per-org, so the same key could mint in one
  org and be refused in another and the error named which. A key now has exactly
  one org, so the refusal is **unconditional** — the key IS broken for the only
  org it has — and the error no longer carries a tenant id. There is no "try
  another org" recovery to point at.

Response: `{ accessToken, refreshToken, expiresIn, refreshExp?, idleTtl?, tenantId,
role, subjectType }`. `subjectType` ∈ `{user, service, platform}` (ADR-051);
`tenantId` and `role` are user-only. `refreshExp` (wire `refresh_exp`, unix
seconds) is the rotated refresh token's absolute expiry — same semantics and
optionality as §4.1; a rotation carries the recomputed cap forward (anchored
to first login for the ADR-058 absolute bound). `idleTtl` (wire `idle_ttl`)
carries the realm's idle-timeout duration on refresh with the same semantics as
§4.1 (0/absent = no idle timeout); the BFF binds the idle window at session
creation, so refresh preserves it rather than re-arming it.

**Refresh rotation policy (ADR-051):**

- **User refresh** always rotates on `/auth/token` (today's behavior;
  ADR-031 reuse-detection store).
- **Service-account refresh** (ADR-071: `class=service` bootstrapped by a
  one-shot OTP — the only M2M lane that still holds a refresh token after
  ADR-089) rotates **only when the realm opts in**, via one realm-config
  key (PATCHable on `/platforms/{id}/config`):

  | Key                          | Default | Effect when `false`                                                | Effect when `true`                                                                |
  | ---                          | :---:   | ---                                                                | ---                                                                               |
  | `service_refresh_rotates`    | `false` | Service refresh is multi-use until exp; no reuse-detection.        | Single-use; `/auth/token` rotates and runs reuse-detection.                       |

  `platform_refresh_rotates` was **removed** by ADR-089: `class=platform`
  is always credential-bootstrapped, so it has no refresh token left to
  rotate and the knob could only ever decide nothing. `PATCH
  /platforms/{id}/config` now rejects the key with `unknown_config_key`.

  Service refresh TTL reuses `realms.config.refresh_ttl_seconds` (no new
  TTL knob).

**Per-session lock (go `0.64.2`, owner ruling 2026-10-03).** `AuthClient.Token`
(and so the `TokenManager` refresh) takes the same per-session lock as the
middleware's refresh route, with its semantics (§10.1 step 4a): the winner of
`refreshLockKey(RefreshToken)` first looks for a stored outcome, else mints
(bounded at the 10 s mint timeout on a context detached from the caller's
cancellation) and stores its outcome, errors included, before releasing; a loser
waits (50 ms x 60) and adopts it. The outcome fingerprint is the full request
(tenant, custom claims, `RolePermissions`, `ProductRoles`, `Scope`) under a
prefix no middleware outcome shares, so a loser never adopts a token minted for
different claims or for the middleware. **A loser that finds an outcome with a
DIFFERENT fingerprint (including an `mfa-verify` one) never re-presents the spent
token: it RETRIES ONCE MORE, up to 3 hops, on the winner's rotated token**, as an
ordinary winner there (the Go-API form of the middleware's `503 retry` hand-over).
If the hops run out it returns `server_error` (HTTP 503, "refresh superseded,
retry"); the newest token is carried on a typed `*RefreshSupersededError`
(`errors.As`, accessor `RefreshToken()`; ts `RefreshSupersededError`, java
`RefreshSupersededException`, accessor `refreshToken()`), NOT in `Details`, and the error's
`Error()` / formatting / JSON redact it (it is a live credential). A stored ERROR
outcome is returned as that error (after a hand-over, wrapped as § *An error after a
hand-over* below says). **A store error while reading the stored
outcome is `503` `server_error` "session store unavailable" and NEVER a mint**
(not-found and error are different answers; the read runs on a fresh bounded
context, so a cancelled caller cannot turn a found outcome into a miss). The one
residual case: if the OUTCOME STORE itself is down after a successful mint, the
outcome is not recorded and a later presenter of the spent token reaches the
issuer; the SDK logs it and cannot prevent it. Lock failures are as §4.3 (`server_error` 503 "session
store unavailable" / "refresh in progress"; a done context returns its own error;
the issuer is not called; after a hand-over each of these is wrapped as below). The middleware's own mint, the derived-claims re-mint
and the post-login mint call an UNLOCKED inner and never re-take the lock (it is
not re-entrant). An empty `RefreshToken` takes no lock.

**An error after a hand-over carries the newest token (since go `0.75.0` · ts
`0.62.0` · java `0.59.0`; owner rulings Q1 + Q2, 2026-11-04).** Before this rule
only the 3-hop give-up carried a token: an error on hop 1 or 2 dropped the token
the previous hop had been handed, so the caller kept the token it presented —
which a winner had already SPENT — and its next refresh was `refresh_invalid`,
i.e. a logout.

- **Terms.** The *presented* token is the `RefreshToken` the caller passed. The
  *held* token is the one the current hop presents: the presented token on hop 0,
  and after each hand-over the winner's rotated token. A *hand-over* is a hop that
  ends with a `next` token to retry on.
- **The rule (MUST).** When `Token` returns an error and the held token at that
  moment DIFFERS from the presented token (this reading of "after a hand-over" is
  owner-confirmed 2026-11-04), it MUST return that error wrapped in
  the language's `RefreshHandedOverError` (below), carrying the held token —
  **unless the error is token-level**: code `refresh_invalid`, or any HTTP 401
  (the same predicate that decides which stored outcomes are shared across request
  shapes). A token-level error is returned unwrapped and carries nothing, because
  the held token is known dead.
- **Which errors that covers.** Every error a hop after a hand-over can produce:
  a lock-acquire or outcome-read store failure (`503` "session store
  unavailable"), a loser's wait that found no outcome (`503` "refresh in
  progress"), an unreadable stored outcome, the caller's own done context or
  cancellation (Go `ctx.Err()`; java "cancelled before the session lock"), a
  stored or freshly minted shape-specific 4xx (e.g. a `403` for this request's
  tenant), a 5xx, a network failure and a mint timeout. The list is illustrative;
  the rule is "every error except a token-level one".
- **What it does NOT cover.** An error while the held token still equals the
  presented one is returned unchanged: on hop 0 the caller already holds the token
  it sent, and the same is true after a "go round again" on the SAME token (a
  different request's shape-specific stored error, or a non-rotating class whose
  outcome carried no new token). Errors before the lock (an invalid `Scope`) and
  the empty-`RefreshToken` path are unchanged. The 3-hop give-up stays a
  `RefreshSupersededError` / `RefreshSupersededException` and is NEVER wrapped in
  `RefreshHandedOverError`.
- **Why every error, not only the ones that might follow a rotation.** The rule
  does NOT rely on the issuer refusing a 4xx before it writes the rotation (a code
  comment claims that; it is unverified). The held token is never worse than the
  presented one, which is certainly spent once a hand-over has happened; so
  carrying it can only help the caller.
- **The type (MUST, every language).** Go `*RefreshHandedOverError`, ts
  `RefreshHandedOverError`, java `RefreshHandedOverException`. It wraps the
  ORIGINAL error and exposes the held token through `RefreshToken()` (Go) /
  `refreshToken()` (ts, java). The token is a live credential and MUST be redacted
  exactly as `RefreshSupersededError` redacts it: Go keeps it in an unexported
  field, `Error()` returns the original's `Error()`, `Format` prints `Error()` for
  every verb, `GoString` returns `Error()`, and `MarshalJSON` emits only the code,
  message and status of the `*RealmError` in the original's chain (only `message`
  when there is none); ts keeps it in a `#private` field, so it is absent from
  `message`, `String(e)`, `JSON.stringify(e)`, `util.inspect` (including
  `showHidden`) and the stack; java keeps it in a `transient` field absent from
  `getMessage()`, `getDetails()` and `toString()`.
- **Reading the original.** Go: `Unwrap()` returns the original, so
  `errors.As(err, &*RealmError)`, `IsCode` and `errors.Is(err,
  context.Canceled)` match exactly as before; `errors.As(err,
  &*RefreshSupersededError)` does not match it. ts: the type extends `RealmError`,
  `cause` is the original, and `code`, `message`, `httpStatus`, `details` and
  `retryAfterSeconds` are copied from it. java: the type extends `RealmException`,
  `getCause()` is the original, and `getCode()`, `getMessage()`,
  `getHttpStatus()`, `getDetails()` and `getRetryAfter()` are copied from it. When
  the original is not an SDK error (ts: any other thrown value; java: any other
  `RuntimeException`), the wrapper's code is `server_error`, it has no HTTP
  status, and its message is the original's message.
- **Breaking in ts and java (not Go).** For these failures the THROWN TYPE
  changes: a caller's `instanceof X` / `catch (XException e)` for a subclass `X`
  of the base error no longer matches a post-hand-over error. A check on the base
  type (`instanceof RealmError`, `catch (RealmException e)`) or on the code keeps
  matching, because the wrapper extends the base type and copies the code. Each
  language's CHANGELOG entry carries a **Breaking** block saying so.
- **What the caller does.** Present `refreshToken()` on the next call, never the
  token it presented. `TokenManager` does this itself (§4.2.1 *Adopting a carried
  token*).

*Worked example.* A caller presents `R0` for a tenant switch (fingerprint F2)
while another request (F1) refreshes the same session.

1. Hop 0, held `R0`: the F1 winner already rotated `R0` → `R1` and stored its
   outcome. The fingerprints differ, so `Token` is handed over to `R1`. `R0` is
   now spent.
2. Hop 1, held `R1`: `AcquireRefreshLock` fails because the session store is
   down.
3. `Token` returns `503 server_error` "session store unavailable" wrapped in
   `RefreshHandedOverError` with `refreshToken() == "R1"`. Go: `IsCode(err,
   ErrCodeServerError)` is still true. ts/java: `e.code` / `getCode()` is
   `server_error`, `httpStatus` 503, and `cause` / `getCause()` is the original.
4. The caller retries with `R1`, which is live. Before this rule it got the bare
   `503`, retried with the spent `R0`, and received `refresh_invalid`.

Had hop 1 instead returned `401 refresh_invalid` (the session was revoked), the
caller would get that error unwrapped and nothing carried: `R1` is dead too.

**Cite as** `SPEC4_2_handover` (this paragraph) and `SPEC4_2_1_adopt` (§4.2.1
*Adopting a carried token*) in test names, so a parity sweep finds each across
languages.

### 4.2.1 Token manager (long-lived clients)

A convenience wrapper over §4.2 `token()` for **long-lived,
single-identity clients** — desktop apps, sync agents, daemons — that
hold one refresh token and need a continuously-valid access token
without hand-rolling the refresh loop. It is *not* for browser/BFF flows
(those use the middleware in §10) or for the SDK's internal platform
session (§4.0).

**Construction.** The manager is created from a refresh token the client
already holds (obtained out-of-band, e.g. at install/enrollment):

```text
mgr := realm.auth.newTokenManager(refreshToken, { tenantId?, refreshSink? })
accessToken := mgr.accessToken(ctx)   // cached, or refreshed on demand
```

- **Identity / transport.** The manager is created from a configured
  `realm` handle (`realm.auth.newTokenManager(...)`) and rides that
  handle's platform session: each `POST /auth/token` carries the
  **platform access token** in `Authorization: Bearer ...` (minted from
  the handle's API key / workload credential per §4.0) **and** the
  manager's own refresh token in the request body. This matches the
  issuer's BFF gate (§4.2 / ADR-041): the bearer MUST be the platform
  token and the refresh MUST be in the body. (This is unconditional: the
  per-realm `require_bff_login` flag was removed by ADR-088.) The long-lived client's *identity* is its
  refresh token; the platform bearer authorizes the *caller* (the handle).
  The raw API key itself is **never** placed on the wire as a credential —
  it is exchanged once for the platform token (§4.0 defense-in-depth) — so
  a handle embedded in a long-lived client still does not leak the key on
  `/auth/token` traffic.
- **`accessToken(ctx)`** returns a cached access token while it has ≥30s
  of life, otherwise performs one refresh and returns the new one.
- **Single-flight.** Concurrent `accessToken` calls collapse to a single
  in-flight `/auth/token` request. This is mandatory, not an
  optimization: user refresh tokens are one-time-use (ADR-031), so two
  parallel refreshes on the same token would trip reuse-detection and
  kill the session.
- **Proactive refresh.** Implementations SHOULD refresh ~60s before
  expiry so callers never observe an expired access token under steady
  load. Whether this runs on a background goroutine/timer or lazily on
  `accessToken` is language-idiomatic; the observable contract is the
  same.

**`refreshSink` — crash-safe rotation (REQUIRED semantics).** User
refresh tokens rotate on every `/auth/token` (§4.2). A long-lived client
that persists its refresh token across restarts MUST be handed the
rotated token **before** the manager hands back the new access token, so
a crash in the window can never strand the client holding a
consumed-and-rotated refresh:

1. `/auth/token` returns a new `{ accessToken, refreshToken }`.
2. The manager invokes `refreshSink(newRefreshToken)` and **waits for it
   to complete**.
3. **Only if the sink succeeds** does the manager cache the new access
   token and return it. If the sink reports an error, the acquisition
   fails (the caller retries; the persisted refresh is still the last one
   the sink durably stored).

This ordering — *persist-before-return* — is the whole point of the
sink. A best-effort / fire-and-forget sink does **not** satisfy this
contract.

**Terminal failure.** When `/auth/token` returns `refresh_invalid`
(§3.1) — refresh expired, revoked, or reuse-detected — the manager
surfaces a `RealmError{ code: "refresh_invalid" }` and does **not** retry
or fall back to any other credential. This is the signal for the client
to discard its stored refresh token and re-run its enrollment / login
flow. (Contrast §4.0's platform *session* manager, which simply re-mints
from the bootstrap credential whenever its access token expires — it holds
no refresh token to go dead, per ADR-089. The
token manager never re-bootstraps the *user* identity — the user refresh
is the only thing that can mint a user access token, and it is gone — so a
dead refresh is terminal here even though the underlying handle still
holds a live platform session.)

**Adopting a carried token (MUST; since go `0.75.0` · ts `0.62.0` · java
`0.59.0`, owner ruling Q2, 2026-11-04).** When the refresh's §4.2 `token()` call
fails with an error that carries a token — the 3-hop give-up
(`RefreshSupersededError` / `RefreshSupersededException`) **or**
`RefreshHandedOverError` / `RefreshHandedOverException` (§4.2 *An error after a
hand-over*) — and the carried token is non-empty, the manager MUST (1) replace its
in-memory refresh token with the carried one, (2) hand the carried token to
`refreshSink` and wait for it, exactly as after a normal rotation, so a restart
does not present the spent token, then (3) still fail the acquisition: no access
token is cached or returned. Go detects both types with `errors.As`; ts and java
by type. A token-level failure (`refresh_invalid`, any 401) carries nothing and
stays terminal as above.

*When the sink also fails (MUST; owner ruling Q5, 2026-11-04, option A).* The
same rule holds for both carrying types: the caller gets the ORIGINAL error — the
`RefreshSupersededError` / `RefreshHandedOverError` the refresh produced, its code
and HTTP status unchanged and still carrying the token — with the sink's failure
ATTACHED to it, never in its place and never dropped. The in-memory token is
already replaced (step 1) whether or not the sink succeeded.
- Go: returns `fmt.Errorf("%w; realmid token manager: persist rotated refresh
  token: %v", err, serr)` (as `go/token_manager.go` does for the give-up today):
  `errors.As` still finds the carrying type and `IsCode` its code; the sink error
  is in the message only.
- ts: throws the SAME error object it caught, with the value the sink threw set on
  its `persistError` field (type `unknown`; `undefined` whenever the sink was not
  called or succeeded). Both `RefreshSupersededError` and `RefreshHandedOverError`
  declare `persistError`. It does not change `message`, `code`, `httpStatus` or
  `cause`. The manager MUST NOT throw a new `server_error` in its place (the
  pre-ruling ts behaviour, which lost the carried token and the original's type).
- java: rethrows the SAME exception it caught after
  `addSuppressed(sinkException)`, so the caller reads it from `getSuppressed()`;
  `getCode()`, `getHttpStatus()`, `getMessage()` and `getCause()` are unchanged.
  The manager MUST NOT swallow it (the pre-ruling java behaviour, which hid a
  failed save). If the sink threw `InterruptedException`, the thread's interrupt
  status is re-set before rethrowing.

Why: nothing is lost and nothing is hidden. The caller still holds the token it
must present next (the replaced ts error lost it) and can see that the save
failed, so a restart would present a spent token (the java swallow hid that).

### 4.3 `mfaVerify(req)`

Completes an MFA challenge.

Request: `{ challengeToken, code, method? }` — `method` defaults to
`"totp"`. Set `"otp"` (ADR-071 §4; formerly `otp_internal`) to consume
a manager-issued partner OTP as the second factor (see §X); the typed helper
`auth.mfaVerifyOtp(...)` / `Auth.MFAVerifyOTP(...)` wraps this. On
the wire the request body uses `mfa_challenge_token` (not
`challenge_token`) — the SDK serialises it correctly; partners
hitting HTTP directly should match.

Response: same shape as `login()`. UNRELEASED (R51, R62, §14.1): refresh + user + tenants, never
`access_token`; the SDK then mints the access token on `/auth/token`. The same holds for
`redeemRecoveryCode` (§4.3a) and `/auth/invitations/accept`.

**Optional per-session lock for direct callers (go `0.64.2`, owner ruling
2026-10-03, OQ-7 option (a); ts and java implement it from `0.55.0` / `0.51.0`).**
Under issuer ADR-109 Issuer B this call ROTATES the session's refresh token, so
one that races a refresh of the same session is a reuse and revokes the session.
The middleware already serialises them (§10.1 steps 4a/5/5a); a direct call does
not unless told which session it belongs to. `Auth.MFAVerify(MFAVerifyRequest)` / `Auth.MFAVerifyOTP(MFAVerifyOTPRequest)` therefore has an optional
`RefreshToken` field: the session's CURRENT refresh token. When set, the call
takes the same per-session lock as refresh (`refreshLockKey(RefreshToken)`),
waits for it like the middleware MFA-verify route does (50 ms x 60), calls the
issuer, and on success stores the same outcome the middleware stores
(fingerprint `mfa-verify`, `Mint.RefreshToken` = the rotated token) under that
key before releasing, so a refresh waiting behind it is handed the rotated token
instead of re-presenting the spent one. The outcome is stored on a post-verify
MINT FAILURE too: when the issuer rotated but the derived-claims mint failed
(`LoginMintError` carrying a non-empty `Session.RefreshToken`), that rotated token
is stored, because the rotation already happened and a waiting refresh must adopt
it, not re-present the spent token. The same holds for the middleware routes.
It is NEVER sent on the wire. When empty
(first-login MFA has no session; and every pre-0.64.2 caller) no lock is taken.
**Omitting the field leaves a direct caller unprotected** against that race.
**Scope of the protection:** one lock, `refreshLockKey(refreshToken)` in the
`SessionStore`, taken by exactly these entry points: the middleware's refresh
route (§10.1 step 4a), its MFA-verify and recovery routes (steps 5, 5a),
`AuthClient.Token` and the `TokenManager` refresh (§4.2, go `0.64.2`), and a direct
MFA call given `RefreshToken`. It excludes only across replicas that share one
`SessionStore`; a raw HTTP call to the issuer's `/auth/token` or `/auth/mfa/*` is
NOT covered. Pass the newest refresh token you hold: a token a refresh
just rotated keys a lock nothing else uses. The work under the lock is bounded at
the mint timeout (10 s, under the 15 s lock TTL) on a context detached from the
caller's cancellation, like the refresh mint, so a cancelled caller cannot
abandon a rotation the issuer already performed and the lock cannot expire under
the work.
Lock failure is an error and the issuer is NOT called: the session store erroring
returns `server_error` (HTTP 503, "session store unavailable"); the lock still
held after the waits returns `server_error` (HTTP 503, "refresh in progress");
both are retryable. A caller context that ends while waiting returns the
context's own error (fail closed: the issuer is not called). The lock is not re-entrant: the middleware calls the method
WITHOUT `RefreshToken` because it already holds the lock.

### 4.3a `redeemRecoveryCode(req)` — go `0.64.0` · ts `0.55.0` · java `0.51.0`

Completes an MFA challenge with a single-use **recovery (backup) code** in
place of the TOTP code, for a user who has lost their authenticator
(`POST /auth/mfa/recovery`, ADR-077 §2).

Request: `{ challengeToken, code, onBehalfOfIp? }`. On the wire the body is
`{ realm_id, mfa_challenge_token, code }`; the code alone is useless without
the challenge token the MFA gate minted, so this never substitutes for primary
authentication. Go: `Auth.RedeemRecoveryCode(ctx, RedeemRecoveryCodeRequest)`.

Response: same shape as `mfaVerify` plus `reenroll_required` (Go
`Session.ReenrollRequired bool`), which is `true` on a successful redeem: the
code is consumed and the old authenticator is cleared, so the next login drives
ADR-061 enrollment and a fresh code set. The caller should send the user to
re-enroll. Errors map like `mfaVerify`: `401` for an invalid challenge or
code, `429` `mfa_too_many_fails` once the shared lockout counter trips.

**Optional per-session lock for direct callers (go `0.64.2`, owner ruling
2026-10-03, OQ-7 option (a); ts and java implement it from `0.55.0` / `0.51.0`).**
Under issuer ADR-109 Issuer B this call ROTATES the session's refresh token, so
one that races a refresh of the same session is a reuse and revokes the session.
The middleware already serialises them (§10.1 steps 4a/5/5a); a direct call does
not unless told which session it belongs to. `Auth.RedeemRecoveryCode(RedeemRecoveryCodeRequest)` therefore has an optional
`RefreshToken` field: the session's CURRENT refresh token. When set, the call
takes the same per-session lock as refresh (`refreshLockKey(RefreshToken)`),
waits for it like the middleware MFA-verify route does (50 ms x 60), calls the
issuer, and on success stores the same outcome the middleware stores
(fingerprint `mfa-verify`, `Mint.RefreshToken` = the rotated token) under that
key before releasing, so a refresh waiting behind it is handed the rotated token
instead of re-presenting the spent one. The outcome is stored on a post-verify
MINT FAILURE too: when the issuer rotated but the derived-claims mint failed
(`LoginMintError` carrying a non-empty `Session.RefreshToken`), that rotated token
is stored, because the rotation already happened and a waiting refresh must adopt
it, not re-present the spent token. The same holds for the middleware routes.
It is NEVER sent on the wire. When empty
(first-login MFA has no session; and every pre-0.64.2 caller) no lock is taken.
**Omitting the field leaves a direct caller unprotected** against that race.
**Scope of the protection:** one lock, `refreshLockKey(refreshToken)` in the
`SessionStore`, taken by exactly these entry points: the middleware's refresh
route (§10.1 step 4a), its MFA-verify and recovery routes (steps 5, 5a),
`AuthClient.Token` and the `TokenManager` refresh (§4.2, go `0.64.2`), and a direct
MFA call given `RefreshToken`. It excludes only across replicas that share one
`SessionStore`; a raw HTTP call to the issuer's `/auth/token` or `/auth/mfa/*` is
NOT covered. Pass the newest refresh token you hold: a token a refresh
just rotated keys a lock nothing else uses. The work under the lock is bounded at
the mint timeout (10 s, under the 15 s lock TTL) on a context detached from the
caller's cancellation, like the refresh mint, so a cancelled caller cannot
abandon a rotation the issuer already performed and the lock cannot expire under
the work.
Lock failure is an error and the issuer is NOT called: the session store erroring
returns `server_error` (HTTP 503, "session store unavailable"); the lock still
held after the waits returns `server_error` (HTTP 503, "refresh in progress");
both are retryable. A caller context that ends while waiting returns the
context's own error (fail closed: the issuer is not called). The lock is not re-entrant: the middleware calls the method
WITHOUT `RefreshToken` because it already holds the lock.

**Post-verify handling is identical to `mfaVerify`**: the same tenant and
user-id normalisation, and the same ADR-102 D10 product-roles / scopes mint
(§4.1.1), so the returned token is never claim-blind; a mint failure comes back
as `LoginMintError`.

**It has its own flow identifier, `FlowMFARecovery`** (owner ruling
2026-10-02). It is appended after `FlowTenantChoice` in the Go enum and is
**not** a reuse of `FlowMFAVerify`: signing in with a recovery code is
security-relevant and applications alert on it, so a handler switching on
`Flow` (`OnAuthSuccess`, `OnIdentityResolved`) must be able to tell it apart
from an ordinary second factor. ts and java mirror the value (`recovery`
lane).

### 4.3b `@realm-id/web`: `realm.mfa.recover(code)` (ADDED 2026-11-20, UNRELEASED)

The browser counterpart of §4.3a. A person who has lost their second factor
completes a pending MFA challenge with one of their single-use recovery codes,
from the browser, through the application's backend.

- **Signature.** `realm.mfa.recover(code: string): Promise<LoginResponse & { reenrollRequired: boolean }>`,
  beside `realm.mfa.verify`. It completes the challenge `realm.mfa.pending()`
  holds; with none pending it throws `RealmError("mfa_failed", "no challenge pending")`,
  exactly as `mfa.verify` does, and sends nothing.
- **Request.** The canonical body is `{ challengeToken, code }`, taken from the
  pending challenge and the argument. `RequestAdapters` gains
  `mfaRecovery?: (canonical: { challengeToken?: string; code: string }) => unknown`;
  with no adapter the canonical body is sent. The `@realm-id/web-bff-realmid`
  adapter sends `{ mfa_challenge_token, code }`. The call goes through the same
  transport and gates as `mfa.verify`, never through a generic proxy route.
- **Endpoint.** `Endpoints` gains `mfaRecovery`. `DEFAULT_ENDPOINTS.mfaRecovery`
  is `"/mfa/recovery"`, the path §10's middleware mounts when `recoveryPath` is
  set (that route is opt-in; a backend that did not mount it answers `404`,
  surfaced as a `RealmError`). `@realm-id/web-bff-realmid` sets it to the
  reference backend's typed recovery route, `"/api/auth/mfa/recovery"`.
- **Response.** On success the response is handled exactly like `mfa.verify`'s
  (same login-response adaptation, same token and tenant handling, the
  pending challenge cleared), and the result carries `reenrollRequired`, read
  from the backend's `reenroll_required`. It is `true` on a successful redeem:
  the code is spent and the old authenticator is cleared, so the application
  should send the user to enroll a new second factor.
- **Errors.** Mapped like `mfa.verify`: an invalid challenge or code is the
  same error `mfa.verify` raises for a wrong code, and once the shared MFA
  attempt counter trips the call fails like `mfa.verify` does on lockout
  (`429 mfa_too_many_fails`, with its retry delay). A failed recovery attempt
  counts toward that same lock. On failure the pending challenge is kept, so
  the user may retry or fall back to `mfa.verify`.
- **Not a primary credential.** A recovery code is accepted only together with
  the challenge token the MFA gate minted for this sign-in; `recover` never
  starts a sign-in.

### 4.4 `logout(req?)`

Revokes the current refresh token (or any caller-supplied refresh).
Request: `{ refreshToken?, all? }`. Response: `{ status: "ok" }`.

`all: true` (owner ruling 2026-10-01) logs the user out everywhere: the SDK sends
`all: true` on the wire, and the issuer answers with `revoked_sids`. `all` is part
of the logout request in every SDK language (Go `LogoutRequest.All`, ts
`all?: boolean`, Java `LogoutRequest.all`).

From Issuer A the issuer's response also carries `sid` and, for `all: true`,
`revoked_sids`; the SDK revokes each locally (§10.1 step 3a).

### 4.5 `revokeSession(sessionId)`

Server-side revoke of a specific session id.

### 4.6 `listSessions()`

Returns sessions for the current user (the user identified by the
`X-User-Token` the caller carries beside the platform bearer, R60; this is a user-token
operation, not API-key, and a user token as the bearer is `401 platform_bearer_required`).

The response is the issuer's locked paged envelope
`{ items, next_cursor, total }` (`httpapi.pagedSlice`) — **not** a bare
`{sessions: [...]}`, a shape no issuer emits and which the TS client decoded
until `0.40.0`, returning an empty list against every real server. Go and TS
accept the flat shape as a legacy/mock fallback; Java reads the envelope
through `Paginated`.

**All three languages follow `next_cursor`** as of go `0.47.0` / ts `0.40.0` /
java `0.37.0`, each in its own idiom: Go returns
`iter.Seq2[*SessionInfo, error]`, Java returns `Paginated<Session>`, TS returns
`Paginated<SessionInfo>` (an `AsyncIterable` that also exposes `.page(opts)`).
TS returned a bare first-page array through `0.36.0` (the last tag before the change); past the server default of
50 that silently truncated, which is sharper here than on most list surfaces —
a session missing from the list is one the user cannot revoke, and this is the
surface someone uses when they believe they are compromised. The `0.40.0` change
is BREAKING and deliberately so: a compile error with an obvious fix beats the
same call quietly returning a different number of rows.

Neither legacy shape carries a cursor, so a pre-envelope server yields one page
and stops — it cannot put a client in an endless loop.

Each row (`SessionInfo` / `Session`) mirrors the issuer's session DTO:
`{ id, class, created_at, last_seen_at, device_name?, ... }`. Note the
last-used timestamp's wire field is **`last_seen_at`** (unix seconds) —
the SDKs decode it into their last-used accessor (Go
`SessionInfo.LastUsedAt`, Java `Session.lastUsedAt`, TS keeps the raw
`last_seen_at`); there is no `last_used_at` field on this DTO (that
name exists only on the api-key DTO, §6.5). `device_name` is the ADR-062
label supplied at login (§4.1) and is carried by all three SDKs (Go
`SessionInfo.DeviceName`, Java `Session.deviceName()`, TS raw
`device_name`); it is absent on sessions created without one and on every
M2M session. `origin` (the azp / login origin) is carried by Go as
`SessionInfo.Origin` (go `0.62.0`); ts/java parity is not yet built.

### 4.7 `revokeAllSessions(req)`

Revokes **every** session for the current user in one call —
`DELETE /auth/sessions`. Current-user operation: identify the user the
same way `revokeSession` / `listSessions` do — **BFF mode: the platform
token as bearer plus the user's verified access JWT as `X-User-Token`**
(`realm.withUserToken(jwt)`; in Go `WithUserToken(ctx, jwt)`). This is the
ONLY mode: the legacy mode that put the user's own access JWT in the bearer slot
(`userBearer`) is REMOVED (R60, UNRELEASED, `### Breaking`). A `userId` may ride
alongside as `X-On-Behalf-Of-User` for attribution, but **is not an
identity on its own** — issuer v0.66.0 answers `401
x_user_token_required` until the release (R78), then `403 actor_required` — and the SDKs refuse such a call locally rather
than issue one that cannot succeed. A revocation token is rejected
(`insufficient_scope`). Response `{ status: "ok" }`; the SDK returns
void.

### 4.8 `selfEnrollMfa(req)` / 4.9 `disableMfa(req)`

Self-service TOTP MFA for the **current user** (distinct from the
`tenants.users.{enrollMfa,confirmMfa,resetMfa}` in §6.2; from the
issuer release after v0.134.1 `enrollMfa`/`confirmMfa` are SELF-ONLY —
`userId` must be the caller, else `403 forbidden` — and only `resetMfa`
acts on another user).

- **`selfEnrollMfa` takes NO per-session lock (settled 2026-10-03).** It carries a
  refresh token but does not rotate it: the issuer only looks the session up by
  refresh hash (`issuer/internal/authsvc/service.go:1853`, `SelfEnrollMFA` at
  `:1846-1899`; the lookup `issuer/internal/storage/pg/session.go:106-124` is
  read-only) and its response carries no refresh token (`selfEnrollResp`,
  `issuer/internal/httpapi/mfa_self.go`). A spent token is therefore `401
  refresh_invalid`, not a reuse revoke (ADR-109 D6 concerns rotations). Racing a
  rotation can make it fail transiently; retry with the newest token.
- `selfEnrollMfa(req)` → `POST /auth/mfa/enroll` (ADR-061).
  **Refresh-authed**: the request carries the user's `refreshToken` (the
  handle to their login session) + `tenantId` (+ `method?`, defaults
  `"totp"`). The no-actor front door is **first login only** (R77, R84): while the
  session is still in the "must enrol MFA" state from login, before any access
  token was issued (the MFA gate withheld it), the refresh in the body proves
  who it is and the platform token alone passes. A post-login user (e.g.
  switching into an MFA-required tenant) needs `X-User-Token` even with the
  refresh in the body, and the SDK sends it. In BFF mode the platform token is
  the Authorization bearer and the refresh rides the **body** (as for `token`). Returns `{ secret, qrUrl,
  recoveryCodes, mfaChallengeToken, tenantId }` — render the secret/QR
  and recovery codes, then complete enrollment by passing the
  **enroll-scoped** `mfaChallengeToken` to `mfaVerify` (§4.x): a single
  verify confirms the new secret **and** mints tokens. There is **no**
  separate `confirmMfa` step.
  > **Recovery codes are redeemable (§4.3a, go `0.64.0`).** `recoveryCodes`
  > are single-use backup codes: `redeemRecoveryCode` (`POST
  > /auth/mfa/recovery`, ADR-077 §2) consumes one in place of the TOTP
  > step-up and forces re-enrollment. This note said "no redemption
  > endpoint" until 2026-10-02, after the endpoint had shipped.
  Returns `already_enrolled` (409) if a
  confirmed factor already exists (reset/disable first),
  `not_a_member` (403), or `refresh_invalid` (401).
- `disableMfa(req)` → `DELETE /auth/mfa`. Request: platform bearer, the user's
  token in `X-User-Token` (R60) + `code` (step-up). Returns void. `not_enrolled` (400) if MFA isn't active.

> **History:** the JWT-authed self `enrollMfa` + the separate
> `confirmMfa` (`POST /auth/mfa/confirm`) were removed in favour of the
> single refresh-authed `selfEnrollMfa` above (ADR-061). The admin
> `tenants.users.{enrollMfa,confirmMfa,resetMfa}` surface (§6.2) is
> still has a separate confirm. It is SELF-ONLY from the issuer release
> after v0.134.1 (owner ruling 2026-10-14): the enroll response carries the
> TOTP secret and recovery codes, so nobody may enroll another user; an
> admin uses `resetMfa`.

> **Verified on-behalf-of (`X-User-Token`, ADR-056):** the bare
> `X-On-Behalf-Of-User` id is *asserted* — any platform-token holder can
> name any in-realm user. A BFF that holds the user's access JWT SHOULD
> instead forward it as `X-User-Token` **alongside** the platform bearer
> (not replacing it — the platform token stays primary for ADR-041
> defense-in-depth). The issuer then authorizes a **verified** principal
> (signature + realm checked), with role/tenant re-fetched from the store
> so a stale `role` claim is harmless. **Preference + no-downgrade rule:**
> when `X-User-Token` is present the issuer uses it and **ignores** any
> bare `X-On-Behalf-Of-User`; a present-but-invalid `X-User-Token` is
> **rejected** (`x_user_token_invalid`) rather than downgraded to the bare
> id. So a BFF holding a user JWT SHOULD send **only** `X-User-Token`
> (omit the bare id). Browser SDKs never forward it (they reach the BFF
> over the `rsid_` cookie).
>
> **Every server SDK forwards it on the TYPED surface, not just on the
> passthrough** — a partner BFF calling `tenants.list()` on the user's
> behalf must be able to say so without dropping to raw HTTP:
>
> | SDK | How |
> |---|---|
> | Go | `WithUserToken(ctx, accessJWT)` — a context value, so it reaches every typed method and `Realm.Do` alike. Per-call override: `PassthroughOptions.OnBehalfOfUserToken`. |
> | TS | `realm.withUserToken(accessJWT)` → a derived `Realm`. |
> | Java | `realm.withUserToken(accessJWT)` → a derived `Realm`. |
>
> TS and Java have no ambient request context, so they **derive a client**
> instead: the returned handle shares the parent's platform-token cache,
> verifier and JWKS cache (all platform-scoped), and only its transport
> differs. Derivation is required, not stylistic — a settable field on a
> long-lived realm handle would let one request's user leak into the next.
> Deriving per request is cheap. A per-call header (e.g. the `userToken`
> mode on `realm.me.*`, §6.15) still wins over the client-scoped token,
> and an SDK MUST send the header exactly once: header names are
> case-insensitive, so a naive merge of `x-user-token` with
> `X-User-Token` puts two values on the wire and the issuer rejects the
> result. The SDK stores nothing — persistence and refresh of the user
> JWT stay the caller's responsibility.

### 4.10 Password reset links — `auth.inspectPasswordReset` / `auth.consumePasswordReset` (ADR-111; go `0.65.0` · ts `0.55.0` · java `0.51.0`, ts/java UNRELEASED)

The two calls a **reset page** makes. An administrator sends the link with
`tenants.users.sendPasswordReset` (§6.3); the member opens it, and the page sets
the password. The link is

```
<base>/reset-password#token=<43-char base64url>
```

`<base>` is the realm's domain, else `https://<slug>.realmid.dev`, else
`https://app.realmid.dev` (issuer `consoleURLForRealm`). **The token is in the URL
FRAGMENT**, which a browser never sends to a server, so it reaches no access log
and no `Referer`. A page MUST: read it from `location.hash`; remove it from the
address bar with `history.replaceState` before any other request; serve itself
with `Referrer-Policy: no-referrer`; and send the token only in a POST body. The
SDK takes the token as an argument and never reads or builds a URL; parsing the
fragment is the page's job (partner guide § Password reset links).

| Call | Go | ts | Java | Wire | Success |
|---|---|---|---|---|---|
| inspect | `AuthClient.InspectPasswordReset(ctx, token string) (*PasswordResetInspection, error)` | `auth.inspectPasswordReset(token)` | `AuthClient.inspectPasswordReset(String token)` → `PasswordResetInspection` | `POST /auth/password/reset/inspect {token}` | `200 {expires_at}` → `{ ExpiresAt time.Time }` / `{ expires_at: string }` / `PasswordResetInspection(Instant expiresAt)` |
| consume | `AuthClient.ConsumePasswordReset(ctx, token, newPassword string) (*PasswordResetConsumed, error)` | `auth.consumePasswordReset(token, newPassword)` | `AuthClient.consumePasswordReset(String token, String newPassword)` → `PasswordResetConsumed` | `POST /auth/password/reset {token, new_password}` | `200 {status: "password_set", revoked_sids?}` → Go `{ RevokedSIDs []string }` / ts `{ revokedSids: string[] }` / Java `PasswordResetConsumed(List<String> revokedSids)` (ADR-104 R-e: each sid is written to the SessionStore, like logout; empty when the field is absent) |
| set own password | `MeClient.SetPassword(ctx, SetPasswordRequest{MeAuth, CurrentPassword, NewPassword}) (*PasswordSet, error)` | `me.setPassword({ userBearer \| ..., currentPassword?, newPassword })` | `MeClient.setPassword(SetPasswordRequest, MeAuth)` → `PasswordSet` (`SetPasswordRequest.of(newPassword)` for a first set) | `PUT /me/password {current_password?, new_password}` | `200 {status: "updated", revoked_sids?}` → Go `{ Status, RevokedSIDs []string }` / ts `{ status, revokedSids: string[] }` / Java `PasswordSet(String status, List<String> revokedSids)` (ADR-104 R7e/R-e: both /me lanes; each sid written to the SessionStore, like logout) |

- **Envelope tolerance (ts only, allowed).** Both routes answer GoFr's wrapped
  `{"data": …}` (plain-map handlers; `raw(...)` handlers are bare, so read the
  issuer handler before writing a decoder). Go and Java REQUIRE the envelope. The
  ts decoders on the wrapped routes accept BOTH `{"data": …}` and a bare body,
  because `@realm-id/web-admin`'s transport strips the envelope before the SDK
  sees it. This is an accepted divergence in leniency only: it can never turn a
  failure into a success or change a result.

- **Inspect writes nothing.** It exists so a page can show invalid / expired /
  used / superseded BEFORE asking for a password. A `200` is not a reservation:
  the token can still expire or be used before consume.
- **Consume** validates `new_password` as input first (`400 password_too_short` /
  `password_too_long`, no lookup), then claims the token by ONE compare-and-swap —
  two concurrent submissions yield exactly one success and one
  `410 reset_token_used`. On success the password is stored with no must-change,
  EVERY session of that membership is revoked, and the holder is notified.
- **Consume mints NO session.** The page sends the holder to sign in with
  `passwordLogin`, where every MFA and eligibility gate lives. An SDK MUST NOT
  chain a login onto a consume: the SDK does not know the identifier, and a
  silent sign-in would bypass the one path where the gates are.
- **Errors** (§3.1): `reset_token_invalid` (400), `reset_token_expired` /
  `reset_token_used` / `reset_token_superseded` (410), plus the two length codes
  on consume (which arrive as `details.server_code`, §3.1). **Never retried**: a
  consume replayed after a lost response answers `reset_token_used` even though
  the password WAS set. A page that gets `reset_token_used` right after its own
  submit should say "your password may already be set — try signing in", not
  "link invalid".
- **Authentication.** Both routes are anonymous at the issuer: the token IS the
  credential. A platform bearer, if sent, must belong to the token's realm,
  otherwise `reset_token_invalid`. The SDK sends its platform bearer as on every
  `auth.*` call, which pins the call to the configured realm (the ADR-041 pin):
  a link minted in another realm is refused rather than consumed by the wrong
  deployment. There is no `realm_id` in either body.
- **Logging.** The token and `new_password` are secrets: the SDK never logs
  either, and never puts the token in a query string.
- **`@realm-id/web`.** A browser cannot hold a platform bearer, so a browser page
  calls its own backend (RealmID's reference BFF exposes
  `POST /auth/password/reset/inspect` and `POST /auth/password/reset`, same bodies,
  no session cookie read or written). Whether `@realm-id/web` wraps those BFF
  routes in this release is not yet decided; if it does, the names above apply.

## 5. Verifier surface (`realm.verify`)

```ts
const claims = await realm.verify(accessToken /*, { audience? } */);
```

- Algorithm enforced: `RS256`.
- `iss` must start with `${issuerUrl}/${realmId}` (`issuerUrl` defaults to `baseUrl`, §1). A token whose `iss` names
  another realm is `wrong_issuer`. The `wrong_issuer` message names the RECEIVED `iss` only, never the expected one.
  The JWKS is still fetched from `${baseUrl}/{realm}/.well-known/jwks.json`.
- A verifier is always bound to ONE realm: it takes the `realmId`, and the realm segment of `iss` must equal it. Constructing
  a verifier without a `realmId` (missing, empty or whitespace-only) is a configuration error in every language: TS throws on
  `new Verifier` / `createVerifier`, Java throws `IllegalArgumentException`, and Go has no realm-less path (its verifier is
  reached only through `Realm`).
- `aud` must match the realm's auto-discovered audience, or the per-call
  override.
- `exp` / `nbf` checked with leeway (default 30s).
- JWKS fetched per-realm, cached (10m default), unknown-kid forces refetch, at most once per 5s per
  realm, concurrent callers sharing one in-flight fetch and its outcome, success or failure, a failed fetch counting as the attempt (§2;
  go `0.79.0`, ts and java the next release).
- `sub` must be present and non-blank (§5.1).

### 5.1 `sub` is required — a blank subject is refused (owner ruling 2026-10-01)

`verify()` refuses a token whose `sub` claim is **blank**, which means any of:

- absent from the payload;
- JSON `null`;
- not a JSON string (a number, boolean, object or array);
- a string that is empty, or that consists only of ASCII whitespace —
  U+0020, U+0009, U+000A, U+000B, U+000C, U+000D. **This exact set, in all
  three languages.** Do not use the language's own "is blank" helper: Go's
  `strings.TrimSpace` and JS `trim()` strip U+00A0 and Java's `isBlank()` does
  not, so each would draw the line in a different place.

**The refusal:**

| | value |
|---|---|
| `code` | `malformed` (§3.1 verifier code — reused, no new code) |
| `httpStatus` | `401`, set **on the error by `verify()` itself**, as §5.3 does for `token_stale`, so a partner verifying by hand gets the status this section promises |
| middleware response | `401` `{ "error": { "code": "malformed", "message": … } }`, the ordinary §10.1 step 6 verify failure |
| configurable? | **No.** No `Config` field, no `VerifyOptions` field, no middleware option, no per-realm knob |

**Why `malformed` and not a new code.** The taxonomy has no per-claim codes;
a missing `iss` is already `malformed`, and a missing
`sub` is the same kind of defect. A new code would be one more case every
partner `switch` has to learn, for a refusal whose remedy is identical (there
is none — no caller can fix a token by retrying), and `scripts/taxonomy-parity.py`
would gain a symbol in three languages for no branch anyone would write.

**Where the check sits — after the cryptography, before the caches.** It runs
once signature, `iss`, `aud`, `exp` and `nbf` have all passed, and **before**
the ADR-041 revocation-cache check and the §5.3 authority check. So:

- an expired token with a blank `sub` reports `expired`, not `malformed` — a
  token that is not trustworthy reports why it is not trustworthy first;
- neither cache is ever consulted with an empty key;
- the §5.3 check can no longer be skipped by sending no subject. That skip is
  the defect this section closes: go `verifier.go:192`, ts `verifier.ts:162`
  and java `Verifier.java:226` each guard the authority check with "sub is
  non-empty", so a blank-`sub` token walked past demotion. The guard becomes
  unreachable; an implementation may keep it as defence in depth.

**The value is used verbatim.** A non-blank `sub` with surrounding whitespace
(`" u1 "`) is accepted and returned unchanged — trimming it would change the
§5.3 cache key.

**Scope.** Every caller of `verify()`: the middleware's bearer fall-through,
the middleware's post-refresh decode, and a partner calling `verify()` by hand.
It does **not** apply to unverified peeks (go `claims_unverified.go` and its
ts/java counterparts), which are not verifiers and refuse nothing.

**Nothing the issuer mints is affected.** Every issuer mint path sets a
non-empty `sub` (checked in issuer source, 2026-10-01), so the only tokens this
refuses are ones the issuer did not mint in that shape.

**Test vectors** — every language, every row:

| `sub` in the payload | result |
|---|---|
| absent | `malformed`, 401 |
| `null` | `malformed`, 401 |
| `""` | `malformed`, 401 |
| `" "` | `malformed`, 401 |
| `"\t\n"` | `malformed`, 401 |
| `42` (a number) | `malformed`. ts/java: 401 on the error. Go: refused by the claims decode before the cryptographic checks; the error carries 401 from go `0.79.0` (earlier go: no status, the middleware still answers 401), §3.1 |
| `""`, with an `AuthorityCache` configured | `malformed`, 401; `staleSince` is **never called** |
| `""`, and the token is expired | `expired` |
| `" u1 "` | accepted; `sub` is `" u1 "` |
| `" "` (NBSP only) | accepted — outside the ASCII set above |

### 5.1.1 Only an ACCESS token verifies — `typ` and `events` (fix, v0.63.0)

`verify()` refuses a token as **`malformed`** (401 through the middleware,
step 6) when either holds:

1. **Its JOSE header `typ` is absent, not a string, or — after ASCII
   lower-casing, with no trimming — anything other than `jwt`, `at+jwt` or
   `application/at+jwt`.** This is exactly the issuer's own `LocalVerifier`
   allowlist (ADR-109 D9), so the SDK and the issuer can never disagree about
   which access tokens exist.
   Checked right after the `alg` check and **before** the `kid` lookup, so a
   wrongly typed token never triggers a JWKS fetch. Message:
   `unexpected token type: <typ>` (`<absent>` when missing).
2. **Its payload carries an `events` member** — any value, including `null` and
   `{}`. Checked after the signature verifies and the claims decode, beside the
   §5.1 `sub` check and **before** both caches (ADR-041 `Revocation`, ADR-107
   `AuthorityCache`). Message: `token carries an events claim`.

No knob. Both run on every `verify()` call: the middleware's step 6, the
logout-route bearer read (§10.1 step 3) and a partner's direct call.

**Why the allowlist accepts exactly these three.** Every JWT the issuer signs
goes through one function, `tokens.Sign`, which hard-codes `typ: "JWT"`
(`issuer/internal/tokens/tokens.go:238`; it holds the only RSA sign call,
`tokens.go:253`; callers `authsvc/service.go:766,800,2490,2654` and
`authsvc/integration_mint.go:83`). So `JWT` is every valid token today, and
refusing an absent `typ` breaks none. `at+jwt` is the RFC 9068 access-token
type and `application/at+jwt` its long form (RFC 7515 §4.1.9 treats the two as
equivalent); both are accepted so that a later issuer move to RFC 9068 typing
(ADR-109 Q1, undecided) is not a breaking change for v0.63+ SDKs. Any other
spelling is refused. The decision to refuse an ABSENT `typ` stands: ADR-109 D9
refuses it too.

**Not every `tokens.Sign` caller is an access-token mint** — this section said
so until 2026-10-01 and it was wrong. `service.go:2490` is `mintBaseJWT`, the
issuer's own MFA-challenge and session-revocation JWTs: `typ: JWT`, `sub:
"authsvc"`, the BASE realm's `iss`/`aud` (`service.go:2457-2466`; ADR-109 Q2).
`typ` cannot tell them from an access token. A partner-realm verifier still
refuses them on `iss`/`aud`; only a verifier configured for the base realm
(RealmID's own services) would accept one. ADR-109 Q2 (a distinct `typ` for
them) closes that; until it does, this check does not.

**What it closes.** An ADR-110 Logout Token is signed with the realm key and
carries the realm `iss` and `aud`; v0.62 verifiers would have taken it as a
bearer, because none of them checks `typ` — go parses it and never reads it
(`go/verifier.go:86-99`), ts and java never read it at all
(`ts/src/verifier.ts:101-111`, `java/.../verifier/Verifier.java:140-157`).
ADR-110 D3 asks for refusing `typ: logout+jwt` **or** an `events` claim; the
allowlist is strictly stronger (it also refuses any future non-access type) and
satisfies D3. The `events` check is the second, independent guard D3 requires.

**The `events` refusal stays, and it depends on the issuer reserving the name.**
A partner custom claim named `events` would otherwise be minted into every
access token of that realm and refused by every v0.63 verifier — an outage.
Issuer A reserves `events` and `sid` from custom claims (ADR-109 D1.1); prod
`v0.126.0` reserves neither, which is why the header makes the issuer's prod
query a release precondition.

**Unaffected:** `ParseClaimsUnverified` and the §6.7 cache's claim peek,
which never verify.

### 5.3 Authority-change propagation — the `AuthorityCache` (ADR-107)

The ADR-041 `RevocationCache` is a **session denylist** (a `jti` denylist
through v0.62 — the `jti` was the session id; §6.7.6), and that is the whole of
what it can express. It serves logout for exactly one reason: the user presents
their own token, so the SDK holds the jti at the moment it needs to deny it.

An admin demoting a colleague holds neither that colleague's access token nor
its jti, and the SDK has no `user → live jtis` index. **Demotion is therefore
structurally inexpressible on a jti key**, whatever the interface is called. The
`AuthorityCache` is a SECOND, subject-keyed cache that sits beside it; the
revocation cache is unchanged and keeps serving logout.

| | `RevocationCache` (ADR-041) | `AuthorityCache` (ADR-107) |
|---|---|---|
| key | `jti` | `sub` |
| value | presence (a denylist) | a `notBefore` **timestamp** |
| answers | logout | demotion + promotion |
| verdict | `unauthorized` | `token_stale` |
| session | ended | **continues** |

**Two interfaces, not one widened one.** Partners run their own backends behind
`RevocationCache`; adding a method to it breaks Go at compile time (loud) and
ts/Java at runtime, SILENTLY — a duck-typed object simply lacks the method and
demotion never fires, with nothing to observe.

```ts
interface AuthorityCache {
  markStale(sub, notBefore, expiresAt): void;   // marker + TTL
  staleSince(sub): notBefore | null;            // null ≠ epoch 0
}
```

Wired through the realm config (`Config.Authority` / `authority` /
`.authority(...)`). **Opt-in: unset → the verifier behaves exactly as before.**

**The check**, immediately after the jti denylist, same fail-closed posture:

> reject as `token_stale` iff a marker exists and `iat < notBefore`.

`notBefore` is the partner host's clock at the moment of the notify, minus the
30 s clock-skew allowance (below). The comparison uses `notBefore` as stamped:
the verifier's `leeway` applies to `exp` and `nbf` only and never enters this
check, so raising `leeway` does not move the stale cut-off.

`iat` is compared, never `exp` — `exp` moves with the realm's
`access_ttl_seconds`, so a realm that changed its token lifetime would have the
comparison silently misjudge which tokens predate the change. A cache **error**
fails closed as `unauthorized`, deliberately NOT as `token_stale`: answering
`token_stale` on an outage would tell every client to refresh at once.

**The value is a timestamp, never a flag.** A boolean cannot self-heal — it
would reject the REFRESHED token too, locking the user out for the entry's whole
TTL and turning a demotion into an outage.

**The key is `sub`, verbatim — the PER-MEMBERSHIP users-row id, not a person.**
Demoting someone in org A leaves their org B token untouched, which is the
correct blast radius. A partner that notifies with an identity id silently
propagates nothing. "Disable this human everywhere" is one call per membership.

**Announcing a change** — one method, and the partner implements none of the
mechanism:

```ts
await realm.notifyAuthorityChanged({ subject, intent: "demoted" | "promoted" });
```

`intent` is REQUIRED and never inferred: demotion does **not** evict the session
(the user stays signed in and refreshes into a narrower token), and a method
that guessed would eventually guess "log them out" on a routine role edit. To
sign the principal out, use `sessions.revokeUser` (ADR-080) — a different intent
with a different consequence. Calling this with **no cache configured is an
error, not a no-op**: silence there means a partner believes demotion is
propagating while nothing is stored.

**The clock-skew allowance is applied when the marker is stamped.**
`notifyAuthorityChanged` stamps `notBefore` as the partner host's now minus
30 s, a fixed SDK constant that does not depend on `leeway`; the comparison is a plain `iat < notBefore`. Stamping early keeps the
marker out of the ISSUER's future, which is the only way the refresh loop
starts: a token minted by the refresh carries an `iat` at or after the notify,
so it is refused only when the issuer's clock lags the partner host's by more
than 30 s, and the once-only refresh (ADR-107 D13, the `token_stale` note in
the error-code list) makes that a hard failure, not a loop.

**The residual window, stated plainly.** A token whose `iat` is more than
30 s before `notifyAuthorityChanged` (as the partner host's clock reads it) is
refused as `token_stale`. A token minted within those 30 s is not: it keeps the
authority it was minted with until it is refreshed or expires. The window also
moves by the clock difference between the issuer and the partner host (an
issuer clock AHEAD of the partner's widens it by that much) and by under one
second for whole-second `iat`. So the number to quote for a notified demotion
or promotion is **up to 30 s before the notify, plus the clock difference**.
A partner that needs a demotion to bite at once ends the session
instead (`sessions.revokeUser`).

**The marker's lifetime defaults to the access-TTL ceiling.** Unless the caller
names a lifetime, the entry lives **86400 s** (24 h, the issuer's
`access_ttl_seconds` ceiling and the §6.7.2 `H`) **plus the 30 s allowance**,
so it outlives every token minted before
the change on ANY realm, whatever its `access_ttl_seconds`. The per-call
lifetime (go `AuthorityChange.AccessTokenTTL`, ts `accessTokenTtlMs`, java
`AuthorityChange.accessTokenTtl`) stays as an option for a shared cache that
wants shorter entries; it MUST be at least the realm's `access_ttl_seconds`,
because a marker that expires first lets a token minted before the change
verify again for the rest of its life.

**Multi-replica partners MUST supply a shared backend.** The bundled
`MemAuthorityCache` is single-process: a marker written on one replica is
invisible to the others, so a demotion reaches only whichever replica serves the
next request. The SDK cannot detect the second replica, so this cannot be made
loud — it is a deployment requirement.

**⚠️ Out-of-band changes are a stated limit, not a defect.** A role edited from
the RealmID console, the CLI, or a partner back-office that does not call
`notifyAuthorityChanged` stays stale for up to the realm's
`access_ttl_seconds` (**900s** when unset — `0` from
`GET /platforms/{id}/config` means unset, not zero). That is the accepted cost
of a partner-local cache, and **it is the number to quote publicly**, not the
30 s (plus clock difference) on notified paths.

Nothing in the issuer changes. This is entirely an SDK-side contract.

## 6. Management surface

All management calls authenticate via the two-endpoint flow (§4.0,
ADR-051): the SDK exchanges the API key for a platform session via
`POST /auth/login {grant_type: "platform_api_key"}`, re-mints the same way
when that access token nears expiry (ADR-089 — `POST /auth/token` is not
part of this identity's lifecycle), and sends the cached access token as
`Authorization: Bearer ...` on every management call. Pagination on
every list endpoint (see §7).

> **Why no `realm.platforms.*`?** A partner has exactly one platform
> (themselves) and exactly one realm. The cross-platform admin surface
> (creating new platforms, listing all platforms) is a RealmID
> operations concern, not a partner concern, and lives in a separate
> `realmid-admin` CLI. The partner SDK exposes only what a partner
> integration actually uses.

### 6.1 Tenants — `realm.tenants.*`

- `list(opts?)` — paginated. `opts: { cursor?, limit? }`.
- `get(id)`
- `create({ id?, displayName, signupMode?, createdAt?, owner })`
  — creates a tenant under the calling platform, provisioning the org and
  its **owner** in one transaction. The realm is implicit (the API key's
  realm); there is no separate "platform" parameter because a partner has
  one platform per realm. Wire call: `POST /platforms/{realmId}/tenants`.
  `signupMode` defaults to `"closed"` server-side (ADR-045). **Honoured on
  create since 2026-08-02 / spec 0.20.0** — before that the issuer accepted the
  field and silently dropped it, so every org came out `closed` whatever the
  SDK sent. `"open"` is reserved for the base admin tenant and is **refused**
  here (`invalid_signup_mode`), never quietly downgraded. On a BYO-`id`
  **reconcile** it is idempotent-or-refused, never applied: the same value is a
  no-op, a different one is `409 signup_mode_immutable_on_reconcile` with
  nothing written — a re-run import must not clobber a policy changed in the
  console since. Change it with `updateConfig`.
  - `owner` (ADR-073 Amendment C.2) is **required when creating a new
    tenant** — an org is never ownerless (ADR-076; `owner_user_id` is
    `NOT NULL`). Shape: `{ user_id?, email?, phone?, display_name?,
    provider?, provider_uid? }`, at least one of `email`/`phone`. There is
    deliberately **no** `role`: the owner is stored at role `owner`
    as well as the owner pointer (R83). Server returns
    `owner_required` if omitted on a genuine create; `owner` may be omitted
    only on a pure **reconcile** of an already-owned tenant.
    UNRELEASED (R67.1, §14.11): `create` with the owner is a front-door call, needing NO
    actor; it seats that owner in the same call, and the follow-up "set role = owner"
    call some integrations made is dropped. Seating any other role needs an actor
    (`403 actor_required`).
  - `id` (ADR-073 Amendment C.1) is an optional caller-supplied tenant
    UUID (bring-your-own, for verbatim migration). Absent ⇒ the server
    mints a UUIDv7. Present + already in this realm ⇒ the call **reconciles
    idempotently**; present + in another realm ⇒ `cross_realm_tenant_id`.
  - `createdAt` (ADR-073 Amendment C.4) is an optional RFC3339 creation
    timestamp; absent ⇒ server time. Ignored on reconcile.
  - **REMOVED (ADR-094 R3): `allowedDomains`.** `tenants.allowed_domains`
    was retired as a column; the domains that auto-provision are
    `tenant_domains` grants, claimed and proven through the domains API.
    A settable allowlist required no proof of control, so it could confer
    access nobody had demonstrated. A bulk-imported org therefore starts
    with its domains **inert** — there is no bulk-approve path, by design
    (ADR-094 §Consequences), so a migrating partner must claim per org.
- `update(id, { displayName? })` — top-level mutable fields.
- `updateConfig(id, patch)` — patches `tenants.config`. Honoured keys:
  `signupMode: "closed" | "allowlist" | "open"` (per-tenant signup
  policy, ADR-045 — `open` is reserved for the base admin tenant and
  rejected on partner tenants; `allowedDomains` was REMOVED by ADR-094 R3
  and now returns 400 `unknown_config_key`), `role_overrides` (per-org role
  remapping) and `default_invitation_role` (the role a bare invite
  gets) — the latter two are **typed** in ts (`TenantConfigPatch`);
  go/java accept them through the generic config map. Server enforces
  an allowlist of accepted keys; unknown keys →
  `RealmError(bad_request)`.
- `delete(id)` — soft delete.
- `transferOwner(id, newOwnerUserId)` — atomic owner swap; the previous
  owner becomes a `member`.

### 6.2 Tenant invitations — `realm.tenants.invitations.*`

This is the **only** path for user creation in a tenant. Inviting
pre-provisions the user row in `invited` status and allocates its
stable `id` up front; the identifier is held as an unverified
`user_contacts` row until the invitee logs in and verifies it.

- `list(tenantId, opts?)` — paginated. `opts: { status?, cursor?, limit? }`.
- `create(tenantId, { identifier, role? })` — sends an invitation.
  `identifier` is an email **or** an E.164 phone. `role` defaults to
  `"member"`; only an `owner` may invite at `"admin"` or `"owner"`.
  Returns `Invitation { id, identifier, role, status, expiresAt }` —
  `id` is the stable user id, `status` is `"pending"`, `expiresAt` is a
  unix-seconds timestamp. Re-inviting an identifier whose invite is
  still pending is **idempotent** (refreshes expiry, re-emits the
  invite); inviting an identifier already bound to an active member
  fails `RealmError(already_member)` (409).
- `delete(tenantId, invitationId)` — revoke a pending invite.

An address that can join by its domain answers `joins_by_domain` and `domain` (§18.5, not released).

**The invited person's two calls**, `auth.inspectInvitation` (`POST
/auth/invitations/inspect`) and `auth.acceptInvitation` (`POST
/auth/invitations/accept`), carry two further fields. They are **not released
yet**: they come with the Go SDK 0.85.0, and only the Go SDK has them.

- `InvitationInspection.TenantCode` (wire `tenant_code`): the organization's
  company code (§4.1.3), which you can show the person; empty when the answer
  has none.
- `AcceptInvitationRequest.OnBehalfOfIP`: Optional. The IP address of the
  person signing in, as your server determined it. Without it, sign-in limits
  count your server's address. Never copy an `X-Forwarded-For` value that the
  client sent. Sent as the `X-On-Behalf-Of-IP` header; empty sends no header.
  §4.1.3 says how the server treats it.

### 6.3 Users — `realm.tenants.users.*`

User **creation** is invite-only — there is no `users.create` method.
The path is `tenants.invitations.create(tenantId, { email, role })` →
the invitee accepts → user record is provisioned.

- `list(tenantId, opts?)` — paginated, filterable. `opts` shape:
  ```ts
  {
    role?:    Role,                    // exact match
    status?:  "active" | "suspended" | "deactivated",
    q?:       string,                  // case-insensitive substring on email
    joinedVia?:   JoinedVia,           // exact match -> query joined_via
    emailDomain?: string,              // email ends in @<domain> -> query email_domain
    cursor?:  string,
    limit?:   number,                  // 1..200, default 50
  }
  ```
  `User` carries `joinedVia` (`invitation | sso_domain | open_signup | import |
  admin | owner | service | unknown`; wire `joined_via`, recorded once at creation)
  and `joinedViaDomain` (wire `joined_via_domain`; present only when `joinedVia`
  is `sso_domain`). Go: `User.JoinedVia` / `JoinedViaDomain`,
  `UserListOpts.JoinedVia` / `EmailDomain`.
  On `list` items only, `User` also carries `kind` (`human | service`; wire `kind`)
  and `verifiedEmailState` (`verified | unverified | unverified_required`; wire
  `verified_email_state`), the issuer's password-action rule for that member stated
  in advance: `verified` means `sendPasswordReset` can send a link and
  `setCredentials` with a `password` answers `409 reset_link_required`;
  `unverified` means `setCredentials` can set a temporary password and a link
  cannot be sent; `unverified_required` means neither works until the member
  verifies an email. It is absent on a `service` row, on a `human` row whose state
  the issuer could not read, and from an issuer that predates it; absent never
  means `unverified`. It does not say whether password sign-in is on for the realm,
  and the write still re-checks. Go: `User.Kind` / `VerifiedEmailState`; Java:
  `User.kind()` / `verifiedEmailState()`; ts: `User.kind` /
  `verified_email_state`, with the type `VerifiedEmailState` exported.
- `get(tenantId, userId)`
- `bulkUpdateStatus(tenantId, userIds, status)` — `POST
  /tenants/{id}/users/bulk-status`; 1..500 ids, `status` is `"suspended" |
  "deactivated"` (no default). Returns `{ results: [{ userId, outcome }] }` with
  `outcome` one of `updated | unchanged | not_found | refused_owner | refused_platform_bot |
  refused_not_signed_in_yet`; one refused id does not fail the call. The tenant owner is
  `refused_owner`, the realm's own service account `refused_platform_bot`, a role that waits
  for the first sign-in `refused_not_signed_in_yet` (§18.5, not released). No session is ended. Go: `Tenants.Users.BulkUpdateStatus(ctx, tenantID, userIDs, status)`.
- Detach (DELETE, `?sign_out=true` only when set; the default signs nobody out):
  tenant custom domain, Go `Tenants.DetachDomain(ctx, platformID, tenantID, domain,
  *DetachOptions)`; realm SPA origin, Go `Origins.Delete(ctx, realmID, originID,
  *DetachOptions)`. `DetachOptions{SignOut}` ends every session of the tenant
  (domain) or realm (origin) for the lost-or-compromised-address case.
- `updateStatus(tenantId, userId, status)` —
  `"active" | "suspended" | "deactivated"`. Deactivating cascades:
  the user's contacts are released and their verifications revoked.
  The sole remaining `owner` cannot be deactivated → `RealmError(last_owner)`
  (409). A role that waits has no member yet → `RealmError(not_signed_in_yet)` (409, §18.5).
- `updateContact(tenantId, userId, { email?, phone? })` — change a
  user's email and/or phone (at least one required). Soft-releases the
  previous contact of that kind and issues a fresh unverified
  `user_contacts` row; the recycled slot is held for 30 days. Returns
  the updated `User`. A collision with another active member's
  identifier fails `RealmError(identifier_collision)` (409).
- Role updates live on the tenant surface (so they sit alongside
  `transferOwner`): use `tenants.updateUserRole(tenantId, userId, role)`
  / Go `Tenants.UpdateUserRole(ctx, tenantID, userID, role)`. Cannot
  demote the last owner; use `tenants.transferOwner` for an owner
  handover. Caller must hold a role of `owner` (or realm-admin via API
  key). UNRELEASED: raising the role of a service account that has active
  workload links must be confirmed (`409 service_account_has_links`, §17.5).
- `enrollMfa(tenantId, userId)`, `confirmMfa(tenantId, userId, code)`,
  `resetMfa(tenantId, userId)`. `enrollMfa`/`confirmMfa` are SELF-ONLY from
  the issuer release after v0.134.1 (`userId` must be the caller, else `403
  forbidden`); `resetMfa` is the admin path for another user. Self-service
  first-login enrollment is `selfEnrollMfa` (§4.8). **Once passkeys ship (§16, UNRELEASED),
  `resetMfa` also DELETES every passkey reaching the member's row, realm-wide, and revokes no
  session** (§16.1 "What deletes a passkey").
- **Passwords: an admin SENDS A LINK; only a member with no verified email is
  HANDED a password (ADR-111; go `0.65.0` · ts `0.55.0` · java `0.51.0` · web-admin
  `0.22.0`; ts/java UNRELEASED).** Which path applies is decided by the
  MEMBER's row, not by the admin: "verified email" = an active email contact with
  `verified_at` set (phones do not count until SMS delivery ships). Both need
  `users:manage` in the tenant, and both collapse a missing member and a member of
  another tenant into `404 user_not_found` (no existence oracle).
  - `sendPasswordReset(tenantId, userId)` — Go
    `UsersClient.SendPasswordReset(ctx, tenantID, userID string) (*PasswordResetSent, error)`.
    `POST /tenants/{tid}/users/{uid}/password-reset`, no body: no field names the
    address, the issuer picks the member's first active verified email. Answers
    `202 { status: "sent", to: "a***@example.com", expires_at }` → Go
    `PasswordResetSent{ Status, To string; ExpiresAt time.Time }`; Java
    `UsersClient.sendPasswordReset(tenantId, userId)` → `PasswordResetSent`. `to` is MASKED
    (first character + domain); show it as-is, never try to unmask it. Supersedes
    the member's outstanding links; the new one is single-use and valid 30 minutes.
    **It changes no credential and revokes no session** — sending a link cannot
    lock anyone out. (Once passkeys ship, REDEEMING the link deletes the member's
    password-seeded passkeys; sending it still changes nothing, §16.1.) Errors: `409 no_verified_email`, `429 reset_throttled`,
    `400 unknown_method` (no credential store, or the realm's
    `password_login_enabled` off) and `400 bad_request` (a `kind=service` row) —
    those two arrive as `details.server_code` / the generic code.
  - `setCredentials(tenantId, userId, { username?, password? })` — Go
    `UsersClient.SetCredentials(ctx, tenantID, userID string, req SetCredentialsRequest) error`
    with `SetCredentialsRequest{ Username, Password string }`; Java
    `UsersClient.setCredentials(tenantId, userId, SetCredentialsRequest)` (empty = not sent; at
    least one required, else the issuer's `400 bad_request`).
    `PUT /tenants/{tid}/users/{uid}/credentials`. **NEW in this release** — no SDK
    wrapped this route before; partners called it over HTTP. A `password` set here
    is the HAND-OVER path: stored must-change, and the holder replaces it at first
    sign-in (§4.1.8). Once passkeys ship, a `password` set here also deletes the
    member's password-seeded passkeys (§16.1). Errors:
    - `409 reset_link_required` — a `password` for a member WITH a verified email.
      **Nothing is written, the `username` in the same body included.** Remedy:
      `sendPasswordReset`. A caller that wants the username anyway re-sends it alone.
    - `409 verified_email_required` — the realm's
      `password_policy.require_verified_email` is on and the member has no verified
      email: they may be given neither a password nor a username.
    - `409 identifier_collision` (username taken in this org), `400 invalid_username`,
      `password_too_short`, `password_too_long`, `bad_request` — pre-existing, via
      `details.server_code` (§3.3) where not registered.
    - `400 unknown_method` — no credential store, or the realm's
      `password_login_enabled` is off (the same rule as `sendPasswordReset`). A
      realm whose setting cannot be read counts as off, on both routes. It
      applies to every body, one that only sets a `username` included, and it is
      answered before the owner check, before `invalid_username` and before both
      `409`s above, so on such a realm a member with a verified email also gets
      `400 unknown_method`, not `409 reset_link_required`.
    - `403 forbidden` — the member is the tenant's owner and the caller is a
      `users:manage` holder inside the tenant who is not the owner: only the owner
      sets the owner's username or password. Nothing is written. The same code also
      answers a caller without `users:manage`.
    The SDK does not pre-check the member's contacts to choose a path: the issuer
    decides at write time, and a member can become verified between a read and the
    call. A console may choose which action to offer from a `list` item's
    `verifiedEmailState`, but must still handle every answer above. A console that
    offers "Set temporary password" MUST handle
    `reset_link_required` by switching to the link action.
- `importUsers(tenantId, rows)` — **bulk user import** (ADR-073
  Release B), `POST /tenants/{id}/users/import`, owner/admin. Two-phase,
  **whole-file-atomic** import of pre-provisioned `status='active'`
  users with verified contacts, bound to their provider identity on
  first SSO (by `provider_uid` when supplied, else email/phone). Each
  row is `{ email? | phone?, provider?, providerUid?, role?, userId?,
  createdAt? }` (≥1 of email/phone). `createdAt` (ADR-073 Amendment C.4)
  is an optional RFC3339 "member since" timestamp preserved from the
  source system; absent ⇒ import-time, malformed ⇒ `invalid_created_at`.
  A row may bring its own `user_id` (becomes
  `users.id`; a `user_id` already in another tenant rejects the whole
  file); rows without one get a minted UUIDv7 **returned**, so the
  platform holds only UUIDs, never PII. Response is HTTP 200 +
  `ImportUsersResult { committed, results[] }` (ADR-069 uniform-200;
  `committed: false` → nothing was written). **Language coverage:** ts
  `realm.tenants.users.importUsers` (+ re-exported on
  `@realm-id/web-admin` for the UI CSV uploader), go
  `realm.Tenants.Users.ImportUsers`, and java
  `realm.tenants().users().importUsers(...)` — all at parity.

#### Roles (custom, platform-defined — shipped in server v0.11.x, ADR-040)

The role space is **no longer a fixed enum**. Roles are platform-authored
per realm and validated against a `realm_roles` catalog. Declare every
role your app gates on at bootstrap via `realm.roles.*`:

- `realm.roles.create({ name, displayName?, permissions?,
  requiredMfaMethods? })` — `POST /platforms/{id}/roles`
- `realm.roles.list({ includeSystem?, disabled? })` — `GET
  /platforms/{id}/roles`. `includeSystem` (→ `?include_system=true`)
  also returns system roles the server hides by default (e.g. the
  `platform_api` row).
- `realm.roles.update(roleId, { displayName?, permissions?,
  requiredMfaMethods? })` — `PATCH`
- `realm.roles.rename(roleId, newName)` — atomic rename
- `realm.roles.disable(roleId)` / `realm.roles.enable(roleId)` —
  `POST …/roles/{id}/disable|enable`. Soft-disable: the role stays
  assigned but is hidden from new assignment; the role object carries
  `disabled` (+ `disabled_at`, unix seconds).
- `realm.roles.delete(roleId, { migrateTo? })` — `DELETE`. Plain delete
  409s `role_in_use` when holders exist; passing `migrateTo` (→
  `?migrate_to=<name>`, ADR-074 phase 3) reassigns every holder to the
  target role and deletes the source in one server-side transaction.
  (go: variadic `RoleDeleteOpts{MigrateTo}`; java: `delete(id,
  migrateTo)` overload.)
- `realm.roles.listPermissions()` — `GET /platforms/{id}/permissions`
  (ADR-074). Returns the live, closed permission catalog as
  `Permission { key, resource, action, label }` rows. Served live —
  never a static SDK constant — so consumers can't drift from the
  server's catalog. (This binds catalog MEMBERSHIP. The plain-words
  table for showing keys to a person is a presentation helper in the
  SDK, see "Permission words" below, and shows an unknown key raw.)

Assigning a role not present in the catalog returns `unknown_role`;
creating a duplicate returns `role_exists`. The `role` value in the
access token is sourced free-form from the catalog.

**Permissions are enforced (ADR-074).** `permissions[]` on a role is a
set of catalog `resource:action` strings. Since ADR-074 the issuer
**enforces** them at request time, resolved **from the DB per request**
(no JWT claim — a grant/revoke takes effect on the next request, and
the wire is unchanged). Write-time validation rejects strings outside
the catalog (`unknown_permission`); a new custom role defaults to
**empty** permissions (grants nothing until a permission is added).
Owner and platform/service tokens are implicit-all. Only the inlined
JWT *claim* remains deferred (§11).

**Per-role required MFA (ADR-075).** `required_mfa_methods` on a role
(subset of `{"totp","otp"}`; unknown values → 400 `unknown_mfa_method`)
forces every holder of the role to satisfy MFA with one of the listed
methods. Precedence with per-user/per-org MFA config is **union/floor
(monotonic)** — a role requirement can only add to what's required,
never weaken it. Surfaced as `RoleObject.required_mfa_methods` (always
an array) and writable via `RoleCreate`/`RolePatch.requiredMfaMethods`
(go: `RequiredMFAMethods []string` / `*[]string` on patch — nil = don't
touch, pointer-to-empty = clear).

These four ship as **system roles** by default, but you may add any others
(`accounts`, `salesman`, `dispatch`, …):

| Wire value | Meaning                                                                 |
|------------|-------------------------------------------------------------------------|
| `owner`    | Full tenant control. Can change roles, delete the tenant, transfer ownership. Each tenant has at least one owner. |
| `admin`    | Manage users + invitations + tenant config; cannot delete the tenant or change owners.                            |
| `member`   | Default role for invited users. Can use the application; no admin operations.                                     |
| `viewer`   | Read-only access. Useful for stakeholders / observers.                                                            |

> **`permissions[]` in the JWT** — the permission *sets* are enforced
> server-side at request time (ADR-074, DB-resolved; see above). The
> access token itself still carries only `role`, not a `permissions[]`
> claim; partners doing offline authz gate on role *name* until the
> claim lands (additive, non-breaking). See §11.

#### Role predicates — one vector file

`confersAuthority` (parse form and catalog form), `isRoleAssignableTo` and the
helpers built on them MUST give the issuer's answer in every language. The
normative cases are `testdata/role-predicate-vectors/vectors.json`; each
language's drift test MUST run every case in it and report the count (its
README). Three rules the cases pin:

1. **A permission string is used exactly as given.** No language trims,
   lowercases or rewrites it: `" users:read "` and `"   "` confer, as they do
   on the issuer.
2. **An empty or absent catalog gives the parse-form answer** (any grant whose
   action is not `read` confers; a malformed entry confers; an empty string
   does not). A non-empty catalog decides by key, and a key absent from it
   confers.
3. **An empty or absent `assignable_to` admits any kind**, as the issuer's
   `realmrole.AssignableToKind` does; a non-empty list admits only the kinds it
   names. The vector file calls go `IsRoleAssignableTo`, ts `isRoleSeatable`
   and java `RolePredicates.isRoleAssignableTo`, the three that carry the
   name and disabled guards as well.

#### Permission words — the catalog in plain words (ts + web-admin; ADDED 2026-12-21, BUILT in ts 0.71.0 + web-admin 0.32.0, UNRELEASED)

Plan `console-fixes-audit-v2` item 12. The console showed a role's permissions as the raw
ADR-074 keys (`users:read, users:manage, invitations:read, …`); the owner asked what anyone does
with a list of strings. Ruling (owner, 2026-12-21): the plain-words description of every catalog
key lives in the SDK next to the catalog, in ONE place, drift-tested against the issuer's
`catalogKeys`; the console shows a role's permissions grouped in plain words ("Manage members and
invitations · Manage the platform's API keys · Read the audit log") with the exact keys behind a
Details toggle. **The copy below is a DRAFT for the owner.**

Why the raw keys reached the screen (verified in ui source, not a guess): the roles table renders
`r.permissions.map(permLabel).join(", ")` (`ui/web/src/RealmRoles.tsx:379`), `permLabel` falls back to
the raw key when the served catalog lacks it (`:164-166`), and in ORGANIZATION mode the catalog is
never fetched (`:154`, `if (isOrg) return;`). So an organization's Roles tab always shows raw
keys, and a platform's shows the issuer's per-key `label`, one per key, ungrouped.

**Where it lives, and why there.** `sdk/ts` `src/permission-words.ts`, beside `roles.ts` (which
already mirrors the ADR-074 rules `confersAuthority` and `HUMAN_ONLY_PERMISSIONS`), exported from
`@realm-id/sdk` and RE-EXPORTED by `@realm-id/web-admin` next to `confersAuthority`
(`web/packages/admin/src/index.ts`, the block re-exporting from `@realm-id/sdk`). The console
depends on `@realm-id/web-admin` and `@realm-id/web` only (`ui/web/package.json:19-24`) and
already takes the role predicates from web-admin (`RealmRoles.tsx:9`); web-admin bundles
`@realm-id/sdk`, so one source reaches the console with no copy. NOT in `@realm-id/web`: it is
the tenant-app SDK with zero runtime dependencies, and role administration is an admin surface.
NOT in go or java: no go or java consumer renders a role to a person (the BFF passes keys through),
so this is a ts-only presentation helper like §3.4; a go/java twin is added only with a consumer,
and then it reads the same table (a shared vector file, as for the role predicates).

**Relation to `listPermissions()` above ("served live, never a static SDK constant").** That rule
stands for catalog MEMBERSHIP: what a role may be granted, and what an editor offers, is still the
served catalog. The words table is PRESENTATION only: it never decides whether a key exists, and a
key it does not know is shown raw (below), so a key the issuer adds before the SDK learns its words
still appears, verbatim, and nothing breaks. The issuer's served `label` (`realmrole.Catalog`,
`issuer/internal/realmrole/permissions.go`) is a second, older wording of the same keys. Owner ruling 2026-12-21 (sdk `DECISIONS.md`
2026-12-21 Q2 = A): the console shows only the SDK words, everywhere it shows a permission, and no
longer reads the served `label`; the issuer keeps serving `label` unchanged for API users.

**Shape.**

```ts
export interface PermissionGroup {
  id: string;               // stable, e.g. "people"
  title: string;            // a heading for checklists and the Details view
  keys: readonly string[];  // catalog keys in this group, in table order
  full: string;             // the phrase when the role holds EVERY key of the group
  view?: string;            // the phrase when it holds every READ key and no other; absent for a one-key group
}
export const PERMISSION_GROUPS: readonly PermissionGroup[];               // ordered as below
export const PERMISSION_WORDS: Readonly<Record<string, { group: string; sentence: string }>>;
export interface PermissionPhrase { text: string; keys: string[]; unknown?: true }
export function describePermissions(keys: readonly string[]): PermissionPhrase[];
export function permissionSentence(key: string): string;                // the sentence, or the key itself
```

**The grouping rule (`describePermissions`).** Input keys are used exactly as given (no trim, no
case change, as in "Role predicates" rule 1); a duplicate counts once. For each group, in
`PERMISSION_GROUPS` order, let H be the held keys of that group:

1. H empty: no phrase.
2. H is every key of the group: ONE phrase, `full`.
3. H is every READ key of the group and nothing else (READ = action `read`, the issuer's rule
   `Action != "read"` confers authority), and the group has `view`: ONE phrase, `view`.
4. Otherwise: one phrase per held key, its `sentence`, in group key order. A partial hold is never
   rounded up to the group phrase: "Manage members and invitations" is said only of a role that can.

Then every key not in `PERMISSION_WORDS` gets its own phrase `{ text: <the key verbatim>, keys:
[key], unknown: true }`, after all groups, in input order. An empty string is such a key; the
console must render it visibly (a code chip), never as blank. Each phrase carries the keys behind
it, so the Details toggle shows exactly those. **Invariant: the union of `keys` over the returned
phrases equals the de-duplicated input. Nothing is dropped.**

The console joins the texts with ` · `. The `owner` row ("all, built-in") and an empty list are
the console's copy, not this function's: `describePermissions([])` returns `[]`.

**Group table (DRAFT copy).**

| # | id | Title | Keys | `full` | `view` |
| --- | --- | --- | --- | --- | --- |
| 1 | `people` | Members and invitations | `users:read`, `users:manage`, `invitations:read`, `invitations:manage` | Manage members and invitations | See members and invitations |
| 2 | `sessions` | Sessions | `sessions:revoke` | Sign members out of their sessions | (one-key group: none) |
| 3 | `roles` | Roles | `roles:read` | See roles and what they allow | (one-key group: none) |
| 4 | `organizations` | Organizations | `tenants:read`, `tenants:manage`, `tenants:maintain` | Create, change and maintain organizations | See organizations |
| 5 | `platform_api_keys` | The platform's API keys | `platform_api_keys:read`, `platform_api_keys:manage` | Manage the platform's API keys | See the platform's API keys |
| 6 | `user_api_keys` | Members' API keys | `user_api_keys:read`, `user_api_keys:manage` | See and revoke members' API keys | See members' API keys |
| 7 | `service_accounts` | Bots (service accounts) | `service_accounts:read`, `service_accounts:manage` | Manage bots (service accounts) | See bots (service accounts) |
| 8 | `sign_in` | Sign-in providers and apps | `identity_providers:read`, `identity_providers:manage`, `sources:read`, `sources:manage` | Manage sign-in providers and apps | See sign-in providers and apps |
| 9 | `domains` | Domains | `domains:read`, `domains:manage` | Claim and verify domains | See domains |
| 10 | `integrations` | Integrations | `integrations:read`, `integrations:manage`, `org_grants:read`, `org_grants:manage` | Publish and install integrations | See integrations |
| 11 | `federation` | Federation bindings | `federation:read`, `federation:manage` | Manage federation bindings | See federation bindings |
| 12 | `signing_keys` | Signing keys | `signing_keys:read`, `signing_keys:rotate` | See and rotate signing keys | See signing keys |
| 13 | `settings` | Platform settings | `platform:config` | Change platform settings | (one-key group: none) |
| 14 | `audit` | Audit log | `audit:read` | Read the audit log | (one-key group: none) |
| 15 | `otp` | One-time passcodes | `otp:read` | See one-time passcodes | (one-key group: none) |

**Key table (DRAFT copy; 32 keys, the issuer's `catalogKeys`, `issuer/internal/realmrole/catalog_test.go:41-74`, working tree 2026-12-21).** The last
column is the issuer's served `label` today, for comparison only.

| Key | Group | Sentence | Issuer `label` today |
| --- | --- | --- | --- |
| `users:read` | `people` | See members | View users |
| `users:manage` | `people` | Change members' roles, status and contacts | Manage users (role, status, contacts) |
| `invitations:read` | `people` | See invitations | View invitations |
| `invitations:manage` | `people` | Send and revoke invitations | Create & revoke invitations |
| `sessions:revoke` | `sessions` | Sign members out of their sessions | Revoke sessions |
| `roles:read` | `roles` | See roles and what they allow | View roles |
| `tenants:read` | `organizations` | See organizations | View organisations |
| `tenants:manage` | `organizations` | Create and change organizations | Create & manage organisations |
| `tenants:maintain` | `organizations` | Maintain organizations (held by the owner only) | Maintain organisations (owner only) |
| `platform_api_keys:read` | `platform_api_keys` | See the platform's API keys | View API keys |
| `platform_api_keys:manage` | `platform_api_keys` | Create and revoke the platform's API keys | Create & revoke API keys |
| `user_api_keys:read` | `user_api_keys` | See members' API keys | View members' API keys |
| `user_api_keys:manage` | `user_api_keys` | Revoke members' API keys | Revoke members' API keys |
| `service_accounts:read` | `service_accounts` | See bots (service accounts) | View service accounts |
| `service_accounts:manage` | `service_accounts` | Create, change and remove bots (service accounts) | Manage service accounts |
| `identity_providers:read` | `sign_in` | See sign-in providers | View login providers |
| `identity_providers:manage` | `sign_in` | Set up sign-in providers | Manage login providers |
| `sources:read` | `sign_in` | See apps and sources | View apps & sources |
| `sources:manage` | `sign_in` | Register and change apps and sources | Manage apps & sources |
| `domains:read` | `domains` | See domains | View domains |
| `domains:manage` | `domains` | Claim, verify and remove domains | Claim, verify & manage domains |
| `integrations:read` | `integrations` | See the integrations this platform publishes | View published integrations |
| `integrations:manage` | `integrations` | Publish and change integrations | Register & manage integrations |
| `org_grants:read` | `integrations` | See which integrations can reach an organization | View inbound integration access |
| `org_grants:manage` | `integrations` | Install and remove integrations in an organization | Install & uninstall integrations |
| `federation:read` | `federation` | See federation bindings | View federation bindings |
| `federation:manage` | `federation` | Manage federation bindings | Manage federation bindings |
| `signing_keys:read` | `signing_keys` | See signing keys | View signing keys |
| `signing_keys:rotate` | `signing_keys` | Rotate signing keys | Rotate signing keys |
| `platform:config` | `settings` | Change platform settings | Change platform configuration |
| `audit:read` | `audit` | Read the audit log | Read the audit log |
| `otp:read` | `otp` | See one-time passcodes | Read one-time passcodes |

Copy notes for the owner: `tenants:maintain` is seeded to no template, so only the owner holds it
(`permissions.go`, `PermTenantsMaintain` comment); `otp:read` is RESERVED and gates nothing
narrower; "federation bindings" is kept as the term the console already uses, since a plain gloss
needs the owner's wording; "bots (service accounts)" follows the plan's Q2 answer, which calls the
platform's principal "the platform bot".

**Drift test (`sdk/ts`, W1, red first), modelled on `roles-drift.test.ts`.**

1. The key set of `PERMISSION_WORDS` equals, as a SET, the pinned `ISSUER_CATALOG` fixture's keys
   (one fixture, shared with `roles-drift.test.ts`, not a second copy).
2. Against the live issuer source when reachable (sibling checkout or `REALMID_ISSUER_DIR`): equals
   the `catalogKeys` list in `issuer/internal/realmrole/catalog_test.go` (pinned there by
   `TestCatalogSize` and `TestCatalogContents`); not reachable is said out loud, and
   `REALMID_DRIFT_STRICT=1` makes it a failure.
3. The groups partition the keys: every key in exactly one group, the group named in
   `PERMISSION_WORDS[key].group`; `view` is present exactly when the group has at least one read
   and one non-read key.
4. The no-drop invariant holds for: each key alone, each group's full set, each group's read set,
   the whole catalog, the catalog plus two unknown keys and `""`, and a list with duplicates.
5. Rules 2-4 are pinned with named cases: `users:*` + `invitations:*` gives exactly "Manage
   members and invitations"; `users:read` + `users:manage` + `invitations:read` gives three
   per-key sentences, not the group phrase.
6. The test prints how many keys and cases it examined; zero is a failure.

A new issuer key turns test 2 (and, when the fixture is regenerated, test 1) red until the key is
given words: that is the intended order of work.

### 6.4 Domains — `realm.domains.*`

`claim({ hostname })`, `verify({ claimToken })`. `claim` is
**idempotent** — re-claiming a still-pending domain returns the same
TXT challenge instead of erroring, so onboarding is resumable.

> **Browser-admin only:** `@realm-id/web-admin` additionally ships
> `platforms.listPendingDomains()` (+ `PendingDomain` type), wrapping
> issuer `GET /domains/pending`, so an admin UI can list and resume
> in-progress domain verifications. Not on the go/ts/java partner SDKs.
> Since ADR-073 (Release A) a platform can also be created **without**
> a domain at all (hosted `<slug>.realmid.dev` login) — the domain
> claim/verify flow is optional onboarding, attachable later.

### 6.6 Origin allowlist enforcement — `realm.origins.*`

ADR-047 §1.1 redrafted the v0.6.0 login surface so that **every scoped
read or write against RealmID flows through a partner backend holding
a platform token**. Browsers do not call `/auth/login` or
`/platforms/{id}/identity-providers` directly; the partner exposes
its own unauthenticated proxy, and origin enforcement moves out of
RealmID and into the SDK.

Partners MUST call `origins.validate(...)` (or fetch + check manually
via `origins.list(...)`) inside any unauthenticated proxy that
forwards to a platform-token-gated RealmID endpoint. Skipping the
validation step opens the proxy to confused-deputy callers — RealmID
no longer inspects `Origin` on those routes.

Surface — symmetric across runtimes:

- `client.origins.list({ realmId })` — paginated `Origin` rows from
  `GET /platforms/{realmId}/origins` (ADR-049 §A.7.2). Auth via the
  per-handle platform token. Wire shape per §7.
- `client.origins.validate({ realmId, origin })` → `boolean`.
  Normalises `origin` (lowercase, strip scheme + port + path), looks
  it up in the per-realm cache, returns true iff a live row matches.

Cache semantics:

- In-memory, keyed by `realmId`.
- TTL: **5 minutes**. Expiry triggers a full refetch on the next
  validate.
- On `401 unauthorized` from the underlying list call, the SDK
  invalidates its cached platform token, mints a fresh one, and
  retries once. A second 401 propagates as a `RealmError(unauthorized)`.
- The allowlist contains every live `domain` regardless of
  `entity_type` — partners' SPAs may legitimately sit on either a
  realm SPA origin or a tenant custom-domain row. Both pass.

Staleness window: a domain attached or detached on RealmID may take
up to 5 minutes to propagate to a given partner-backend replica.
Partners that need stricter freshness for a high-risk operation can
call `origins.invalidate(realmId)` to drop the cache and force a
refetch, but the default TTL is the documented contract.

### 6.7 Session revocation cache — `client.tokens.*` (rewritten for v0.63.0)

RealmID revokes **refresh** tokens server-side (`POST /auth/logout`, and its
reuse detection). A partner app verifies **access** tokens locally and learns
of neither. The SDK therefore holds partner-side state about **sessions**, and
refuses an access token on two grounds:

- **revoked** — this app logged the session out (§10.1 step 3, `markRevoked`,
  `revokeOnLogout`). Every access token of the session is refused.
- **superseded** — the session refreshed at `T` (§10.1 step 4b,
  `recordRefresh`). Every access token of the session with `iat < T` is
  refused.

#### 6.7.1 The session key

`sessionKey(token)` = the `sid` claim when it is a non-empty string; otherwise
the `jti` claim when it is a non-empty string; otherwise **none**. When `sid`
is present, `jti` is ignored for keying.

- **Why the fallback is the same session.** Until the issuer's "Issuer A"
  release adds `sid`, every access token of a session carries the session id
  as its `jti`, unchanged across refresh and tenant switch
  (`issuer/internal/revocation/revocation.go:2-7`;
  `issuer/internal/authsvc/service.go:992,1507,1511`). After Issuer A both are
  present and equal; after "Issuer B" `jti` is unique per token and `sid`
  carries the session.
- **No key → nothing recorded, nothing refused** — the v0.62 behaviour for a
  token without a `jti`.

#### 6.7.2 Surface — names unchanged, semantics widened to the session

**One lifetime rule for every revoked entry and every mark: `H` = 24 h, the
issuer's access-TTL ceiling** (`access_ttl_seconds must be 1..86400`,
`issuer/internal/httpapi/tenants.go:790`). Any access token a session has
minted up to now expires no later than `now + H`, whatever the realm's TTL is
or was, so an entry written at `now` is kept until `now + H` — extended, never
shortened, by a later write (§6.7.5). This replaces the draft's
`max(exp, now + (exp − iat))` / `max(stored, exp)`, which under-covered a token
minted before the realm's access TTL was LOWERED, and could not be computed at
all for a revocation that carries no token (the logout response's `sid`).

- `tokens.markRevoked(accessToken)` — records the token's session **revoked**
  until `now + H`. No-op when there is no session key. Peeks, never verifies:
  it is the partner's own call on a token the partner already holds. **It
  revokes the session, not one token:** that is the effect it has had all
  along (the `jti` was the session id), and keying it on `jti` after Issuer B
  would silently narrow it to one token.
- `tokens.revokeSession(sessionKey)` — **NEW.** Records the named session
  revoked until `now + H`; no-op on an empty key. This is what logout calls
  with the `sid` from the issuer's logout response (§10.1 step 3), where no
  access token is involved; ADR-110's receiver will call it too.
- `tokens.recordRefresh(newAccessToken)` — **NEW.** Raises TWO not-before
  marks to the token's `iat` (whole seconds), every time, whatever the realm's
  mode: the **session mark** and the **membership mark** (`sessionKey` +
  `sub`; keys in §6.7.5). Each stores `max(stored, iat)` and never lowers it,
  so out-of-order completions across replicas cannot resurrect an older token;
  each lives until `now + H`. No-op without a key, `sub` or `iat`. Writing both means a realm's mode
  (§6.7.3) can be read at CHECK time, and a mode change takes effect on the
  next check with no migration of recorded state. **Call it only for a refresh
  that ROTATED the refresh token** (owner ruling 2026-10-01; §10.1 step 4b
  says how the middleware tells). The middleware's refresh route calls it; a
  partner BFF that calls `auth.token()` itself calls it under the same rule.
- `tokens.isRevoked(accessToken)` — true iff the token's session is recorded
  revoked, **or** the not-before mark the realm's mode selects (§6.7.3) is live
  and the token's `iat` is below it: **concurrent** → the membership mark;
  **exclusive** → the session mark. A token with no numeric `iat` against a
  live selected mark is refused. **Strictly `<`**:
  a token minted in the same second as the refresh survives to its own expiry —
  at most one second, accepted by owner ruling. Lazy GC on read, as before.
- `tokens.gateRequest(accessToken)` — unchanged contract: on `isRevoked`,
  throws/returns the revoked error (Go `*RealmError{unauthorized,
  revoked:true}` wrapping `ErrTokenRevoked`; TS `TokenRevokedError`; Java
  `TokenRevokedException`). Both grounds produce the **same** error and the same
  §10.1 step 6a body; a client reacts identically (refresh; a logged-out
  session's refresh then fails). The SDK middleware calls it on every bearer
  request (§10.1 step 6a).
- `tokens.revokeOnLogout(logoutFn)` — as before (peek before the network call,
  mark on success **or** failure), now session-keyed through `markRevoked`.
- `tokens.evict(key)` — `key` is a session key; drops that session's revoked
  entry, session mark and EVERY membership mark under it (the in-memory store
  by prefix; a shared store via `Evict`, §6.7.5). Empty clears everything the
  in-memory store holds; on a shared store an empty key is a no-op that logs a
  warning — the SDK never issues a keyspace-wide delete.

**Store errors.** A read error in `isRevoked` is **fail-open** (the token
passes, a warning is logged) — the issuer's own bearer revocation check made
the same choice (owner ruling 2026-09-05, issuer `DECISIONS.md`), because
fail-closed makes the store a hard dependency of every authenticated request. A
write error in `markRevoked`/`revokeSession`/`recordRefresh` is logged and
never changes the response. The in-memory store never errors.

**Cancellation is not a store error (go 0.63.1).** Every store read or write the
revocation path makes (`isRevoked`'s `SessionStates`, the `mode` lookup it
triggers, `markRevoked`/`revokeSession`'s `RevokeSession`, `recordRefresh`'s
`RaiseNotBefore`) is **detached from the caller's cancellation** (Go:
`context.WithoutCancel`; values survive) and **bounded by its own 2 s timeout**
(the SDK's existing store timeout, `storeOutcomeTimeout`). A client hang-up or a
request deadline therefore can neither turn the read into the fail-open above (a
revoked bearer passing because the caller disconnected) nor drop a revoke write.
Only a genuine store failure or the store's own timeout fails open / is logged.
The refresh-lock acquisition (§10.1) is NOT detached: a cancelled request
correctly aborts it, and it fails closed (`503`). `evict` is not detached: a
missed evict only leaves a revoked entry standing, the safe direction.
Languages without a caller-cancelled context have nothing to detach: ts bounds
every store call at 2 s, and java detaches the store calls onto a bounded pool
with a 2 s timeout, so a caller's interrupt or aborted signal cannot turn the
read into the fail-open above.

**Clock skew (accepted limits).** `iat` and the mark `T` are both stamped by
the issuer, so the partner host's clock never enters the `iat < T` comparison;
it enters only the `now + H` lifetimes, where a skew of minutes against 24 h is
immaterial. Two cases remain: (1) issuer replicas whose clocks differ — a token
minted on a slow replica right after a refresh on a fast one can carry
`iat < T` and be refused; the client refreshes again and the new token is
refused too until the slow clock passes `T`. Bounded by the replicas' skew
(Cloud Run is NTP-synced, so sub-second; whole-second `iat` makes most of it
vanish). (2) ADR-109 D4.2's issuer-side `GREATEST` has the same shape. Neither
is detected; both are accepted.

#### 6.7.3 Which not-before mark applies — the realm's org-session mode (owner ruling 2026-10-01)

One RealmID session spans every org (tenant) the user belongs to: one refresh
cookie mints for any `tenant_id` (go `middleware.go:580-587`), a tenant switch
rotates the refresh token (`MintForTenant`), and the session id is unchanged by
it (`issuer/internal/authsvc/service.go:1507,1511`). Whether a user may be
active in two orgs at once is therefore a **per-realm setting, new in this
release, default `concurrent`**:

| Mode | Mark checked | Example: Alice refreshes in her Globex tab |
|---|---|---|
| `concurrent` (default) | membership mark, `(sid, sub)` — `sub` is per membership, so per org | only her older **Globex** tokens are refused; her Acme tab keeps working |
| `exclusive` | session mark, `sid` | her older tokens in **every** org are refused — switching to Globex ends Acme; one org at a time |

**Where the SDK reads the mode.** The realm's discovery document, beside its
JWKS: `GET {baseUrl}/{realm}/.well-known/openid-configuration` (served by the
issuer today, `issuer/internal/httpapi/routes.go:48`), for the realm the
token's `iss` names — resolved exactly as the verifier resolves the JWKS URL
(`go/verifier.go:279`).

**The field: `realmid_org_sessions`**, a string, `"concurrent"` |
`"exclusive"` (ADR-109 D10.3). Issuer A always emits it, carrying the RESOLVED
mode. The realm owner sets it through the issuer realm-config key
**`org_sessions.mode`** (ADR-109 D10.1; `PATCH` deep-merges the group). The
SDK's own browser-body field `org_session_mode` (below) is a different name on
a different wire, and stays.

- **When it is fetched — two triggers, one cache.** (a) The §6.7 check, on a
  bearer request whose session has a live not-before mark. (b) The login,
  refresh and MFA-verify routes (§10.1 steps 2, 4, 5), whose success bodies
  report the mode — a login has no mark, so (a) alone could never serve it.
  Both read one per-realm cache, keyed by the token's `iss` realm, **TTL a fixed 10
  minutes** (the JWKS default; ts `cacheTtlMs` and java `cacheTtl` do not change it), with no refetch bound and no single flight (§2's
  window does not apply here), and a failed fetch is cached as `concurrent` for
  the whole TTL. So a mode change reaches an SDK
  within 10 minutes (ADR-109 D10.3 requires the SPEC to state this). Never
  fetched by `verify()`, and never by a bearer request whose session has no
  mark.
- **Absent field, `""`, unknown value, or a fetch that fails → `concurrent`.**
  This matches ADR-109's own meaning: an absent key or empty string resolves to
  `concurrent` (D10.1 — `""` is refused only as a PATCH input; discovery never
  emits it). An issuer older than Issuer A serves no field and has no exclusive
  realms, so `concurrent` is the truth there. A failed fetch is retried at the
  next cache expiry, logs one warning, and never fails a request. Fail-soft
  here means *refuse fewer tokens*, the same direction as §6.7.2's fail-open
  store read.
- **The mode is not stored in `SessionStateStore`** (settled with the store
  interface, §6.7.5). Each process reads it from discovery; replicas agree
  within one cache TTL, and since both marks are always written (§6.7.2) a
  replica that read the mode late refuses nothing it should not have recorded.
  Putting it in the store would buy faster agreement than the 10-minute bound
  ADR-109 D10.3 already accepts, at the cost of one more shared write per
  realm; and because the store's keys are opaque strings (§6.7.5), a mode key
  can be added later without changing the interface.
- **`markRevoked` is unaffected:** logout ends the session in every org in both
  modes.
- **Integration tokens (ADR-083) carry no `sid`** (owner ruling 2026-10-01) and
  have their own unique `jti`, so their `sessionKey` is that `jti` (§6.7.1).
  They have no session row and are never refreshed, so in practice only
  `markRevoked` applies to them.
- **What the middleware tells the browser.** The refresh and login routes add
  `"org_session_mode": "concurrent" | "exclusive"` to their JSON body (§10.1
  step 4b) — the browser cannot read the issuer's discovery document, and
  BFF-SPEC § Org-session mode says what it does with the value. Additive; a
  client that ignores it is unaffected.

#### 6.7.4 Why "refresh refuses older tokens" — the theft it detects

A thief steals a refresh token and refreshes first. The SDK records not-before
`T`. The owner's next request carries a token with `iat < T` and is refused;
the owner's app refreshes with its now-spent refresh token; the issuer's
existing reuse detection (`issuer/internal/authsvc/service.go:847-873`) revokes
the whole session, the thief's tokens included at the issuer. Without the rule
the theft surfaces only at the owner's next natural refresh, up to an access
token's lifetime later. **Limit:** the thief's own access token still verifies
in a partner app until its `exp` — nothing tells this app the issuer killed the
session. ADR-110 (back-channel logout, designed, not built) is what closes that,
and its receiver writes into the store below through `revokeSession`.

**Limit under `concurrent` (accepted baseline, owner awareness 2026-10-01).**
The detector above needs the thief's refresh to supersede a token the OWNER is
using. In a `concurrent` realm the mark is per org: a thief who refreshes the
stolen token into ANOTHER org of a multi-org user (`tenant_id=Globex` while the
owner works in Acme) moves only the Globex mark, so the owner's Acme token keeps
verifying. The theft is then caught only by the issuer's reuse detection at the
owner's next natural refresh — up to an access-token lifetime later, the gap
the ruling set out to close. `exclusive` realms, and single-org users (or
`single_tenant_membership: true`, ADR-109 D10.4), do not have this gap. It is
the cost of the `concurrent` default the owner chose, stated here so nobody
assumes otherwise.

#### 6.7.5 `SessionStateStore` — REQUIRED, one store for all session state

Behind the §6.7 checks sits ONE interface holding every piece of cross-request
session state the SDK keeps: revoked sessions, the not-before marks, the §10.1
step 4a refresh lock and its outcome handoff, and — when ADR-110 is built —
back-channel revocations. The SDK ships one implementation, in memory (zero
dependencies, §11.5); a multi-replica partner supplies a shared one (Redis, a
database).

**The store is REQUIRED and passed explicitly — even the in-memory one (owner
ruling 2026-10-01; BREAKING).** A silent in-memory default let a multi-replica
partner believe refresh was serialized when it was not: BFF-SPEC MANDATES a
lock shared across replicas, and two replicas each holding their own lock serialize
nothing. Construction fails without a store:

| Language | Config | Without a store |
|---|---|---|
| Go | `Config.SessionStore SessionStateStore` | `NewRealm` returns `(nil, err)` with `errors.Is(err, ErrSessionStoreRequired)`; message `realmid: Config.SessionStore is required (use realmid.NewMemorySessionStore() for a single replica)` |
| ts | `createRealm({ sessionStore })` | `createRealm` throws `RealmError` code `invalid_config`, same message (`sessionStore`, `createMemorySessionStore()`) |
| Java | `Realm.Builder.sessionStore(SessionStateStore)` | `build()` throws `IllegalStateException`, same message (`sessionStore`, `new MemorySessionStore()`) |

The realm's `TokensClient` and its middleware share the one instance. Nothing
logs "you are on the in-memory store" — passing it is the partner's statement
that they run one replica.

**The interface — frozen by the `go/v0.63.0` tag, so it is settled here.**

```go
type SessionState struct {
    Revoked   bool
    NotBefore time.Time // zero = none
}

type SessionStateStore interface {
    // RevokeSession marks key revoked. The entry lives until the LATEST `until`
    // ever written for key: a write never shortens it. Atomic per key.
    RevokeSession(ctx ctxpkg.Context, key string, until time.Time) error
    // RaiseNotBefore stores max(stored, nb) — never lowers it — and extends the
    // entry's life to max(stored until, until). Both maxima in ONE atomic step.
    RaiseNotBefore(ctx ctxpkg.Context, key string, nb, until time.Time) error
    // SessionStates returns the live state of each key, in order (the zero
    // value for an absent or expired key). One round trip; NOT required to be
    // atomic across keys.
    SessionStates(ctx ctxpkg.Context, keys []string) ([]SessionState, error)
    // Evict drops every entry whose key equals prefix or starts with prefix+"|".
    // A prefix match: a Redis implementation must SCAN (or index) for it.
    Evict(ctx ctxpkg.Context, prefix string) error

    // Refresh single-flight (§10.1 step 4a). SET-IF-ABSENT WITH TTL, atomically
    // (Redis `SET key token NX PX ttl`). `release` is FENCED: it frees the lock
    // only if this holder still owns it (compare-and-delete).
    AcquireRefreshLock(ctx ctxpkg.Context, key string, ttl time.Duration) (acquired bool, release func(ctx ctxpkg.Context) error, err error)
    // `result` is an opaque SDK-encoded outcome holding live credentials:
    // store it as a secret, and only for `ttl` (exact; never extended).
    PutRefreshResult(ctx ctxpkg.Context, key string, result []byte, ttl time.Duration) error
    GetRefreshResult(ctx ctxpkg.Context, key string) (result []byte, ok bool, err error)
}
```

**Go ctx rule (owner ruling 2026-10-01).** Every `TokensClient` method
(`GateRequest`, `IsRevoked`, `MarkRevoked`, `RevokeSession`, `RecordRefresh`,
`Evict`, ...) takes `ctx` as its FIRST parameter, and the lock's `release` takes a
ctx and returns an error, so a store round trip is bounded by the caller's
deadline and a failed release is reportable. The middleware passes the request
ctx; no request path uses `context.Background()`.

ts: the same seven methods returning `Promise`s, `release` an async function.
Java: synchronous, throwing on failure, `release` a `Runnable`.

**Key namespaces.** The SDK builds every key; a store treats keys as opaque
strings. Each key starts with `realmid:v1:` so one Redis can hold this beside
the partner's own data. Components are escaped (`%` → `%25`, `|` → `%7C`) and
joined with `|`.

| Namespace | Key | Written by | Lifetime | Read by |
|---|---|---|---|---|
| revoked session | `realmid:v1:rev\|<sessionKey>` | `markRevoked`, `revokeSession` (logout, ADR-110) | until `now + H` at the latest write (§6.7.2) | every §6.7 check |
| session mark | `realmid:v1:nb\|<sessionKey>` | `recordRefresh` | until `now + H` at the latest write | check in `exclusive` |
| membership mark | `realmid:v1:nb\|<sessionKey>\|<sub>` | `recordRefresh` | until `now + H` at the latest write | check in `concurrent` |
| subject mark | `realmid:v1:sub\|<iss>\|<sub>` | **reserved** for ADR-110 D8's sub-only logout; v0.63 neither writes nor reads it | — | — |
| refresh lock | `realmid:v1:lock\|<hex(sha256(refresh token))>` | §10.1 step 4a | 15 s TTL, fenced release | step 4a |
| refresh outcome | `realmid:v1:out\|<hex(sha256(refresh token))>` | §10.1 step 4a | 5 s TTL, exact | step 4a |
| org-session mode | **none** — per-process cache, §6.7.3 | — | — | — |

The raw refresh token never appears in any key. `Evict(sessionKey)` with the
session-key prefixes above removes the revoked entry and both marks of that
session; the SDK calls it once per namespace (`rev|<k>`, `nb|<k>`).

**Atomicity, stated once.** `RevokeSession` and `RaiseNotBefore` are atomic
per key (Redis: one Lua script that compares and sets value and `PEXPIREAT`
together — a plain `SET` + `EXPIRE` per write can SHORTEN a revocation, which
is the defect this rule exists to prevent). `AcquireRefreshLock` is
set-if-absent with TTL, and its release is a compare-and-delete on the holder's
token. Nothing else is required to be atomic.

- **The in-memory store** (`NewMemorySessionStore()` / `createMemorySessionStore()`
  / `new MemorySessionStore()`) additionally lets a lock loser wait on the
  winner's completion instead of polling; the observable behaviour (§10.1 step
  4a) is the same. Two `Realm`s given two in-memory stores share nothing. The Go
  in-memory store sweeps expired locks, refresh outcomes and revocation entries
  (amortised, on write; go `0.64.2`) — outcomes hold live tokens, so they must
  not outlive their 5 s window.
- **The v0.62 "multi-pod staleness window" is now the partner's stated
  choice**: with an in-memory store a logout on pod A is not seen by pod B;
  with a shared store it is.
- **A conformance suite ships with each SDK** (exported test helper) so a
  partner can run their Redis store through the same atomicity and lifetime
  cases the in-memory store passes.

#### 6.7.6 Every `jti` reader in the SDK moves to the session key (v0.63.0)

The ADR-041 `Config.Revocation` cache (`RevocationCache`, checked INSIDE
`verify()`, fail-CLOSED on a cache error) stays a separate, optional,
partner-supplied cache — but from v0.63.0 it is keyed on `sessionKey(token)`
(§6.7.1) exactly like the §6.7 store. Leaving it on `jti` was the Wave 2
BLOCKER (RCA in `DECISIONS.md` 2026-10-01): after Issuer B a logout pushed into
it would deny only the ONE presented token, and the go tag would freeze that.
The interface signatures do not change — `Revoke(ctx, key, until)` /
`IsRevoked(ctx, key)` — only what the SDK passes as `key`, so a partner's Redis
implementation keeps working; its entries written by v0.62 are `jti`s, which
equal the session id until Issuer B, so they keep matching. `until` follows the
§6.7.2 lifetime rule (`now + H`).

**The inventory** — every non-test site that reads `jti`
(`/usr/bin/grep` over `go/`, `ts/src`, `web/packages/*/src`, `java/src/main`,
2026-10-01; lists in `auth/.scratch/sdk-v063/jti-readers-{go,ts,java}.txt`).
Each row gets a red test in all three languages (`SPEC6_7_6`):

| # | Reader | go | ts | java | v0.63.0 |
|---|---|---|---|---|---|
| R1 | peek helper used by logout and `TokensClient` | `platform_token.go:264-287` `peekJWTRevokeFields` | `revocation.ts:76-89` `peekJwtRevokeFields` | `auth/JwtPeek.java:28-48`; `tokens/TokensClient.java:139-158` (`Peek`) | returns `sessionKey` (`sid`, then `jti`) plus `iat`/`exp`/`sub`; the jti-only form is deleted |
| R2 | `AuthClient.Logout` pushes into `Config.Revocation` | `auth.go:1099-1102` | `auth.ts:1008-1011` | `auth/AuthClient.java:620-622` | revokes the logout response's `sid`; else a VERIFIED, UNEXPIRED `AccessToken`'s session key; else nothing (§10.1 step 3); writes the §6.7 store too |
| R3 | `verify()` consults `Config.Revocation` | `verifier.go:177-178` (`claims.JWTID`) | `verifier.ts:144-147` (`claims.jti`) | `verifier/Verifier.java:206-210` | `IsRevoked(sessionKey(claims))`, AND `IsRevoked(jti)` when the `jti` differs from the session key (the pre-0.63 documented use of `Revoke(claims.jti, …)` stays effective once `sid` != `jti`); either key denies |
| R4 | `TokensClient` mark / check / revokeOnLogout / evict | `tokens.go:54-137` | `tokens.ts:61-125` | `tokens/TokensClient.java:56-119` | §6.7.2 on the §6.7.5 store |
| R5 | `MemRevocationCache` | `platform_token.go:340-371` | `revocation.ts:50-60` | `revocation/MemRevocationCache.java:33-47` | parameter is a session key; behaviour unchanged |
| R6 | `Claims` exposes `jti` | `claims.go:13` `JWTID` | `claims.ts:14` | `Claims.java:18,75` `jwtId()` | unchanged; **`sid` added** (`SessionID` / `sid` / `sessionId()`), and `sid` joins the registered-claim set so it never lands in custom claims (`claims.go:30`, `Verifier.java:41`, ts equivalent) |

Not readers: `go/authority.go:3-8` and `go/realmid.go:86-89,312` are comments
describing the denylist; their wording is updated to "session key" with R2/R3.
`api/` (the reference BFF), `ui/` and `cli/` read no `jti` through the SDK
(ADR-109 § Blast radius). A partner's bridge is outside this workspace and is
ADR-109 D8 precondition (b).

**R3: two lookups, either one denies.** In every language, `verify()` MUST
ask `Config.Revocation` for the session key (`sid`, else `jti`) AND, when the
token's `jti` differs from that key, for the `jti` itself. An entry written
under a token's `jti` (`Revoke(claims.jti, …)`, the documented use) therefore
refuses that token for as long as the entry stands, exactly like an entry
written under its session. Each language's tests MUST cover both keys with a
token whose `sid` and `jti` differ.

### 6.5 Realm self — top-level

Promoted from a nested namespace for ergonomics:

- `realm.info()` — cached metadata (id, domain/audience, signing key
  rotation status). Backs §1's audience auto-discovery; callers can
  read it for diagnostics. A successful result is cached for the life of
  the handle. A FAILED discovery (transport error, non-2xx, or a response
  that does not contain the configured realm) is never cached: the call
  that hit it gets the empty stub (audience unknown, no
  `origin_enforcement`), and a later call retries discovery, at most once
  per 30 seconds so an outage is not hammered. In `originEnforcement:
  "auto"` an outage therefore fails open only while discovery keeps
  failing, never for the life of the process.
- `realm.apiKeys.{create, list, revoke}` — manage the realm's own API
  keys. The list/row DTO mirrors the issuer's `APIKeyListItem` (code
  wins — the issuer response is authoritative):
  `{ id, prefix, label, role, createdAt, lastUsedAt?, expiresAt?, revokedAt? }`.
  - `prefix` — non-secret key prefix, stable across logs.
  - `label` — the label supplied at create, and **the only handle on a
    key**: the plaintext is never echoed and `prefix` is derived from the
    stored hash, so an `rk_live_…` found in a log or a deployment config
    cannot be traced to its row by value (ADR-085 §7). Present on list
    rows since issuer v0.61.0; empty string when none was supplied.
  - `role` — the key's bound role (singular; **not** a `scopes` array).
  - `createdAt` / `lastUsedAt` / `revokedAt` — unix seconds;
    `lastUsedAt` and `revokedAt` are nullable. A non-null `revokedAt`
    means the key is revoked.
  - `expiresAt` — unix seconds of the scheduled cutoff, or `null` for a
    non-expiring key (ADR-085 §3). `null` is a VALUE, not an absence:
    "never expires" is a fact a caller must be able to read. An expired
    key behaves exactly like a revoked one and returns the same error
    envelope, so the two are indistinguishable to a key holder.
  - `create({ scope, label?, ttlSeconds?, nonExpiring? })` returns the row
    **plus** a one-time `value` (the secret) that is shown only on
    creation and never returned by `list`. Omitting both `ttlSeconds` and
    `nonExpiring` applies the issuer's built-in 90-day default;
    `ttlSeconds` has a 300s floor and is rejected below it rather than
    clamped. `revoke(id)` is a soft-delete (sets `revokedAt`).
  - **Server-side limits the caller must expect** (ADR-085 §2): a realm
    holds at most 2 ACTIVE platform keys — one steady state, one rotation
    slot — and at most 1 non-expiring. Over the cap, `create` raises
    `too_many_api_keys` (409); a second permanent key raises
    `non_expiring_not_allowed` (400). Revoked and expired keys free their
    slot, so mint-new → deploy → revoke-old always fits.
- `realm.config.update(patch)` — patch realm-level config (TTL
  overrides, default audience, `idle_ttl_seconds` (ADR-070),
  `otp_login_enabled`/`otp_mfa_enabled` (ADR-071), `mfa_policy`
  (ADR-075: `"disabled" | "enabled" | "enforced"` — the platform-wide
  MFA floor; `enforced` requires MFA for every org end-user and forces
  first-login enrollment, `enabled` is a UI hint only), etc., subject
  to the server's configurable-keys allowlist). There is no typed
  per-key SDK method — config keys ride this generic PATCH.
  > `mfa_policy` is also **readable**: the platform DTO returned by
  > `GET /platforms/mine` carries it, typed on `@realm-id/web-admin`'s
  > `Platform.mfa_policy` (0.8.5) so admin UIs can prime the control.
- `single_tenant_membership` (bool, default `false`, ADR-092 D4) rides
  the same generic PATCH. When on, a person may belong to at most ONE
  tenant in the realm. Counts **ACTIVE** memberships only — an invitation
  and a picker-suspended row are both deliberately excluded, so a user can
  still hold and decline their invites. Does not apply to the base realm
  or a realm's admin tenant (a platform's admin tenant lives in the base
  realm while its orgs live in the platform realm, ADR-015/ADR-067, so
  staff legitimately span both). Turning it ON is permitted with
  violations outstanding: the §6.15 picker drains them at each next login,
  and a conflicting membership is thereafter an ERROR (invite and
  ownership transfer refuse with `409 single_tenant_membership`), never an
  automatic move.
- `phone_otp` (ADR-115 B4, issuer spec `0.60.0`) rides the same generic PATCH, as a NESTED group:
  `{ max_per_window, window_seconds }` — how many phone codes (SMS and WhatsApp together, one
  counter per realm and phone number) one number may be sent per window. Default **5 per 900
  seconds**. A PATCH MERGES into the group, so `{"phone_otp": {"max_per_window": 8}}` leaves the
  window alone. RealmID's ceiling is a RATE of **20 codes per 3600 seconds**, so `window_seconds` may not exceed
  **3600** (`400 invalid_config_value`), and the rate is checked on the merged
  pair: a patch that would exceed it answers `400 invalid_config_value` naming the ceiling and is
  never clamped. An unknown key inside the group is `400 unknown_config_key`. `realm.config.get()`
  returns the group like any other key. Go adds a typed READ view, `ConfigValues.PhoneOTP()` →
  `*PhoneOTPConfig` (`nil` when the issuer did not send it); there is still no typed per-key PATCH.
  **Issuer ADR-116 (spec `0.61.0`, NOT RELEASED)** adds a third key to the group,
  `sign_in_per_ip_per_hour`: how many sign-in codes (§X.4a) one END-USER IP may request per hour.
  Default **10**, range **1-60**; it cannot be turned off, and a value outside the range is
  `400 invalid_config_value`. It is separate from the per-phone pair and not part of its ceiling.
  Go's `PhoneOTPConfig` gains `SignInPerIPPerHour`; ts `PhoneOtpConfig` gains
  `sign_in_per_ip_per_hour`; java the same field. Since ADR-116 the per-phone pair is charged on
  two SEPARATE counters with the same numbers: one for sign-in codes and one for codes to signed-in
  users (`otp.issue`, MFA, contact verification), plus a per-USER counter for the latter.
- `email_otp_login_enabled` and `email_otp` (issuer ADR-123, NOT BUILT at the time of writing; the
  swagger shapes are final). `email_otp_login_enabled` (bool, default false, independent of
  `otp_login_enabled`) turns on sign-in by an EMAILED code. Only the realm OWNER (the human in
  `X-User-Token`) may turn it ON; anyone with `platform:config`, and RealmID staff, may turn it
  OFF. Turning it on needs `acknowledge_mailbox_risk: true` in the same body (else
  `400 acknowledgement_required`) and `email` in `contacts.unique_kinds` (else
  `409 email_otp_requires_identifying_email`). **`acknowledge_mailbox_risk` is a REQUEST-ONLY
  field of the PATCH body**: it is never stored and never returned, so it is NOT a key of the
  patch type or the read view. ts web-admin carries it as `updateConfig(…, { acknowledgeMailboxRisk: true })`,
  which adds it to the sent body. The `email_otp` group `{ max_per_window (1-20, default 5),
  window_seconds (60-3600, default 900), sign_in_per_ip_per_hour (1-60, default 10) }` limits
  emailed sign-in codes, separately from `phone_otp`; a PATCH MERGES into it. ts `EmailOtpConfig`
  mirrors `PhoneOtpConfig`; go reads it through the generic `ConfigValues`/`ConfigPatch` maps.
  Emailed codes are never available on RealmID's own realm.
- `federation_bindings` (NOT BUILT, UNRELEASED): the group `{ managed_by: "owner" | "owner_and_admins" }`,
  who in an organization may manage that organization's workload links. Default `owner`; only the
  platform's owner changes it. §17.3.
- `realm.config.get()` → `{ id, config, singleTenantPendingReconciliation? }`.
  The count is how many people still hold 2+ active memberships while the
  rule is on — a user who never logs in never resolves, so it is the only
  way an admin sees the tail. It sits **BESIDE `config`, not inside it**,
  because it is DERIVED, read-only state; putting it in the settings bag
  would imply it is settable, and PATCHing it answers
  `400 unknown_config_key`. The issuer reports it **only while the rule is
  on**, so absent (`undefined` / `nil` / `null`) ≠ `0`: the former means
  "not reported", the latter "on and fully drained".

### 6.6 End-user API keys — `realm.userApiKeys.*` (ADR-084)

Self-service keys an END USER mints for themselves, distinct from §6.5's
platform-bot keys in every respect: separate table, separate route segment
(`user-api-keys`), separate plaintext prefix (`uk_live_` vs `rk_live_`), and a
separate permission pair (`user_api_keys:read|manage`, so an org admin managing
members' keys does not thereby gain platform-key power).

- `create(tenantId, userId, write)` → the row **plus** a one-time `value`. Wire:
  `POST /tenants/{tid}/users/{uid}/user-api-keys`.
- `update(tenantId, userId, id, write)` → the row, **without** a `value` — the
  secret is untouched. Wire:
  `PUT /tenants/{tid}/users/{uid}/user-api-keys/{id}` (ADR-100 D12).
- `list(tenantId, userId, opts?)` → paginated rows. Label + non-secret `prefix`
  only; the plaintext is never returned again.
- `revoke(tenantId, userId, id)` — soft revoke.

**`write` is ONE schema, shared by both verbs** (`{ label, uncapped,
permissionsCap?, ttlSeconds? }`), and `update` is a **PUT**, not a PATCH: it
**resets what it omits**. A caller changing only the cap must read the key first
and send `label` back unchanged. That is the
price of one schema instead of two, and it is deliberate — PATCH would make
`permissionsCap` and `uncapped` an order-dependent pair that can arrive
half-specified.

`ttlSeconds` is mutable on `update` (D13) and recorded in the audit log.
Widening on `update` — `uncapped` false→true, adding permissions, extending the
TTL — carries the same MFA step-up as the mint
(`user_api_keys.require_mfa_at_mint`) and the same ADR-097 §E BFF escort. It has
to: a key minted narrowly and then widened through an unguarded update would
make the mint's gate decorative.

A cap change takes effect at the **next token mint**. Access tokens already
issued keep the bound they were minted with until they expire. Narrowing is not
immediate; that is a property of the design, not a bug to fix.

`userId` MUST be the caller — keys are self-service, with no override: an admin
minting a credential that authenticates AS a member is impersonation by another
name, and ADR-039 is deliberately unbuilt.

**Changed in ADR-091**: the `user_api_keys.admin_mint_allowed` escape hatch is
REMOVED. It is no longer a config key at all — PATCHing it answers
`400 unknown_config_key` rather than being accepted and silently ignored.

Row DTO (code wins — the issuer response is authoritative):
`{ id, prefix, label?, orgId, uncapped, permissionsCap?, mintedMfaAt?,
createdAt, lastUsedAt?, expiresAt?, revokedAt? }`. All `*At` are unix seconds and nullable
except `createdAt`.

⚠️ **BREAKING, ADR-105: `orgScope` and `orgIds` are GONE from every SDK.** A user
API key is bound to exactly **one** org — the minting principal's own — and the
mint takes no org input at all. `orgScope: "all"` (every org in the realm the
holder belongs to, forward-inclusive) and multi-org `selected` allowlists are
both deleted, along with the realm knobs that gated them
(`user_api_keys.org_scope_default`, `user_api_keys.allow_all_orgs`, now inert).

A caller needing a credential across N orgs mints N keys — strictly better,
because revoking one then revokes one, and a key's compromise no longer spans
orgs.

Measured before deciding: **prod held 0 `user_api_keys` rows and `allow_all_orgs`
was off in every realm**, so there is no data migration. Zero rows is not zero
surface, though — this is a wire-contract change and the SDK types break.
An un-upgraded SDK keeps working (the issuer ignores unknown request fields and
announces them in a `Warning: 299` header since `v0.108.0`) and its keys become
single-org, which is the desired end state anyway.

- `orgId` is the ONE org this key mints into. It may briefly outlive the
  membership it depends on: revocation on membership loss is an async sweep and
  live membership is re-checked at every exchange, so a key can *list* an org it
  can no longer *mint into*.
- `uncapped` and `permissionsCap` are mutually exclusive: exactly one of the two
  describes the key. `uncapped: true` comes with an absent or empty
  `permissionsCap`; otherwise `permissionsCap` is non-empty. The server cannot
  store an empty cap at all (below).
- `mintedMfaAt` is load-bearing, not informational: key exchange is exempt from
  the realm MFA floor if and only if it is set.

#### 6.6.0 `uncapped` — authority is stated, never inferred (ADR-100)

**`uncapped` is REQUIRED on create and on update.** There is no default and no
third state:

| `uncapped` | `permissionsCap` | result |
|---|---|---|
| `true` | empty / omitted | an unrestricted key — all **current and future** permissions of the holder |
| `false` | non-empty | a key capped to exactly those entries |
| `false` | empty / omitted | `400` |
| `true` | non-empty | `400` — self-contradicting |

`uncapped: true` additionally needs the realm's `user_api_keys.allow_uncapped`,
which **defaults to false** — `403 uncapped_not_allowed` otherwise. Same shape
and same argument as `allow_non_expiring`: an unrestricted user credential
should be a conscious realm-level decision, not what you get by omitting a
field.

**Why the field exists.** Before ADR-100 a body of `{"label": "x"}` — the shape
every client produced when nothing was ticked — minted a key carrying the
holder's **full** authority, and on a `realmid`-audience key that is RealmID
admin authority. The direction was backwards from the intuition: *"I selected no
permissions"* granted everything. Worse, the same shape was the only way to ask
for an unrestricted key on purpose, so the server could not refuse the accident
without refusing the intent. Naming the state separates them.

**`uncapped` is forward-inclusive, and is NOT a shorthand for "everything I can
do today".** An operator who wants today's set frozen names today's permissions
explicitly. A console must not render an all-current selection as "All
permissions" either — that makes it visually indistinguishable from uncapped and
rebuilds the confusion in the display layer.

**Storage has three states and one of them is illegal.** The column is nullable:
`NULL` is uncapped, a non-empty array is exactly those entries, and `{}` is
refused by a CHECK constraint. The wire table above is that constraint mirrored,
so there is one validation path rather than two that can drift.

#### 6.6.1 Exchange — `auth.userApiKeyLogin`

`auth.userApiKeyLogin(apiKey, { tenantId? })` → the standard login result. Wire:
`POST /auth/login {grant_type: "user_api_key"}`. No inbound bearer — the key IS
the bootstrap credential. `tenantId` is required when the key's live scope
resolves to more than one org; omitting it then returns
`403 org_not_in_key_scope` rather than the SDK picking a blast radius.

The minted access token carries `amr: ["api_key"]` with **no** `mfa` entry, so it
can never satisfy a step-up gate. Errors: `401 invalid_credentials` /
`401 revoked_api_key` (revoked and expired share this envelope on purpose — the
two states are equivalent to a key holder), `412 user_api_keys_disabled`,
`412 mfa_required`.

#### 6.6.2 `permissionsCap` — a CAP, never a grant

**Effective authority is `permissionsCap ∩ the principal's live permissions`,
re-resolved per request.** A cap can therefore only ever UNDER-grant: demote the
holder and every key they hold shrinks with them.

The **name is a control, not decoration**. `permissions: ["reports:read"]` in a
decoded token reads like an OAuth grant and invites
`if (tok.permissions.includes(p)) allow` — the stale-scope hole. `permissionsCap`
makes that line look wrong. It is free to choose now and effectively impossible
later, since it is a wire field partners parse.

Two audiences, two vocabularies:

| | `aud = realmid` | `aud = <partner>` |
|---|---|---|
| Vocabulary | RealmID's own ADR-074 catalog | the partner's, **opaque to RealmID** |
| Validated at mint | yes → `400 unknown_permission` | shape only (count / length) |
| Enforced by | the issuer's gates | **the partner's backend** |

RealmID never pattern-matches, expands or orders these strings: no wildcards, no
hierarchy, no implied `*`.

**`CapAllows(claims, permission, liveResolver)` — required in every language.**

```
capAllows(claims, "reports:read", resolveLivePermissions)  // ts
CapAllows(claims, "reports:read", resolveLivePermissions)  // go / java
```

The signature **forces** the live-permission resolver as a required third
operand. That is the whole point: the insecure one-operand form — "does the cap
list this permission?" — is not expressible in our own API, so a partner cannot
implement the semantics we rejected by accident. `liveResolver` returns the
permissions the principal holds *right now*, from the partner's own store.

An **absent** `permissions_cap` claim means the token is not capped — it is not
key-derived, or it is derived from an uncapped key, which is still delivered by
omission. A **present-but-empty** claim means capped to nothing and denies
everything.

⚠️ **The issuer never emits `[]`** (ADR-100): `{}` is not a storable cap, and an
empty intersection at mint is a `403` rather than an empty claim. Every SDK
nevertheless keeps denying on a present-but-empty claim, and that branch must not
be tidied away — it is what a garbled or hostile claim arriving off the wire
lands on, and the only safe reading of *"I am capped, to something unreadable"*
is *"to nothing"*. We no longer produce the state; we still deny on it.

Returns false when the cap omits the permission, when the live set omits it, or
when the resolver errors. Failing closed on a resolver error is deliberate: an
unavailable live operand means the intersection is unknown, and the only safe
reading of an unknown intersection is empty.

**Honesty requirement, and it belongs in the partner guide too**: a partner with
no live permission model has nothing to intersect, and the cap becomes their whole
authority — precisely the stale-grant hole. For them the real controls are the
ones RealmID enforces: revocation, expiry, org pinning and the revoke sweep. Say
that plainly rather than implying the cap is self-securing.

### 6.8 Contact drift reviews — `realm.tenants.driftReviews.*`

When a returning user logs in with an identifier that differs from the
one on file (e.g. the IdP now asserts a new email), the server does not
silently mutate the contact. It enqueues a **drift review** and lets a
tenant admin decide. ADR-042.

- `list(tenantId, opts?)` — paginated. `opts: { userId?, cursor?, limit? }`
  (`limit` 1..200, default 50). Yields `DriftReview` rows:
  `{ id, contactId, userId, assertedValue, assertedMethod,
  assertedProviderUid, seenCount, firstSeenAt, lastSeenAt, status }`.
  `status` ∈ `"pending" | "accepted" | "rejected" | "superseded" | "expired"`;
  `*At` fields are unix seconds. Only `pending` rows are actionable.
- `accept(tenantId, reviewId)` — adopt the asserted value as the user's
  new contact (releases the old one). Returns
  `{ id, status: "accepted", acceptedValue, newContactId }`. A review
  that is already resolved, or whose value now collides, fails
  `RealmError(conflict)` (409).
- `reject(tenantId, reviewId)` — treat the drift as a different person:
  the asserting login is split off onto a fresh deactivated user and the
  original contact is left intact. Returns
  `{ id, status: "rejected", newUserId, originalValue }`.

### 6.9 Contact verifications — `realm.tenants.contactVerifications.*`

First-login step-up gate. When a user logs in for the first time on an
identifier slot that was recycled from a previously-released contact
(the 30-day hold from `updateContact`), the login is held `pending`
until a tenant admin approves it. ADR-042.

- `list(tenantId, opts?)` — paginated. `opts: { state?, cursor?, limit? }`
  (`state` defaults to `"pending"`; `limit` 1..200, default 50). Yields
  `ContactVerification` rows: `{ id, contactId, userId, method,
  providerUid, state, createdAt, expiresAt? }`. `state` ∈
  `"pending" | "active" | "rejected" | "revoked"`; `expiresAt` is
  present only while `pending`. A row also carries the optional, masked
  fields `contact_kind` (`email` | `phone` | `username`),
  `contact_value_masked`, `user_display_name`, `user_email_masked` and
  `asserted_identity` (`{ email_masked?, phone_masked?, display_name? }`);
  each is absent from an issuer that predates it and decodes to the
  language's zero value.
- `approve(tenantId, verificationId)` — admit the login; the contact
  becomes verified/active. Returns `{ id, state: "active" }`. Already
  resolved, or the active slot is taken → `RealmError(conflict)` (409).
- `reject(tenantId, verificationId)` — deny the login. Returns
  `{ id, state: "rejected" }`.

### 6.10 Identity-provider configuration — `realm.identityProviderConfig.*`

Realm-admin CRUD over the realm's login providers (Google, Microsoft,
Facebook, Apple). Distinct from the read-only **discovery** surface
(`realm.identityProviders(...)` / `Realm.IdentityProviders`, ADR-047)
that an SPA uses to list providers — this is the admin surface that
*defines* them. Authenticates with the platform token, like
`realm.roles.*`. The realm's own id is sent as `platform_id`
automatically; callers never pass it. An optional `tenantId` scopes a
provider to a single tenant within the realm.

An `IdpConfig` is `{ id, entityType ("realm"|"tenant"), entityId,
provider, clientType ("web"|"ios"|"android"|"desktop"|"other"),
clientId, allowedOrigins[], comments, config?, enabled, createdAt,
updatedAt }`.

`config` is a provider-specific **PUBLIC** config map (string→string,
never secrets) — e.g. the Firebase web config (`apiKey`, `authDomain`,
`projectId`, `appId`). It is echoed verbatim on the public **discovery**
surface so a browser SDK can bootstrap sign-in with no app-side config;
it is omitted from responses when empty.

- `list({ tenantId? })` — `GET /identity-providers`. Returns
  `{ items: IdpConfig[] }`.
- `create({ provider, clientType, clientId, allowedOrigins?, comments?,
  config?, tenantId? })` — `POST /identity-providers`. Returns the
  `IdpConfig`. `clientType: "web"` **requires** non-empty
  `allowedOrigins`; any other client type **requires** it absent.
  `provider_exists` (409) if a row for that scope/provider/clientType
  already exists.
- `update(id, { enabled?, clientId?, allowedOrigins?, comments?,
  config? })` — `PATCH /identity-providers/{id}`. At least one field
  required (`empty_patch` otherwise). A supplied `config` **replaces**
  the stored map wholesale (not merged). Returns the updated `IdpConfig`.
- `delete(id)` — `DELETE /identity-providers/{id}`. Returns
  `{ status: "deleted" }`. `provider_not_found` (404) if absent.

### 6.11 Service accounts — `realm.serviceAccounts.*` (ADR-071)

First-class machine identities inside a tenant: `users.kind =
"service"` rows that sign in via a `view_bff`-delivered OTP login
(mapping-1 — a human can never use that path) and by no sign-in method
a person uses. A cloud workload linked to the account signs in as it too
(§17; no released server has workload links yet). Provisioned active-from-birth (no invite
expiry, so the invite reaper never touches them) with a unique
email-shaped handle and any non-`owner`/non-`platform_api` role.

Surface — symmetric across go/ts/java, over
`/tenants/{id}/service-accounts` (owner/admin gated):

- `create(tenantId, { handle, role, displayName? })` — mints the
  account. `handle_taken` (409) / `invalid_role` (400) on conflict.
- `list(tenantId, opts?)` / `get(tenantId, id)` —
  `service_account_not_found` (404); operating on a human user via this
  surface fails `not_service`.
- Lifecycle: `suspend` / `unsuspend` / `revoke` (kill sessions) /
  `resetHandle` / `deactivate`.

**Login flow:** an owner/admin issues an OTP with
`otp.issue({ ..., deliveryMode: "view_bff" })` (§X.1) — the plaintext
comes back to the caller (the BFF/console) instead of being delivered
to the subject — hands it to the workload, which calls
`auth.serviceAccountOtpLogin(...)` (X.4b: one call to `/auth/token`, `tenant_id` required; owner
ruling Q3, 2026-10-29; `auth.otpLogin` is the people path). The minted session is `subject_type: "service"`
(`class="service"`, own refresh-TTL clamp) and carries
`initiated_by_user_id` — the owner/admin who minted the login OTP
(ADR-071 §8 attribution) — decoded on `Session` in all three SDKs.

### 6.12 App/source registry — `realm.sources.*` (ADR-072)

Platform-owned registry of the **apps/sources** allowed to log users
in, and with which methods (mapping-2: App↔Method; enforced by the
issuer at `aud`-resolution — a `client_id` is accepted only if its
source lists the method; a legacy empty-`app_id` row is unrestricted).
Single-kind invariant: a source is a *human* app or a *bot* app, never
both.

Surface — symmetric across go/ts/java, over `/sources`:

- `list()` / `create({ name, kind, allowedMethods, ... })` /
  `update(id, patch)` / `delete(id)`.
- `allowed_methods` must be compatible with the source's kind —
  violations fail `method_violates_kind` (400); missing rows
  `source_not_found` (404).
- A **human** app additionally registers its per-provider `client_id`s
  as `identity_providers` rows bound to the app (`app_id`, typed
  end-to-end incl. `@realm-id/web-admin`); once a provider has ≥1
  app-bound registration it flips to a **hard allow-list** (only those
  client_ids accepted). Firebase stays project-coarse (no per-app
  restriction, ADR-072 §4).

### 6.13 Signing keys — `realm.signingKeys.*`

Owner self-serve view + rotation of the realm's JWT signing keyring:

- `list()` — `GET /platforms/{id}/signing-keys`: the keyring
  newest-first (current key flagged) + the auto-rotation policy.
- `rotate()` — `POST …/rotate`: self-serve owner rotation; shares the
  server-side rate limiter with ops-initiated rotation.

Exposed as `realm.signingKeys` (go/ts/java) and `admin.keys`
(`@realm-id/web-admin`, reusing the ts client via
`@realm-id/sdk/internal`). **Distinct from** web-admin's pre-existing
`admin.signingKeys`, which is the base-realm **staff/ops** client over
`/admin/platforms/…` — `admin.keys` is the platform-owner surface.

### 6.14 Cross-realm integrations — `realm.integrations.*` (ADR-082/083)

A source platform publishes an **integration**; a target org **installs**
it, admitting a `kind=service` principal into the org that holds a chosen
service-typed role; the source platform then **mints** short-lived
target-realm access tokens against the installation. The model is
GitHub-App-shaped (register once → install per org). RI hosts no consent
screen — this surface **is** the consent surface, rendered by the
partner's own console (ADR-083 §5).

The client has two sides plus a mint. All three live on
`realm.integrations` (go/ts/java) and `admin.integrations`
(`@realm-id/web-admin`, reusing the ts client via `@realm-id/sdk/internal`).

**Source side** (the publishing platform, gated `integrations:read|manage`),
over `/platforms/{id}/integrations`. The platform is the SDK's own realm, so
these take no platform id (baked in, like `realm.roles.*`):

- `register({ slug, displayName, description?, homepageUrl?, listed? })`
  — `slug_taken` (409), `invalid_slug` / `display_name_required` (400).
- `list(opts?)` / `update(id, patch)`.
- `disable(id)` / `enable(id)` — reversible halt.
- `remove(id)` — permanent disable (NOT a cascade delete; target orgs'
  inbound history is preserved, ADR-083 §9). `integration_not_found` (404).

**Target side** (the installing org owner, gated `org_grants:read|manage`),
over `/tenants/{id}/integration-installations`:

- `install(tenantId, { integrationId, roleId })` — the `roleId` MUST name
  a role whose `assignable_to` is **exactly `["service"]`** (ADR-082 §7.1);
  anything else fails `role_not_service_typed` (400). Other 400s:
  `integration_disabled`, `role_not_installable` (owner/platform_api),
  `role_disabled`. `already_installed` (409), `integration_not_found` (404).
- `listInstallations(tenantId, opts?)` — the inbound-access list: who can
  act in my org, as what, last used, mint count. This is the sole way a new
  owner discovers foreign access inherited across an ownership transfer
  (ADR-082 §7.4), so consumers should surface a non-zero count at transfer.
- `uninstall(tenantId, installationId)` — revokes the edge; future mints
  fail. Live access tokens are NOT revoked (signature-verified) — the
  exposure is bounded by the fixed 600 s token TTL (ADR-083 §4.4).

> ⚠️ **UNRELEASED (R34, R47, R67.2; see §14.8): the direct mint below is REMOVED.** The source's
> `rk_live_` key no longer mints a token on `/auth/login` (`login_grant_removed`). The flow is: the
> source platform's BFF mints a 5-minute single-use install pass (`ip_…`) with its own platform
> token and NO actor (`POST /integrations/installations/{id}/pass`, valid only for an existing,
> unrevoked install); it POSTs the pass to the TARGET's `integration_token_endpoint`; the target's
> handler calls the token endpoint with the TARGET's platform token in `Authorization` and the pass
> in `X-User-Token` (the pass is the carried actor). The base realm is not an integration target
> (R68.2). SDK symbol names for the pass mint are not chosen yet [inferred]. The text below
> describes the shipped (pre-release) behaviour, including the error codes, most of which carry over.

**Mint** (the source platform's server, authenticated by its own
`platform_api` key — NOT a user/session token; REMOVED, see the box above):

- `mintToken({ apiKey, installationId, sourceOrgId })` →
  `{ accessToken, expiresIn }`. Sends
  `POST /auth/login { grant_type: "integration_installation", api_key,
  installation_id, source_org_id }`. **Returns an access token only** — no
  refresh, fixed `expiresIn` of 600 s. This is deliberately NOT a
  token-manager credential: the token cannot refresh, so the caller
  re-mints (and may cache for < `expiresIn`). `source_org_id` is required
  and stamped into the token + target-org audit, but is caller-asserted /
  unverified (ADR-082 §7.6). Errors: `key_class_mismatch` (401, not a
  platform key), `installation_not_found` (404, incl. a key from the wrong
  realm — no cross-realm existence oracle), `installation_revoked` /
  `role_unavailable` (403).

### 6.15 Membership self-service — `realm.me.*` (ADR-092)

The caller acting on their OWN memberships: settle the single-tenant
picker, decline an invitation, leave an org. Purely additive — no
existing call changed.

**Who authorizes.** Every route here is authorized by the END USER, never
by the platform credential alone; there is no path parameter naming
someone else and no admin override. UNRELEASED (R60, `### Breaking`): the
former **direct** mode, where the user's access JWT was the wire bearer
(`userBearer` / `MeAuth{UserBearer}` / `MeAuth.bearer(...)`), is REMOVED.
One mode remains:

- **BFF (escort form)** — the realm's platform token is ALWAYS the bearer and the user's
  **verified** access JWT rides as `X-User-Token`
  (`userToken` / `MeAuth{UserToken}` / `MeAuth.onBehalfOf(...)`; in Go,
  `WithUserToken(ctx, jwt)` also supplies it).

There is **no user-id mode**. A bare `X-On-Behalf-Of-User` is not an
identity — the issuer removed that in v0.66.0 and answers
`401 x_user_token_required` until the release, then `403 actor_required` (R78).

**`me.chooseTenant({ tenantId })`** → `{ tenantId, status: "chosen",
released }`, `POST /me/tenant-choice`. Answers the §4.1 picker:
`tenantId` is the membership to **KEEP**; the caller's other memberships
in that realm are given up. They are **suspended, not deleted** — a
login-time picker is a fast decision made under mild pressure and should
not be the most destructive operation in the product, so an admin can
restore one and `me.leave` remains the deliberate way out. Their sessions
ARE revoked, otherwise the person keeps working in an org they just gave
up until a token expires. Errors: `tenant_required` (400),
`owner_cannot_be_revoked` (409 — the caller owns another org;
`tenants.owner_user_id` is NOT NULL so releasing it would strand the org,
and ownership must be transferred (ADR-076) first; checked BEFORE
anything is mutated, so a refusal never leaves the caller partially
reconciled), `single_tenant_not_required` (409 — the realm does not
require single-tenant membership, so there is nothing to settle), 404.

**`me.acceptInvitation({ tenantId })`** → `{ tenantId, status:
"accepted" }`, `POST /me/invitations/{tenantId}/accept`. Accepts a
**pending** invitation: the lifecycle row is stamped `accepted` and the
membership becomes `active`.

The mirror of `me.rejectInvitation`, and the reason both exist: a realm on
`invitation_acceptance: "explicit"` (see §6.1's realm config) no longer
activates an invitation implicitly at login, so a decline path with no
matching accept path would leave an invitee able to say no and unable to
say yes. On a realm using the default `"auto"` mode this still works — it
settles a row the invitee's next sign-in would have settled anyway.

The lifecycle row is written BEFORE the membership is activated, which is
the concurrency control: `Respond` is the only operation that can lose a
race against a simultaneous reject or an inviter's revoke, so activating
the membership first would let a rejected invitation still grant access.
Errors: `not_invited` / `not_pending` (409),
`invitations_unavailable` (501), 404 (same non-oracle 404 as below).

**`me.rejectInvitation({ tenantId })`** → `{ tenantId, status:
"rejected" }`, `POST /me/invitations/{tenantId}/reject`. Declines a
**pending** invitation. Only an offer can be declined — an active member
wanting out uses `me.leave`, and the server keeps the two apart rather
than letting a stray reject silently end a live membership. The outcome
is recorded, not deleted, and the live-invite unique index is partial, so
the tenant MAY invite the same person again later. Errors: `not_invited`
/ `not_pending` (409), `invitations_unavailable` (501 — the issuer runs
without an invitation-lifecycle store), 404. The 404 deliberately does
not distinguish "no such tenant" from "not yours": that difference would
make the route an existence oracle for tenant ids.

**`me.leave({ tenantId })`** → `{ tenantId, status: "left" }`,
`POST /me/memberships/{tenantId}/leave`. Ends the caller's own
membership. This is the recovery path out of a picker-induced suspension,
which is why it is authorized by the caller's realm session and not by a
session in the tenant being left — requiring the latter would demand the
very access it recovers from. Sessions for that membership are revoked.
Errors: `owner_cannot_leave` (409 — same NOT NULL rule as
`owner_cannot_be_revoked`, transfer ownership first), `already_left`
(409), 404.

**Error-code taxonomy.** All seven codes above are registered in §3.1's
known set in every language, so they reach `error.code` instead of
collapsing into the generic 409 `conflict` — each carries a distinct
remedy and they are indistinguishable by status alone.

### 6.16 Phone-code channels — `realm.messaging.*` (ADR-115; issuer spec `0.60.0`)

Bring-your-own delivery for phone sign-in codes. The realm saves its OWN provider account, and
RealmID sends that realm's SMS and WhatsApp codes only through it. Authenticates with the platform
token, like `realm.config.*`; the realm's own id is sent as `{id}` automatically. The gate is the
realm permission `platform:config` (admins and bots that hold it included), the same as the config
PATCH. Missing it is `403 forbidden`.

```
PUT    /platforms/{id}/messaging/{channel}     save (replaces the whole row)
GET    /platforms/{id}/messaging/{channel}     read the non-secret config and status
DELETE /platforms/{id}/messaging/{channel}     remove  -> 200 {"status":"deleted"}
```

`channel` is `"sms"` (provider Twilio) or `"whatsapp"` (provider Meta Cloud API).

**Save body, `sms`:** `account_sid` (`AC…`); EXACTLY ONE auth form: `auth_token`, OR
`api_key_sid` + `api_key_secret` (preferred: a key is revocable on its own); EXACTLY ONE sender
form: `from_number` (strict E.164) OR `messaging_service_sid` (`MG…`). **Save body, `whatsapp`:**
`phone_number_id`, `waba_id`, `access_token` (a System User token), `template_name`,
`template_language` (e.g. `en`, `en_US`); the template is an APPROVED authentication template with
a copy-code button, created by the partner in its own WhatsApp Business Account. `provider` may be
sent (`twilio` / `meta`) and must match the channel. A field of the other provider, or a broken
exactly-one-of rule, is `400 invalid_channel_config` naming the field. So is a secret
(`auth_token`, `api_key_secret`, `access_token`) shorter than **20 characters** (real ones are 32+;
the 4-character `secret_hint` must stay a small part of the value). The SDKs do not pre-check this;
the issuer is the authority.

**Secrets are write-only.** `auth_token`, `api_key_secret` and `access_token` exist ONLY on the
write type of every SDK; no read type has them, so a read can never echo one back by accident.

**Save validates first.** RealmID asks the provider whether the credentials work, WITHOUT sending
a message, before storing anything. A refusal is `422 channel_validation_failed` carrying the
provider's reason, and nothing is stored. A save that succeeds returns the read shape with
`status: "operational"`.

**Read shape:** `channel`, `provider`, the non-secret fields that were saved (`account_sid`,
`api_key_sid`, `from_number`, `messaging_service_sid`, `phone_number_id`, `waba_id`,
`template_name`, `template_language`), and:

| Field | Meaning |
|---|---|
| `secret_hint` | The last 4 characters of the primary secret, so an operator can tell which credential is saved. Never more. |
| `status` | `operational` or `failing` (below). |
| `status_reason` | Why it went `failing`, in the provider's words, never a secret. Null when operational. |
| `status_changed_at` | When `status` last changed. |
| `validated_at` | When the credentials last passed a validation call. Null if never. |
| `updated_at` | When the credentials were last saved. |

`GET` on a channel with nothing saved is `404 channel_not_configured`. `DELETE` is idempotent:
removing a channel that is not saved succeeds the same way, with the usual `{status}` body.

**`operational` and `failing`.** A channel is `operational` when it was saved, passed validation,
and no configuration-class send failure has happened since. A configuration-class failure (a
revoked token, a number the account does not own, an unapproved template, a suspended account)
flips it to `failing` and HIDES it from discovery (§4.1.4a) until the realm re-saves it or the
issuer's background re-check, which runs every 10 minutes and sends no message, finds it working.
A transient provider failure never hides a channel. While `failing`, `otp.issue` answers
`503 delivery_unavailable` with `details.channel` (§3.1) and sends nothing.

| Language | Surface |
|---|---|
| Go | `Realm.Messaging.PutSMS(ctx, TwilioChannel{…})`, `.PutWhatsApp(ctx, WhatsAppChannel{…})`, `.Get(ctx, channel)`, `.Delete(ctx, channel)`; read type `MessagingChannel`; channel constants `MessagingChannelSMS` / `MessagingChannelWhatsApp`. |
| ts (`@realm-id/sdk`) | `realm.messaging.putSms(body)`, `.putWhatsApp(body)`, `.get(channel)`, `.delete(channel)`; snake_case wire field names; read type `MessagingChannel` (timestamps are RFC3339 strings, `status_reason` / `validated_at` are `null` when unset); `TwilioChannel` / `WhatsAppChannel` are the only types with secrets. `@realm-id/web-admin` exposes the same client as `admin.messaging`. Helpers: `isInvalidChannelConfig` / `isChannelValidationFailed` / `isChannelNotConfigured` / `isPhoneOtpRateLimited`, `phoneOtpConfig(config)` → `PhoneOtpConfig \| undefined`, `offersPhoneLogin(discovery)`; `@realm-id/web`: `ProvidersResponse.phoneChannels` (absent ≠ `[]`) and `offersPhoneLogin`. |
| java | The same four operations and the same read/write split, added by the java release. |

Every save and delete is audited on the issuer (the audit row carries the actor and the
`secret_hint`, never the secret). **The accepted risk, for a partner's own review:** a holder of
`platform:config` can point the realm's sender at an account they control and read the codes in that
account's message log, so grant `platform:config` accordingly.

**Sending a sign-in code to someone who is not signed in** goes through the same channels:
`auth.sendLoginCode` (§X.4a, issuer ADR-116, NOT RELEASED). Its codes and limits are in §3.1 and
§6.5.

## 7. Pagination

Every list endpoint returns a paginated iterator. The SDK fetches one
page at a time and yields items lazily.

**Wire shape (server contract):** every paginated response is
`{ items: [...], next_cursor: "..." | null, has_more: boolean, total?: number }`.
SDKs **reject** any other shape — surfaces hidden behind that uniformity
must not vary across endpoints.

**`has_more` is the truncation signal, and it is the ONLY honest one.** It is
not derivable from `items`: a page that fills exactly to the limit may or may
not be the last, and `total` is an estimate on some endpoints. A caller asking
"was this list cut short?" reads `has_more`, never `len(items)` and never
`total`. It is also the PAGER'S TERMINATOR, ahead of `next_cursor` — a server
answering a stale non-empty cursor alongside `has_more: false` has said stop,
and every SDK's page walk honours that.

`has_more` is **newer than the envelope itself**. Where a server omits the key
the SDKs derive it from `next_cursor` (non-empty ⇒ more), which is exactly right
for every pre-`has_more` endpoint: they emit a cursor precisely when another
page exists. Absent is therefore never conflated with `false`.

**A list method returns the PAGER, never a bare array.** A method that returns
only `items` cannot express truncation at all, so its caller silently sees page
one and believes it saw everything. Four methods carried that defect through the
three releases that added real SQL pagination beneath them — `sources.list`,
`serviceAccounts.list`, `userApiKeys.list` and `apiKeys.list` — and all four now
return the paginated shape. Adding a `has_more` field would not have been
enough; the envelope has to reach the caller.

- **TypeScript:** returns an `AsyncIterable<T>`. Idiomatic usage:
  ```ts
  for await (const tenant of realm.tenants.list()) { ... }
  ```
  Each call to `.list()` also exposes `.page({ cursor?, limit? })` for
  manual paging.

- **Go:** returns a typed cursor object. Idiomatic usage:
  ```go
  it := realm.Tenants.List(ctx, nil)
  for it.Next() { t := it.Item() ; ... }
  if err := it.Err(); err != nil { ... }
  ```

- **Java:** returns a `Stream<T>` lazily backed by an `Iterator`.
  ```java
  realm.tenants().list().stream().forEach(t -> { ... });
  ```

**Every SDK carries a decode → RE-ENCODE round-trip test over this envelope.**
A decode-only assertion ("the field arrived") passes whether or not the field is
carried onward, and that is not a hypothetical: `go/v0.53.0` deleted
`credential_methods` from discovery because the BFF decoded an SDK type and
RE-SERIALISED it, while every layer's own suite stayed green. Any consumer that
re-emits a page is the same shape of risk, so the guard is a round trip or it is
nothing.

## 7.5 Admin surface (`realm.admin.*`)

Read-only aggregates for the RealmID admin console (ADR-048). All four
endpoints are gated **server-side** on base-realm staff (a base-realm
admin-user JWT or a service JWT scoped to the base realm). The SDK
does **not** gate locally — it forwards the platform-token bearer and
surfaces the API's `403 forbidden` envelope as the standard
`RealmError(forbidden)`. Cursor pagination follows §7 (opaque base64
offset cursor; `next_cursor: null` signals the last page).

> **Not a partner surface.** A partner realm can only ever receive
> `403 forbidden` here, however the call is authenticated — the gate is on
> base-realm staff, not on a scope a partner can be granted. It is specified
> (and shipped in every runtime) because the RealmID console consumes the same
> packages partners do. The partner-facing warning lives in
> `docs/partner-integration-guide.md` §6.6.

Surface — symmetric across runtimes:

- `admin.listPlatforms(opts?)` → `AdminPlatformsResponse`
  Wraps `GET /admin/platforms`. Filters: `q`, `status[]`, `signupMode[]`,
  `domain`, `ownerUserId`, `hasCustomDomain`, `createdAfter`,
  `createdBefore`, `lastActivityAfter`, `lastActivityBefore` (all unix
  seconds), `sort`, `cursor`, `limit` (1..200, default 50). Multi-value
  filters are sent as comma-joined values; the server accepts both
  comma-separated and repeated-param forms.

- `admin.stats()` → `AdminStats`
  Wraps `GET /admin/stats`. Server caches for 30s.

- `admin.listEvents(opts?)` → `AdminEventsResponse`
  Wraps `GET /admin/events`. Filters: `platformId`, `tenantId`,
  `actorId`, `kind[]`, `since`, `until` (unix seconds), `cursor`,
  `limit`.

- `admin.search(q, limit?)` → `AdminSearchResponse`
  Wraps `GET /admin/search`. Typeahead over platforms + tenants. Not
  paginated — server caps `limit` at 25 (default 10).

- `me.search(q, opts?)` → `MeSearchResponse` (**`@realm-id/web-admin` `MeClient`; ADDED
  2026-12-21, BUILT in web-admin 0.32.0, UNRELEASED; shape follows the issuer ADR amendment of 2026-12-21, ADR-048 § Amendment,
  issuer commit `3dcc1ed9`).** Wraps `GET /me/search?q=…&limit=…`, the console's Cmd K search for
  any signed-in person, staff included; `admin.search` above stays staff only and unchanged. It
  returns only what the caller can open: platforms where the caller holds an active membership in the
  platform's admin tenant, that platform's organizations when that membership's permissions include
  `tenants:read` (`via: "platform"`), and organizations the caller is an active member of
  (`via: "membership"`, which wins when both apply). Never people, user rows or contacts.
  - `q` is sent as given (the issuer trims it; a blank `q` answers `200` with no items).
    `opts.limit`: 1 to 25, default 10; the issuer answers a value above 25 as 25. No cursor, not
    paginated.
  - Auth: the platform token as the bearer and the person's token as `X-User-Token` (human only):
    a bare platform token is `403 actor_required`; an API-key or service-account session is
    `403 not_available_to_api_keys`; also `401 invalid_bearer` / `unauthorized` /
    `platform_bearer_required` / `x_user_token_invalid`, `403 user_suspended` / `tenant_disabled`,
    `400` for bad paging parameters, `503` on a failed read (never a partial list).
  - Response (wire names verbatim, as `MyContact`; issuer `swagger.yaml` `MeSearchResponse`,
    `MeSearchItem`):

    ```
    MeSearchResponse { items: MeSearchItem[] }          // at most 25
    MeSearchItem { kind: "platform" | "organization",
                   id,                                   // realm id (platform) | tenant id (organization)
                   display_name,
                   slug?,                                // platforms only
                   tenant_code?,                         // organizations only, absent when none (ADR-128)
                   platform_id?, platform_display_name?, // organizations only
                   via?: "platform" | "membership" }     // organizations only
    ```
  - Order is the issuer's (prefix match first, then platforms before organizations, then display
    name, then id); the SDK does not re-sort.

Response shapes (JSON wire, identical in all SDKs):

```
PlatformSummary { id, display_name, slug, status, signup_mode,
                  domains[], owner { user_id, name, email },
                  tenants_count, users_count,
                  last_activity_at (unix s), created_at (unix s) }
AdminPlatformsResponse { items: PlatformSummary[],
                         next_cursor: string | null,
                         total: int }
AdminStats { platforms_count, tenants_count, users_count,
             sessions_active, events_24h }
AuditEvent { id (int64), occurred_at (unix s), kind,
             actor_user_id?, actor_label?,
             platform_id?, tenant_id?,
             target_type?, target_id?,
             summary? }
AdminEventsResponse { items: AuditEvent[],
                      next_cursor: string | null }
SearchHit { type: "platform" | "tenant", id, label,
            sublabel?, platform_id? }
AdminSearchResponse { items: SearchHit[] }
```

The cursor is opaque (base64-encoded offset). Callers must forward the
returned `next_cursor` verbatim on the next call; tampered or invalid
cursors are silently treated as the first page.

### 7.6. Partner audit-event feed (ADR-055)

The partner-facing slice of the same `audit_log` exposed at
`/admin/events`. Scoped (and forced) to the platform the SDK is
authenticated for — the SDK passes the configured `realmId` into the
URL path and the server ignores any query-string `platform_id`, so
a caller cannot read another platform's events.

Auth: either the platform-token bearer (the SDK's default) or the
platform admin user JWT.

Surface (matches across all SDKs):

- `auditEvents.list(opts?)` → `AuditEventsResponse`
  Wraps `GET /platforms/{id}/audit-events`. Filters: `tenantId`,
  `actorId`, `kind` (repeatable), `since` / `until` (unix seconds,
  half-open), `cursor`, `limit` (default 50, max 200). The cursor is
  opaque; forward `next_cursor` verbatim until null.

Response shape (identical in all SDKs):

```
AuditEventsResponse { items: AuditEvent[],
                      next_cursor: string | null }
```

`AuditEvent` is the same shape as in §7.5.

**Retention** is 400 days server-side; partners pulling for long-term
compliance archives should pull at least quarterly. **No backfill** —
the feed begins at the moment the endpoint was deployed.
**Push delivery** (webhooks / event streams) is **not** on the v1
roadmap.

## 8. HTTP wire conventions

- **Auth header:** `Authorization: Bearer <token>`. The token is a
  short-lived platform access token (§4.0, ADR-051) on EVERY call (R60,
  UNRELEASED). A user-context call (e.g. `listSessions`) sends the user's JWT
  in `X-User-Token` beside it; a user JWT as the bearer is
  `401 platform_bearer_required` (§14.10). It is never a platform refresh token — ADR-089
  withdrew it, and `POST /auth/token` refuses such a session with
  `401 m2m_refresh_withdrawn`. The raw API key never travels in
  `Authorization`; on
  the bootstrap call it lives only inside the body of `POST
  /auth/login` with `grant_type: "platform_api_key"`.
- **Origin header:** SDK auto-attaches `Origin` on every auth call,
  derived from the realm's claimed domain via `realm.info()`. Override
  per-call (`auth.login({ origin })`) or globally
  (`createRealm({ origin })`).
- **Content type:** `application/json` on all request and response bodies.
- **Idempotency:** SDK does not insert idempotency keys; partners may
  pass-through via a future `requestOptions.idempotencyKey` (deferred).

## 9. Logging / observability

The SDK accepts a **logger interface** at construction. No-op by
default. Idiomatic per language:

- **TypeScript:**
  ```ts
  interface Logger {
    debug(msg: string, meta?: Record<string, unknown>): void;
    info(msg: string, meta?: Record<string, unknown>): void;
    warn(msg: string, meta?: Record<string, unknown>): void;
    error(msg: string, meta?: Record<string, unknown>): void;
  }
  createRealm({ ..., logger: console });           // works
  createRealm({ ..., logger: pino() });            // works
  ```
- **Go:** `*slog.Logger` (Go 1.21+). `logger: slog.Default()` typical.
- **Java:** `java.lang.System.Logger` (built-in, JDK 9+). No SLF4J dep
  forced on consumers.

Events the SDK emits at each level:

| Level | Event                                       |
|-------|---------------------------------------------|
| debug | every outbound HTTP request + response      |
| debug | JWKS cache hit / miss / refresh             |
| info  | platform login + access-token refresh (§4.0)|
| warn  | retry-after responses, cache eviction       |
| error | verify failure, network failure (with code) |

Raw API keys, refresh tokens, and access tokens are **never** logged.
Only the first 6 chars of any bearer credential appear in messages.

## 10. Middleware

Each SDK ships an HTTP middleware adapter for the language's standard
web stack. The middleware is the recommended way to integrate Realm ID
into a partner application — partners do not normally call `auth.login`
or `verify` directly; the middleware does that for them.

| Language    | Adapter                                  |
|-------------|------------------------------------------|
| TypeScript  | Connect-style `(req, res, next) => void` (works with Express, Polka, Connect; thin wrappers shipped for Hono / Cloudflare Workers). |
| Go          | `func(http.Handler) http.Handler`        |
| Java        | `jakarta.servlet.Filter` (`RealmFilter`). Works in Spring MVC / Boot unchanged. There is **no** Spring Security adapter and no sibling artifact — §11.5 gives the reason. |

> This row promised "a Spring Security adapter as a sibling artifact" until
> 2026-10-01. None was ever built, and §11.5 already said there is no
> Spring-native adapter (the SDK takes zero external dependencies). §11.5 was
> right; this row was corrected to match it.

**`Retry-After` relay.** The go, ts and java (`RealmFilter`) middlewares relay
the issuer's `Retry-After` header to the browser on every response they answer
from an issuer response that carries it, for the calls the middleware makes to
the issuer for that browser request (for example a `429`). The browser
response carries the same value even when the middleware maps the status to
another one (for example `401` to `503` on the refresh route). The SDK's own
JWKS key fetch is excluded: its failure is a `401 jwks_fetch_failed` without the
header. Go `0.79.0`; ts and java: the next release after ts `0.65.0` / java
`0.62.0`. An issuer answer with no `Retry-After` produces none.

### 10.1 Behavior

For every inbound request, the middleware:

1. **Exempt path?** If the request path matches `exemptPaths` (glob list,
   default `["/health", "/public/*"]`), pass through with no auth touched.

2. **Login route?** If `method + path` matches the configured login
   endpoint (default `POST /login`), the middleware **handles the
   request** — it reads `{ method, providerToken }` from the body
   (custom claims are NOT accepted on login; see §4.1 — since 2026-11-14 a body
   carrying `custom_claims` / `customClaims` gets `400 custom_claims_not_accepted`,
   `SPEC10_1_4_no_client_claims`), calls
   `realm.auth.login(...)`, returns the refresh token per
   `tokenDelivery` (cookie or body — see §10.2), and the access token
   in the JSON body along with `{ expires_in, user, tenants }`.
   On a 412 `mfa_required`, the response is `200` with body
   `{ status: "mfa_required", mfa_challenge_token, methods }` so SPAs
   can branch without `fetch` rejecting on the 4xx.

3. **Logout route?** If `method + path` matches the logout endpoint
   (default `POST /logout`), middleware reads every refresh-token candidate
   (cookie or body per `tokenDelivery`), calls `realm.auth.logout(...)` for
   each, clears the cookie if applicable, returns `{ status: "ok" }`. The
   middleware logout route reads `all` from the request body (both cookie and
   body mode; boolean `true` only) and passes it to the issuer logout for every
   candidate. An issuer older than Issuer A ignores it and ends only one session.
   On `all: true`, every middleware's logout route MUST send `all: true` to
   the issuer for every candidate and answer with the issuer's result, so
   "sign out everywhere" ends every session of the user. Any other
   value of `all` (absent, `false`, `"true"`, `1`) is treated as not set.

   **3a. The logout revokes the SESSION, keyed by the refresh-token holder
   (owner rulings 2026-10-01, v0.63.0).** The session to revoke is
   named by the ISSUER, not by the caller's access token:

   1. For each refresh-token candidate, `realm.auth.logout(...)` calls the
      issuer's `POST /auth/logout` with that refresh token. From Issuer A the
      issuer's response carries the session's id as **`sid`** (additive; with
      `all: true` it is the presented token's session). With `all: true` the
      response ALSO carries **`revoked_sids`** (a list of every session the
      call ended, additive, Issuer A; owner ruling 2026-10-01).
   2. **Response carries `sid` and/or `revoked_sids`** → for EVERY id in
      `revoked_sids`, plus `sid` (de-duplicated), call `tokens.revokeSession(id)`
      (§6.7.2) and, when configured, `Config.Revocation.Revoke(id, now + H)`
      (§6.7.6), so the user's other sessions stop working in this app at once.
      **`revoked_sids` absent** (an older issuer, or `all` not set) → exactly
      the `sid`-only behaviour; an empty or non-list value is ignored.
      `auth.logout` (§4.4) does the same.
      Every access token of that session is then refused by step 6a, in every
      tenant, from every client — including one that sent no bearer (today's
      `@realm-id/web`, mobile apps, custom SPAs).
   3. **No `sid` in the response** — an issuer older than Issuer A (prod
      `v0.126.0` today), or the issuer call failed → fall back to the request's
      `Authorization: Bearer <t>` **only if `t` passes the full `verify()`,
      expiry INCLUDED** (and §5.1/§5.1.1); then `tokens.markRevoked(t)` and the
      `Config.Revocation` push on its session key. Otherwise **revoke nothing
      locally**; the issuer-side logout still happens.
   4. The cookie is cleared as before; the response is `200 { status: "ok" }`.
      **Logout never 401s** — a missing, failing or expired bearer is ignored.

   - **Why not the bearer first.** v0.63's draft revoked by a bearer verified
     with expiry IGNORED. Anyone holding any old access token of a live session
     — from a log, weeks old — could then `POST /logout` with it and log the
     user out of this app, repeatedly. Keying on the refresh-token holder
     removes that; the fallback's non-expired rule bounds the residual to a
     token that is still live (≤ its access TTL), which already grants
     everything a logout takes away.
   - **Verify, never peek.** An unverified `sid` would let anyone who knows a
     session id revoke it in this app.
   - **The same rule in `auth.logout`.** `AuthClient.Logout` (go
     `auth.go:1077-1104`, ts `auth.ts` ~1008, java `AuthClient.java` ~620) does
     steps 2-3 itself, so a partner BFF calling it directly gets the same
     behaviour; its `LogoutRequest.AccessToken` is now only the step-3
     fallback, and is VERIFIED there (v0.62 peeked it). Signatures unchanged.
   - Go today: `handleLogout` (`go/middleware.go:560-572`) never touches
     `Tokens`; ts `handleLogout` and java `RealmFilter` likewise.
   - The browser SDK sends its current access token on `POST /logout`
     (`web/BFF-SPEC.md` § Logout) so the step-3 fallback has something to use
     against an older issuer. Today it sends none
     (`web/packages/core/src/realm.ts:453-458`).

4. **Refresh route?** If `method + path` matches the refresh endpoint
   (default `POST /token`), middleware reads the refresh token + body
   `{ tenant_id }`, calls `realm.auth.token(...)`, and
   returns `{ access_token, expires_in, tenant_id, role }` (refresh
   rotated via cookie or body per `tokenDelivery`).

   **`SPEC10_1_4_no_client_claims` (owner ruling 2026-11-14).** A
   request body that carries a `custom_claims` or `customClaims` key, with ANY
   value (`null`, `{}` and a non-object included), is answered
   `400 { error: { code: "custom_claims_not_accepted", message: "custom claims are
   set by the server's customClaims handler, not by the client" } }` before the
   issuer is called and before the step 4a lock is taken; the refresh token is
   not consumed. **The same refusal applies on every middleware route that
   mints: login (step 2), refresh (step 4), MFA verify (step 5) and recovery
   (step 5a)** — issuer ADR-065 AF-065.2's "browser-facing middleware route",
   read as the routes that can mint. Logout (step 3) ignores the key: it mints
   nothing, and a logout must never fail. The
   claims minted are those of the §10.2 `customClaims` handler, called with the
   `(tenantId, userId)` the refresh resolves, on the same lane that fills
   `productRoles` and `scope` (`go/derived_claims_refresh.go`,
   `ts/src/derived-claims-refresh.ts`), so custom claims and derived claims
   ride ONE token. Refusing rather than ignoring is deliberate: a silently dropped claim reads
   as "honoured" to the client that sent it.

   **4a. One refresh per refresh token at a time; a loser receives the
   winner's outcome (owner ruling 2026-10-01, v0.63.0).** Refresh
   tokens are one-time-use and reuse revokes the session (ADR-031). Today Go's
   `handleRefresh` (`go/middleware.go:575-660`) takes no lock, so two tabs
   presenting one cookie both reach the issuer and the session dies (RCA in
   `DECISIONS.md` 2026-10-01). The algorithm mirrors the reference BFF
   (`api/internal/middleware/refresh.go:100-160`):

   - **Key** = `hex(sha256(first refresh-token candidate))`, in the order the
     route already reads candidates. Two tabs sharing a cookie jar produce the
     same key.
   - **Fingerprint** = `tenant_id`. Stored with the outcome.
     **`SPEC10_1_4a_fingerprint` (2026-11-14):** it no longer includes
     `custom_claims`, because a request can no longer carry any (step 4); the
     handler's output is a function of `(tenantId, userId)`, and the user is
     fixed by the refresh token the key is derived from. A "different
     fingerprint" below therefore means another tenant or an MFA-verify winner.
   - **Winner** (`AcquireRefreshLock(key, 15s)` returns acquired):
     1. If `GetRefreshResult(key)` holds an outcome (a request that lost the
        previous winner's response, e.g. a reload), answer from it exactly as a
        loser would (below): an error outcome -> that error; same fingerprint ->
        the stored outcome; a different fingerprint -> the `503 retry` hand-over
        of its rotated token (a CARRIED failure, `SPEC4_2_carry_all` rule 3, is
        such a hand-over too, never the other tenant's error). A winner never returns tokens minted for a
        different fingerprint, and never mints while an outcome for the key is
        stored. **A store ERROR on this read answers `503` "session store
        unavailable" and never mints** (go `0.64.2`; before it, any read error was
        treated as "no outcome" and the winner re-presented a spent token).
     2. Otherwise run the existing candidate loop and `enrichRefreshMint` on a
        context **detached from the request** and bounded at **10 s**, so a
        client disconnect cannot abort a rotation the issuer already performed.
     3. Store the **outcome** — the mint result, or the error — with the
        fingerprint: `PutRefreshResult(key, …, 5s)`, under a FRESH context
        (detached from the request AND from the mint's bound, itself bounded at
        2 s) — never the context that just hit its deadline, which a
        ctx-honouring store would reject, losing the rotation. Errors are stored too: a
        loser retrying a refresh the issuer already consumed would be a reuse.
     4. On success, step 4b. Release the lock. *Respond*.
   - **Loser** (not acquired): wait for the winner's outcome — in-process, on
     its completion; with a shared store, `GetRefreshResult` every **50 ms**, at
     most **60** tries (3 s). Then:
     - **same fingerprint** → *Respond* with the winner's outcome (same tokens,
       same `Set-Cookie`, or the same error);
     - **different fingerprint** (another tenant, or an
       MFA-verify winner — below) → the loser **does not mint**. If the
       winner's outcome was an error that carries no rotated token, the loser
       responds with it; an error that CARRIES one (`SPEC4_2_carry_all` rule 3,
       2026-11-14) takes the same hand-over as a success. Otherwise it
       answers **`503 { error: { code: "server_error", message: "refresh
       superseded, retry" }, retry: true }`** and hands over the winner's
       ROTATED refresh token exactly as the winner's response did — the same
       `Set-Cookie` in cookie mode, `refresh_token` in the body in body mode.
       The client retries with the token it then holds, and the retry is an
       ordinary winner keyed on that token, which mints for the loser's tenant
       and records (step 4b).
       **Why not chain** (the draft did): a chained loser rotated R1 → R2 and
       set R2 while the winner set R1; a browser that processed the winner's
       `Set-Cookie` LAST kept the spent R1, and once the 5 s window passed the
       next refresh was reuse and killed the session. Both responses now set
       the SAME token, so their order cannot matter; and "a loser does not
       record" (step 4b) holds without exception, because a loser never mints.
       The residual: the retry's response (R2) could still be overtaken by the
       winner's response (R1) only if the winner's response is delayed by more
       than the client's whole retry round trip; within the 5 s window even
       that heals (a presenter of R1 gets the retry's stored outcome).
       `@realm-id/web` v0.63 never reaches this branch — its Web Lock is per
       BFF, not per tenant. An old browser SDK treats the `503` as a failed
       request, not a lost session (`token-manager.ts` drops the session only
       on `unauthorized` / `session_*` codes), so the user sees one failed call;
       v0.62 middleware would have let both mint instead;
     - **no outcome within 3 s** → `503 { error: { code: "server_error",
       message: "refresh in progress" } }`. It never mints.
   - **A store error on acquire** → `503 server_error` ("session store
     unavailable"), no mint — minting unlocked is the bug this step removes.
   - **Respond** = today's response for the outcome. `OnAuthSuccess` (Go) runs
     on every successful response, winner and loser alike, so a partner's
     fail-closed hook is never bypassed by losing a race.
   - **Lock TTL 15 s (mint bound 10 s + 5 s), not the reference's 5 s.** The
     mint bound starts after the acquire and the stored-outcome read, so an equal
     TTL would let a full-length mint outlive its lock; 15 s means a slow mint
     inside its bound cannot be overtaken by a second winner.
   - **The 5 s result window is a grace window inside the SDK**, the same one
     the reference BFF has: within it, a second presenter of the old refresh
     token gets the new tokens. The issuer keeps no grace window. Its rotation
     becomes atomic (a losing racer at the issuer is reuse) only in **Issuer
     B** (owner ruling 2026-10-01: Issuer A is purely additive), which waits for
     the BFF and a partner to run this serialization; against prod `v0.126.0` and
     Issuer A the issuer's rotation is not compare-and-swap, so two unserialized
     racers both mint and the session dies one refresh later — this step is
     what prevents that on every issuer.
   - **The MFA-verify route takes the same lock (step 5).** The issuer's MFA
     verify ROTATES the session's refresh token (`VerifyMFAWithMethod` loads
     the live session and calls `RotateRefresh`,
     `issuer/internal/authsvc/service.go` ~1709-1744), so an ADR-096 step-up
     verify in tab A racing a refresh in tab B spends one refresh token twice.
     When the MFA-verify request carries a refresh-token candidate, it acquires
     the lock keyed on that candidate (same key rule). It never adopts a
     refresh outcome — its challenge is single-use and has not been consumed —
     so when the lock is held it waits for the lock itself (the same 50 ms × 60
     budget, then `503` "refresh in progress"), then calls the issuer. On
     success it stores its outcome (fingerprint `mfa-verify`) under the key,
     so a refresh loser waiting on it takes the different-fingerprint branch
     above and is handed the rotated token. Without a refresh-token candidate
     (first-login MFA: no session yet) it takes no lock. The login route takes
     no lock: a login creates a NEW session and does not rotate the presented
     cookie's session (INFERRED from the login flow, not line-verified). The
     issuer half of this race — not treating an MFA-path compare-and-swap loss
     as reuse — is ADR-109's (Issuer B), not the SDK's.
     **A DIRECT `AuthClient.MFAVerify` / `MFAVerifyOTP` / `RedeemRecoveryCode`
     call can take this same lock (go `0.64.2`)** by passing the session's current
     refresh token as `RefreshToken` (§4.3); omitted, it is unprotected. The
     middleware handlers never set it (the lock is not re-entrant). The middleware
     MFA routes also store the `mfa-verify` outcome when the issuer rotated but the
     post-verify mint failed, and run the issuer call bounded at the mint timeout on
     a context detached from the request.

   **4b. A ROTATING refresh refuses the session's older access tokens (owner
   rulings 2026-10-01, v0.63.0).** After a winner's successful
   mint the middleware decides whether the refresh **rotated**: it did iff the
   response's refresh token is non-empty **and differs from the candidate that
   minted**. A non-rotating refresh (an M2M/service session with
   `*_refresh_rotates` off) comes back carrying the SAME refresh token — the
   issuer's mint leaves it empty and, per the comment at
   `issuer/internal/authsvc/service.go:1028-1034`, its HTTP layer echoes the
   presented one (the echo itself is not line-verified; the rule holds either way). Only on rotation does the
   middleware call `tokens.recordRefresh(newAccessToken)` (§6.7.2); every
   access token below the new `iat` on the mark the realm's mode selects
   (§6.7.3) is then refused by step 6a. Why only rotation: three replicas of
   one service sharing a non-rotating refresh token would otherwise log each
   other out every cycle. A loser does not record (it holds the same token).
   The theft this detects is §6.7.4.

   The refresh response — winner and same-fingerprint loser — gains
   `"org_session_mode": "concurrent" | "exclusive"` (§6.7.3; the SDK's own
   wire name, distinct from the issuer's discovery field
   `realmid_org_sessions`). The login and MFA-verify success bodies carry it
   too; those routes read the mode through the §6.7.3 cache. When the mode
   could not be read it reports `concurrent`.

5. **MFA verify route?** Default `POST /mfa/verify`. Body
   `{ challenge_token, code }`; behaves like login on success. A body that
   also carries `custom_claims` / `customClaims` gets
   `400 custom_claims_not_accepted` before the issuer is called
   (`SPEC10_1_4_no_client_claims`, 2026-11-14); the same holds on the login
   route (step 2) and the recovery route (step 5a). **The route forwards the
   end user's IP as `X-On-Behalf-Of-IP` on its issuer call, and so does the
   recovery route (step 5a):** the issuer rate-limits `POST /auth/mfa/verify` and
   `/auth/mfa/recovery` per IP, keyed on that header when a platform-bearer caller
   supplies it (issuer `internal/middleware/middleware.go`), so without it every
   user of one partner server shares that server's bucket and gets `429
   rate_limited`. The IP is the middleware option's value (Go
   `MiddlewareOptions.ClientIP`, ts `clientIp`, java `clientIp(...)`), default the
   connection's remote address, never `X-Forwarded-For` (the `DeviceIP` rule); the
   direct `MFAVerify` / `RedeemRecoveryCode` calls take `OnBehalfOfIP` /
   `onBehalfOfIp`. **From v0.63.0
   it runs under the step 4a lock when a refresh-token candidate is present**
   (step 4a, "The MFA-verify route takes the same lock").

5a. **Recovery route? (go `0.64.0`, opt-in from `0.64.1`)** `POST` on
   `recoveryPath` (Go `MiddlewareOptions.RecoveryPath`), which has **NO default**.
   A body carrying `custom_claims` / `customClaims` gets
   `400 custom_claims_not_accepted` before the issuer is called
   (`SPEC10_1_4_no_client_claims`, 2026-11-14).
   Owner ruling 2026-10-02: the middleware recovery route is OFF unless the
   partner sets `MiddlewareOptions.RecoveryPath`; an empty RecoveryPath serves
   nothing (a partner that does not use recovery codes must not get a route it
   never asked for, since its openapi/rbac gates refuse undeclared routes). The
   other paths keep their defaults. `0.64.0` served `/mfa/recovery` by default.
   Body
   `{ challenge_token, code }` (`mfa_challenge_token` also accepted); calls
   `redeemRecoveryCode` (§4.3a). **It takes the SAME per-session refresh lock
   as step 5 and stores its outcome with the same `mfa-verify` fingerprint**
   (owner ruling 2026-10-02): the issuer's recovery redeem ROTATES the
   session's refresh token, and under ADR-109 Issuer B (Q4) a redeem that loses
   a race to a refresh is a refresh-token reuse that REVOKES the session. On
   success it fires `OnAuthSuccess` with `FlowMFARecovery`, and the response
   body is the MFA-verify body plus `"reenroll_required": true`. The failure
   `stage` is `mfa_recovery`.
   A direct `Auth.RedeemRecoveryCode` can opt into the same lock via
   `RefreshToken` (go `0.64.2`, §4.3a); this handler leaves it unset.

6. **Otherwise:** require `Authorization: Bearer <access-token>`,
   call `realm.verify(token)`. On success, attach the verified `Claims`
   to the request context (`req.realmid` in TS, `r.Context()` value
   under a typed key in Go, request attribute `realmid.claims` in
   Java).

   On verify failure (bad signature, expired, malformed, unknown kid,
   missing header): respond **`401`** with `{ error: { code, message } }`.

   **6a. Logout check (owner ruling Q2, 2026-10-01).** Immediately after
   `verify()` succeeds — before the MFA check below and before the claims are
   attached — the middleware runs the §6.7 session check (revoked or superseded) on the same
   bearer string, using **the realm's own** `TokensClient` (the instance the
   realm exposes, so a `markRevoked` / `revokeOnLogout` the partner performed on
   it is seen):

   | Language | Call | Hit raises |
   |---|---|---|
   | Go | `r.Tokens.GateRequest(ctx, token)` | `*RealmError{Code: unauthorized, Details: {revoked: true}}`, `errors.Is(err, ErrTokenRevoked)` |
   | TS | `realm.tokens.gateRequest(token)` | `TokenRevokedError` (`code: "unauthorized"`, `details.revoked: true`) |
   | Java | `realm.tokens().gateRequest(token)` | `TokenRevokedException` (`UNAUTHORIZED`, `revoked=true` detail) |

   On a hit the middleware responds exactly as for a verify failure, through
   the same path (Go `respondAuthFail` at stage `verify`, so `OnAuthFailure`
   fires; ts `respondAuthFailure`, so `onAuthFailure` keeps its §10.5
   semantics; java `sendError`), with this body in all three:

   ```json
   { "error": { "code": "unauthorized", "message": "access token revoked" }, "revoked": true }
   ```

   Status **401**. The wrapped handler is **not** called. A revoked token on an
   `mfaProtectedPaths` route gets this 401, never the 412 — the logout check
   runs first.

   - **Today.** None of the three middlewares makes this call: go
     `middleware.go:430-447`, ts `middleware.ts:184-205`, java
     `RealmFilter.java:89-104` go straight from `verify()` to the MFA check.
     Go already emits the `revoked: true` sibling for an error carrying that
     detail (`respondAuthFail` merges `Details`, `middleware.go:724-726`); ts
     (`respondAuthFailure`, `middleware.ts:469-475`) and java (verify failure
     passes `null` siblings, `RealmFilter.java:102`) must add it for this case.
   - **Only the bearer fall-through.** Step 6 is the one branch that hands a
     request to the partner's handler, so it is the one branch gated. Exempt
     paths (step 1) touch no auth. The login, logout, refresh and MFA-verify
     routes (steps 2-5) authenticate with a provider token, a refresh token or
     a challenge, never with an access token, and are not gated. **There is no
     "cookie-refreshed request" to gate:** the refresh route answers the client
     itself and never forwards; a request to a protected path carrying only the
     refresh cookie and no bearer is the existing `401 unauthorized` "missing
     bearer token".
   - **No knob.** The check is a map lookup that refuses only what the partner
     themselves recorded as revoked; an option to ignore one's own revocation
     has no use. A partner who still calls `gateRequest` by hand after the
     middleware is unaffected — a revoked token never reaches their call.
   - **Not the ADR-041 shared cache.** `Config.Revocation` (checked *inside*
     `verify()`) still answers `unauthorized` without the `revoked` sibling,
     but is keyed on the session from v0.63.0 (§6.7.6), not on `jti`. 6a is
     the separate §6.7 session cache (`SessionStateStore`).

   On a path that requires MFA (declared via `mfaProtectedPaths`),
   evaluate **MFA freshness** (see §10.4). On miss, respond **`412`**
   with the standard envelope:
   ```json
   {
     "error":              { "code": "mfa_required", "message": "..." },
     "mfa_challenge_token": "...",
     "methods":            ["totp"],
     "max_age_seconds":     900,
     "reason":              "no_mfa" | "stale_mfa" | "fresh_required"
   }
   ```

### 10.2 Configuration

```ts
const middleware = realm.middleware({
  exemptPaths: ["/health", "/public/*", "/webhooks/*"],

  // Sugar — strings inherit the realm-default freshness window.
  // Use the object form for per-route overrides.
  mfaProtectedPaths: [
    "/admin/*",                                          // realm default (typically 15 min)
    { path: "/account/email",  maxAgeSeconds: 300 },     // 5-min freshness window
    { path: "/billing/charge", requireFresh: true },     // every operation requires a fresh challenge
  ],

  loginPath: "/login",                              // default
  logoutPath: "/logout",                            // default
  refreshPath: "/token",                            // default
  mfaVerifyPath: "/mfa/verify",                     // default
  recoveryPath: "/mfa/recovery",                    // OPT-IN, no default: unset = no route (go 0.64.1; ts and java the same, from 0.55.0 / 0.51.0)

  // Token delivery — inherited from createRealm({ tokenDelivery }) but
  // overridable per middleware instance.
  tokenDelivery: "cookie",  // "cookie" (browser SPA, default) | "body" (mobile / native client)
  cookieName: "realmid_refresh",                    // when tokenDelivery="cookie"
  cookieDomain?: ".acme.com",                       // optional — see the migration warning below
  cookieDomainMigrateFrom?: [""],                   // scopes previously written; "" = host-only
  cookieSecure: true,                               // default true (ts, java); Go: see below
  cookieSameSite: "lax",                            // "lax" | "strict" | "none"

  // Origin enforcement (ADR-065). "auto" (default) follows the realm
  // policy from realm.info().origin_enforcement; "on"/"off" force it.
  originEnforcement: "auto",                        // "auto" | "on" | "off"

  // Extension hooks (ADR-065) — §10.5.
  beforeLogin?:   (ctx, loginRequest) => void,      // mutate the login request pre-Auth.Login
  onAuthSuccess?: (ctx, event) => void,             // post-mint, pre-cookie; throw to fail-closed
  onAuthFailure?: (ctx, event) => void,             // observe-only; SDK still writes the envelope
});
```

**Path syntax of `exemptPaths` and `mfaProtectedPaths` (v0.63.0).**

| Form | `exemptPaths` | `mfaProtectedPaths` | Matches |
|---|---|---|---|
| `*` | yes | yes | any characters within ONE segment, empty included |
| `**` | yes | yes | zero or more WHOLE segments; **`/x/**` matches `/x`, `/x/` and `/x/a/b`**; a mid-pattern `**` keeps its segment boundary |
| `{name}` | **no — literal text** | yes | exactly one NON-empty segment (§11.4.1 grammar; other brace forms are refused at construction as in §11.4.1) |

- **`/x/**` matches the bare `/x` in all three languages** (owner ruling
  2026-10-01). Go already did (`go/middleware.go:1066-1071` compiles `/**` to
  `(?:/.*)?`); ts (`ts/src/middleware.ts:613`) and java
  (`GlobMatcher.toRegex`) needed `/x/` or deeper. **BREAKING in ts and java:**
  an `exemptPaths` entry `/x/**` now also exempts `/x` — the direction that
  removes auth. The same change reaches `mfaProtectedPaths` (protects more) and
  `ScopeRule` paths (§11.4.1).
- **A `**` never drops the segment boundary** (security; go `0.67.0`, ts `0.55.0`,
  java `0.51.0` agree). Before, go built `/a/**/b` as `^/a(?:/.*)?b$`, so an
  `exemptPaths` entry `/public/**/assets` also exempted `/publicassets` and
  `/public/evilassets` — fail-OPEN. `**` between two slashes stands for zero or
  more whole segments, and the slashes around it stay. The conformance table
  (all three languages test exactly this):

  | Pattern | Matches | Does NOT match |
  |---|---|---|
  | `/a/**/b` | `/a/b`, `/a/x/b`, `/a/x/y/b` | `/ab`, `/a/xb`, `/axb` |
  | `/x/**` | `/x`, `/x/`, `/x/y` | `/xy` |
  | `/**` | everything | — |

- **`{name}` in `mfaProtectedPaths`** only adds protection. **`exemptPaths`
  stays a literal match for braces** (owner ruling 2026-10-01): a placeholder
  there would widen an exemption, the fail-open direction.

- **Patterns where `**` meets a literal.** The rule above decides them too:
  a `**` never drops a `/` written in the pattern. A pattern that starts with
  `**/` is read as `/**/`; a `**` that shares its segment with a literal
  matches any run of characters, `/` included, and the `/` before it stays.

  | Pattern | Matches | Does NOT match |
  |---|---|---|
  | `**/health` | `/health`, `/api/health`, `/a/b/health` | `/api/nothealth`, `/users/42health`, `/healthz` |
  | `/a/**b` | `/a/b`, `/a/xb`, `/a/x/yb` | `/ab` |
  | `/static/**.js` | `/static/app.js`, `/static/js/app.js` | `/static.js`, `/staticapp.js` |
  | `/a/x**/b` | `/a/xfoo/b`, `/a/x/b` | `/a/xb`, `/a/xfoob` |
  | `/a/**/**/b` | `/a/b`, `/a/x/b`, `/a/x/y/b` | `/a/xb` |

  Normative cases: `testdata/glob-boundary-vectors/vectors.json` (33 cases, in
  the `path-match-vectors` matcher format); each language's drift test MUST
  run every case in it and report the count (its README).

Same fields exist in the Go and Java configurations using
language-idiomatic types (`time.Duration` for `MaxAge`,
`Predicate<Request>`, etc.).

**`SPEC10_2_cookie_secure` — the refresh cookie is `Secure` by default, in
every language.** ts and java: `cookieSecure` defaults to `true`. **Go (owner
ruling 2026-11-16):** the Go SDK's session cookie is Secure by default.
`CookieInsecure bool` (zero value = Secure) is the only switch; `CookieSecure`
is deprecated and has no effect, so existing code compiles. All three
Set-Cookie sites follow it — the refresh cookie, the host-only and
`cookieDomainMigrateFrom` deletions, and the logout clearing cookie. Set
`CookieInsecure: true` only for local development over plain `http`.

```go
// Production: nothing to set — the cookie carries Secure.
mw := realm.Middleware(realmid.MiddlewareOptions{})

// Local development over http only:
mw := realm.Middleware(realmid.MiddlewareOptions{CookieInsecure: true})
```

#### `SPEC10_2_custom_claims` — the `customClaims` handler (owner ruling 2026-11-14)

The ONLY source of custom claims on a mint the SDK runs (§4.2). A
caller-supplied resolver, wired at construction exactly where §4.1.2's
`productRoles` handler is — Go a **`Config` field** (`CustomClaims`), TS a
field on **`RealmConfig`** (`customClaims`), Java a `Realm.Builder` method
(`customClaims(...)`):

```
(tenantId, userId) -> map<string, JSON value>
```

Rules — §4.1.2's four, verbatim in effect, plus two:

1. **No handler configured -> no custom claims, no error.**
2. **Empty or nil map -> no custom claims.**
3. **An error -> 3 attempts (~50 ms, then ~150 ms backoff), abort on a cancelled
   context, then REFUSE to mint** with a distinct SDK error wrapping the
   handler's last error. Minting without the claims would under-grant silently.
4. **It runs on EVERY SDK-run mint, refresh included.** No caching. It MUST be
   side-effect free (it is called an unspecified number of times).
5. **Its output is checked before it is sent** (`SPEC4_2_claim_fold` rule 1):
   a key that is not printable ASCII or that folds to a reserved name refuses
   the mint with the SDK error naming the key. The issuer would refuse it too;
   the SDK says whose bug it is first.
6. **Its inputs are never request data.** The SDK passes the `tenantId` the mint
   is for and the `userId` (`sub`) the refresh token resolves. A handler that
   wants request context reads the partner's own session state, not the body
   of the request that triggered the refresh.

This replaces reading `custom_claims` from the refresh-route body (§10.1 step
4). A partner who sent values from the SPA moves the lookup that produced them
into this handler, server-side; the partner notice for the release says so.

#### Cookie vs body — when to pick which

- **`"cookie"` (default).** Refresh token is set as `HttpOnly; Secure;
  SameSite=Lax` on the BFF response, so browser JS can never read it
  and XSS cannot exfiltrate it. This is the right choice for **any
  browser SPA whose API requests go through a same-site BFF** — i.e.
  the partner's frontend and backend share an eTLD+1. The SDK's
  middleware reads/writes the cookie; the SPA only sees the
  short-lived access token.
- **`"body"`.** Refresh token is returned inline in the JSON response
  and the client is responsible for storing it. Pick this only when a
  cookie is not viable: native iOS/Android apps, CLIs, server-to-server
  agents, or cross-origin SPAs that genuinely cannot front their API
  through a same-site BFF. Treat the refresh token as a credential —
  store it in the platform secure store (Keychain / Keystore), not in
  `localStorage`.

If you are unsure, you almost certainly want `"cookie"`. A "SPA on
`app.example.com` calling `api.example.com`" deployment is still
same-site and should use cookie mode with `cookieDomain: ".example.com"`.

#### Changing `cookieDomain` on a live deployment

**Setting or changing `cookieDomain` after you have live sessions leaves every
affected browser holding TWO cookies of the same name at different scopes.**
This is RFC 6265, not an SDK choice: a `Set-Cookie` carrying a `Domain`
attribute cannot overwrite a host-only cookie of the same name — they are
separate jar entries. Rotation then updates one and freezes the other.

The SDK handles this as follows.

- **Reading.** The middleware tries **every** candidate cookie of the
  configured name (in the order the browser sent them, deduplicated, capped at
  3) until one mints. An already-stranded browser recovers on its next refresh
  with no partner action. Logout revokes every candidate, not just the first.
- **Widening (host-only → `.example.com`) is handled for free.** Setting
  `cookieDomain` also emits a host-only deletion on every write and on logout,
  so the twin is evicted rather than left to shadow the live cookie forever.
- **Tightening or removing a domain needs `cookieDomainMigrateFrom`.** The
  wider cookie is invisible to a configuration that no longer writes it, so the
  SDK cannot discover the scope you are leaving — name it:

  ```jsonc
  // was ".example.com", now host-only
  { cookieDomainMigrateFrom: [".example.com"] }

  // was host-only, now ".example.com": nothing needed
  { cookieDomain: ".example.com" }
  ```

  Entries are emitted as deletions on every write and on logout, so it is safe
  to leave them configured permanently. Drop them once you are confident no
  live browser still holds the old scope. Naming the scope you are currently
  writing is a no-op — the SDK never deletes it, and `.example.com` and
  `example.com` are recognised as the same scope.

Prior to Go `v0.41.0` / Java `0.30.0` the middleware read only the first
matching cookie and cleared only the configured scope, so a single
`cookieDomain` change permanently logged out every live session with no
in-product recovery — not login, not logout, not waiting for expiry.

### 10.5 Extension hooks (ADR-065)

The middleware owns the **entire** auth flow (login / token / logout /
mfa / origin / cookie / response). Partners do **not** hand-roll these
routes; they register callbacks at four seams. All are optional — the
zero value reproduces the base behavior.

**`originEnforcement`** — the confused-deputy Origin guard (SPEC §6.6) on
the unauthenticated `/auth/*` routes:

- `"auto"` (default) — enforce iff the realm policy
  `realm.info().origin_enforcement == "required"`. The policy is RI-owned
  (per-realm `RealmConfig.origin_enforcement`, set via
  `PATCH /platforms/{id}/config`); the SDK only enforces it. On an
  Auto-mode discovery failure the middleware **fails open** (does not
  enforce) and logs, to avoid bricking a login on a transient RI outage.
- `"on"` / `"off"` — force the guard regardless of realm policy. `"off"`
  is the escape hatch for a non-browser / M2M deployment on a realm whose
  policy is `"required"`.

When enforcing, the middleware validates the request `Origin` against the
realm allowlist (`origins.validate`) before dispatch and rejects with
`missing_origin` (blank Origin) or `realm_origin_mismatch`
(present-but-unlisted).

**`SPEC10_5_origin_all` — every middleware enforces it.** Go
(`OriginEnforcement`: `OriginEnforcementAuto` | `On` | `Off`), ts
(`originEnforcement: "auto" | "on" | "off"`) and java
(`MiddlewareConfig.Builder.originEnforcement(OriginEnforcement.AUTO | ON |
OFF)`) MUST carry this setting with the default `auto`, and MUST enforce it
on the login, refresh and MFA-verify routes, and on the recovery route when
one is configured. Logout is not guarded. Every language MUST give these
outcomes:

| Situation (guard active) | Response | `onAuthFailure` stage |
|---|---|---|
| `Origin` header absent or blank | `403 missing_origin` | `origin` |
| `Origin` not on the realm allowlist | `403 realm_origin_mismatch` | `origin` |
| The allowlist could not be read | `502 server_error` | `origin` |
| `Origin` on the allowlist | dispatched to the route | — |

A realm whose `origin_enforcement` is `required` is therefore enforced on
every SDK middleware in its default setting; a deployment opts out only by
setting the mode to `off` itself.

**`beforeLogin(ctx, loginRequest)`** — runs after the login body is
parsed and before `auth.login`. May mutate the request in place (e.g.
substitute a server-held API key, pin `tenant_id`). Failure aborts the
login (routed to `onAuthFailure`).

**`onAuthSuccess(ctx, event)`** — runs after a successful
login/refresh/mfa mint and **before** the refresh cookie + success body
are written. Failure aborts the response (routed to `onAuthFailure`) so
no session reaches the browser. The event is **normalized** across all
three flows — `userId`, `tenantId`, `role` are always populated; on the
refresh flow the issuer's mint result carries no user object, so the SDK
recovers `userId` by verifying the freshly-minted access token's `sub`
(only when the hook is registered). `session`/`tenants` are populated on
login/mfa and absent on refresh.

> For **best-effort** post-auth work (e.g. a tenant/user mirror
> reconcile), handle your own errors and return normally — throwing on the
> refresh/mfa flow leaves the just-rotated session unusable (the old
> refresh credential is already dead; the issuer keeps no grace window).
> Keep hook work idempotent and fast.

**`onAuthFailure(ctx, event)`** — **observe-only**, invoked on every auth
failure (origin reject, `beforeLogin`/`auth.*` error, `onAuthSuccess`
error, bearer verification failure) for side effects such as audit
logging or brute-force counters. The middleware **always** writes the
canonical `{error:{code,message}}` envelope; the hook cannot alter the
response. The event carries a `stage` discriminator (`origin` |
`before_login` | `login` | `refresh` | `mfa_verify` | `on_success` |
`verify`).

**`SPEC10_5_observe_only` — the hook only observes.** On every auth failure
the middleware calls the hook (when one is set), then writes the error
envelope and ends the request — the same status and body as with no hook set.
The hook's return value is ignored, and an error it throws does not change
the response. Each language's tests MUST cover a bearer failure with a hook
registered and assert both that the hook ran and that the `401` envelope was
written.

> **Rule (ADR-065).** `onAuthFailure` is an observe-only hook: it
> cannot own or replace the response. A custom error body belongs
> elsewhere, or in the planned `errorResponder` option.

### 10.4 MFA freshness model

A middle-ground between "MFA once per session" and "MFA on every
operation" — partner picks per route.

**Token claim.** Access tokens carry `mfa_at` (unix-seconds) — the
timestamp of the user's most recent successful MFA challenge **for the
token's tenant**. Absent or `0` means MFA never verified for this
(session, tenant).

**Server source of truth (ADR-059).** Per-(session, tenant) MFA proof,
keyed `(jti, tenant_id)` in `session_tenant_mfa`; the Redis MFA cache is
an advisory speed-up keyed identically. Because one user-scoped session
legitimately spans tenants (tenant switching off a single refresh token),
**MFA completion does not transfer across tenants** — completing MFA for
tenant A never satisfies the gate for tenant B.
- `POST /auth/mfa/verify` → upserts proof for the challenge's
  `(jti, tenant_id)`.
- `POST /auth/login` → no proof unless the login itself completed MFA
  for the resolved tenant.
- `POST /auth/token` (refresh-mint for `tenant_id`) → reads the
  `(jti, tenant_id)` proof and projects it into the access token's
  `mfa_at` claim; the per-tenant gate fires when that proof is absent.
- Logout / session revoke → proof rows cascade away with the session.
- `DELETE /auth/mfa` (disable MFA for the current user) → drops proof
  for **all** tenants across **all** sessions of that user, forcing
  re-MFA on the next protected operation.

**Per-route policy.** Each entry in `mfaProtectedPaths` is either a
string (sugar for the realm default) or an object:
```ts
{
  path: string;           // glob: "*" matches a segment, "**" matches any
  maxAgeSeconds?: number; // freshness window. Omitted → realm default.
                          // 0 → reject any non-fresh proof (≈ requireFresh).
  requireFresh?: boolean; // true → require mfa_at within ~30 s.
                          // Use for irreversible / high-risk operations.
}
```
Realm-wide default lives at
`realms.config.mfa_session_ttl_seconds` (suggested 900 = 15 min).

**Gate logic** (run after `realm.verify(token)` succeeds):
1. Find the matching `mfaProtectedPaths` entry. If none, pass.
   **`SPEC10_4_match` (2026-11-14):** "matching" is the §11.4.1 canonical
   matcher (`SPEC11_4_1_canon`) over the language's path source
   (`SPEC11_4_1_source`) — ASCII case-insensitive, one trailing slash ignored,
   first match in declared order. In java a request refused there with
   `400 invalid_path` never reaches this gate. The same matcher decides
   `exemptPaths` (§10.1 step 1) and `ScopeRule` paths (§11.4); there is no
   second matcher and no option to make any of them case- or slash-strict.
2. If `requireFresh: true`: require `now - mfa_at ≤ 30 s` (small grace
   so the client has time to retry the original op after `mfaVerify`).
3. Else: require `now - mfa_at ≤ maxAgeSeconds` (or the realm default
   if unspecified).
4. On miss: respond `412 mfa_required` with the envelope above, with ONE
   exception (ADR-096 D4 amendment, 2026-11-13):
   > Since go `0.77.0` / ts `0.64.0` / java `0.61.0` (2026-11-13). go
   > `v0.76.0` / ts `0.63.0` / java `0.60.0` still answer `mfa_required` with an EMPTY
   > `mfa_challenge_token` in every case below; a partner on them never sees
   > `mfa_registration_required` from the middleware.

   the middleware mints the
   challenge with `POST /auth/mfa/challenge`, and when the issuer answers
   `412 mfa_registration_required` (the caller has no usable second factor) the
   middleware answers its client `412 mfa_registration_required` carrying the
   issuer's ENROLL-scoped `mfa_challenge_token` (and `methods` if present),
   same envelope otherwise. It never answers `mfa_required` with an empty
   token for that case: that is a code prompt nobody can pass. That token does
   NOT enrol by itself: the client first calls `POST /auth/mfa/enroll` (refresh-token
   authed; a BFF-mode browser needs its backend to make that call) to write a secret,
   then confirms a code on `/auth/mfa/verify`. A user whose second factor is OTP gets a
   normal verify challenge (`methods` includes `otp`). The token and
   `methods` are read from the issuer error's details (§3.2, both levels). A
   service principal gets `412 mfa_required` from the issuer with NO token: the
   middleware relays `mfa_required` with an empty token (a client must not
   assume one) and logs that refusal at DEBUG, as it is expected on every request.
   Any OTHER mint error stays best-effort (`mfa_required`, empty token,
   `methods: ["totp"]`) and is logged at WARN as a mint FAILURE. The `reason` field distinguishes:
   - `no_mfa` — `mfa_at` missing or `0`.
   - `stale_mfa` — `mfa_at` present but older than `maxAgeSeconds`.
   - `fresh_required` — route demanded a fresh challenge regardless.

**SDK middleware enforces locally.** The middleware reads `mfa_at`
from the verified claims it already holds and applies the policy
without an extra round trip.

**The issuer's `RequireMFA(pattern, opts)` registry is NOT a backstop
for non-SDK callers** (ADR-096 D3 — this paragraph previously said it
was). It cannot be: under ADR-096 D2 the route→policy map lives in the
ENFORCING backend, and RealmID stores no list of a partner's
operations, so it has nothing to back-stop with. What that registry
actually is, and the only thing that may ever be registered in it, is
the gate for **RealmID's own auth-surface operations** — the ones where
RI is the enforcing party (e.g. `/auth/mfa/recovery/regenerate`).

A non-SDK caller implements the gate itself; the HTTP-level contract it
needs — the `mfa_at` claim, the per-`(session, tenant)` rule (ADR-059),
and the challenge → verify → new-tokens sequence — is written out in
`issuer/docs/partner-integration-guide.md` §5.1.

**Step-down semantics (advanced).** Some workflows want "after this
op, fall back to non-MFA" (require fresh MFA next time). Expose a
`session.clearMFA()` helper for protected handlers — the gate itself
does not auto-clear. Combined with `requireFresh: true`, this
enforces "fresh MFA per operation" without coupling the gate to the
handler.

### 10.5 Single-shot helpers

For applications that don't want the full middleware (e.g. CLI scripts,
webhooks worker), every operation is also exposed directly on the
`realm` handle (`realm.auth.login(...)`, `realm.verify(...)`, etc.).
The middleware is sugar over those primitives, not a parallel
implementation.

## X. OTP primitive (`realm.otp.*` + `auth.otpLogin` / `auth.mfaVerifyOtp`)

Partner-issued one-shot codes. Issuer mints, RealmID hashes, consumer
verifies; the same primitive composes into `/auth/login` (single
factor) and `/auth/mfa/verify` (second factor) and as a generic
delivery / approval gate. Authoritative reference:
`api/docs/proposals/partner-otp-primitive.md`. Server-side semantics:
`api/docs/design.md §OTP Primitive`.

### X.1 `realm.otp.issue(req)` / `Realm.OTP.Issue(...)`

Mints a code for `(subject_ref, purpose)`. Multiple issuers may issue
concurrently; codes stack until consumed or expired.

Request: `{ subjectRef, purpose, deliveryMode? }` — `subjectRef` /
`purpose` are opaque tenant-scoped strings. `deliveryMode` is one of
`"view_bff"` (ADR-071), `"email"` (ADR-095 D7), `"sms"` (ADR-103) or `"whatsapp"` (ADR-115), with
constants per language (go `DeliveryModeViewBFF` / `…Email` / `…SMS` / `…WhatsApp`, ts
`DELIVERY_MODE_VIEW_BFF` / `…_EMAIL` / `…_SMS` / `…_WHATSAPP`, java
`OtpIssueRequest.DELIVERY_MODE_VIEW_BFF` / `…_EMAIL` / `…_SMS` / `…_WHATSAPP`).

- `view_bff` returns the plaintext OTP to the **caller** (the BFF/manager
  console) rather than delivering it to the subject — the handoff used to log
  service accounts in (§6.11).
- Viewing an OTP again (`GET /auth/otp/{id}`) returns the code **ONLY for `view_bff` OTPs**; every
  other delivery mode answers `404 otp_not_found`, as does an OTP the caller did not mint (a
  security fix: a delivered code must never be readable by the caller).
- `email` / `sms` / `whatsapp` have RealmID deliver it to the SUBJECT. The caller does **not**
  receive the plaintext: `value` is omitted and `delivered` reports which
  transport ran. **There is no fallback between them** — asking for `sms` and
  silently getting mail, or asking for `whatsapp` and silently getting a text, would
  substitute the channel the subject controls, which is the whole property.

**`purpose: "login"` (ADR-103 D3/D4):**

| mode | login | why |
|---|---|---|
| `view_bff` | allowed, `kind=service` subjects ONLY | the PARTNER reads the plaintext |
| `sms` | allowed, ANY kind | the SUBJECT reads it, on a channel only they hold |
| `whatsapp` | allowed, ANY kind | same reason as `sms` |
| `email` | **refused** | a login code mailed to an address turns mailbox access into account access with no second factor — a separate security decision, not an enum value |

Errors: `400 unsupported_delivery_mode`, `400 no_delivery_address` (the subject
has no address of the requested kind — the issue FAILS rather than handing you
an id for a code nobody will receive), `503 delivery_unavailable` (the mode is
legal but nothing can send it; for `sms` / `whatsapp` that means the REALM has no operational
channel of that kind, and `details.channel` names it — §3.1), `429 phone_otp_rate_limited`
(`sms` / `whatsapp` only, any `purpose`: this number was sent too many codes within the realm's
`phone_otp` window, §6.5).

**Phone codes go out through the realm's OWN provider account (ADR-115).** The realm saves its
Twilio / Meta credentials with §6.16; RealmID has no sender of its own. WhatsApp is sent inside
the issue request, like SMS, so a `200` means the provider ACCEPTED the message (Meta's "held for
quality assessment" included), not that it arrived. `value` is omitted for `whatsapp` as for `sms`.

Response: `{ id, value?, delivered?, expiresAt, purpose, subjectRef }`.

Length and TTL come from `realms.config.otp_length` (default 6) and
`realms.config.otp_ttl_seconds` (default 60). Per-call overrides are
rejected.

### X.2 `realm.otp.view(otpId)` / `Realm.OTP.View(...)`

Re-fetches plaintext from Redis. Issuer-scoped (the bearer's
`(tenant_id, user_id)` must match the row's). After TTL the cache
expires and the call returns `RealmError("not_found")` even if the
underlying row remains verifiable. Use this when the partner UI
re-renders the manager's pending codes.

Response: `{ id, value, expiresAt, purpose, subjectRef, issuerUserId }`.

### X.3 `realm.otp.verify(req)` / `Realm.OTP.Verify(...)`

Hashes `presented` and consumes the first matching active row.

Request: `{ subjectRef, purpose, presented }`.
Response: `{ otpId, issuerUserId, issuedAt, subjectRef, purpose }`.
Errors:
- `RealmError("invalid_otp")` — no active row matches.
- `RealmError("otp_expired")` — matched row is expired.
- `RealmError("otp_locked")` — ≥5 fails / 15 min on the
  `(tenant, subject_ref, purpose)` triple.

### X.4 `auth.otpLogin(req)` / `Auth.OTPLogin(...)` — single factor

Wraps `POST /auth/login` with `grant_type=otp` (ADR-071 §4; formerly
`otp_internal`). Optional `deliveryMode` (`view_bff`) selects OTP
delivery. Realm precondition: `otp_login_enabled = true`.

Request: `{ identifier, presented, tenantId?, origin? }` — `identifier` is an
E.164 phone or email; the server resolves it to a tenant-scoped user.
Response: same shape as `login()`.

This is the PEOPLE path and is unchanged. A SERVICE ACCOUNT does not use it (see X.4b).

**The end user's address** (not released yet; from the Go SDK 0.85.0, and only
in Go). `OTPLoginRequest.OnBehalfOfIP`: Optional. The IP address of the person
signing in, as your server determined it. Without it, sign-in limits count your
server's address. Never copy an `X-Forwarded-For` value that the client sent.
Sent as the `X-On-Behalf-Of-IP` header; empty sends no header. §4.1.3 says how
the server treats it.

### X.4b `auth.serviceAccountOtpLogin(req)` / `Auth.ServiceAccountOTPLogin(...)` — pair a bot (owner ruling Q3, 2026-10-29)

A service account pairs by OTP in ONE call: `POST /auth/token` (`POST /auth/token/partial` on a
split realm, finished locally like any split mint, §14.2) with `grant_type=otp`, `identifier`,
`presented` and a REQUIRED `tenant_id`. The answer is a mint result: the access token and the
refresh token (no `user`/`tenants` list, no second call). `/auth/login` is never called, so that
route stays people-only. A missing `tenant_id` is `400 missing_tenant_id` from the issuer; the SDK
refuses it BEFORE the request, with a `bad_request` error whose `details.server_code` is
`missing_tenant_id` (go `RealmError.Details`, ts `details`, java `getDetails()`). Request names: go
`ServiceAccountOTPLoginRequest{Identifier, Presented, TenantID}` returning `*MintResult`, ts
`serviceAccountOtpLogin({identifier, presented, tenantId})`, java `ServiceAccountOtpLoginRequest`
returning `TokenResponse`. Realm precondition: `otp_login_enabled = true`. The people derived-claims
re-mint does not apply: there is no login walk and the mint already names the tenant.

### X.4a `auth.sendLoginCode(req)` / `Auth.SendLoginCode(...)` — send the sign-in code (issuer ADR-116, spec `0.61.0`, NOT RELEASED)

The first half of a phone sign-in for a person who is NOT signed in yet: asks RealmID to send a
sign-in code to a phone number by SMS or WhatsApp, through the realm's own channel (§6.16). The
person then types the code, and the partner calls `auth.otpLogin` (§X.4) with the same
`identifier` (and the same `tenantId`, if one was sent). Before ADR-116 there was no way to do this:
`otp.issue` needs a signed-in user in the target's own org.

Wraps `POST /auth/otp/send-login`. Authenticates with the platform token (no user session).

| Language | Call |
|---|---|
| Go | `r.Auth.SendLoginCode(ctx, realmid.SendLoginCodeRequest{Identifier, DeliveryMode, TenantID, OnBehalfOfIP})` → `(*SendLoginCodeResponse, error)` |
| ts | `realm.auth.sendLoginCode({ identifier, deliveryMode, tenantId?, onBehalfOfIp? })` → `Promise<SendLoginCodeResponse>` |
| java | `realm.auth().sendLoginCode(SendLoginCodeRequest)` → `SendLoginCodeResponse` |

Request:

- `identifier` — the phone number, strict E.164 (`+919999000011`). Not rewritten by the SDK or the
  issuer; anything else is `400 invalid_identifier`.
- `deliveryMode` — `"sms"`, `"whatsapp"` or (issuer ADR-123) `"email"`, required (the §X.1
  constants). There is no default and no fallback between them. Offer only what discovery's
  `phone_channels` lists (§4.1.4a). For `"email"`, `identifier` is one email address instead of a
  phone number. `"email"` works only when the realm's owner turned `email_otp_login_enabled` on
  (§6.5); otherwise `403 method_not_enabled`. It is never available on RealmID's own realm.
  RealmID has no captcha on this route: the partner's own edge MUST run one before calling it.
  A known address that is a verified identifying email gets a code; an unknown one gets the same
  `202` and nothing is sent. Limits are `email_otp` (§6.5), refused as `429 email_otp_rate_limited`.
- `tenantId` — optional hint about which org to look in; send the same one to `otpLogin`.
- `onBehalfOfIp` — the END USER's IP as your server saw it, sent as `X-On-Behalf-Of-IP` like every
  other lane that has this field. Strongly recommended: the per-IP limit protects your users only
  when you pass it. Without it, only the per-phone limit applies; your server's own IP is never
  counted. When passed it must be a parseable IPv4 or IPv6 address, or the call is
  `400 invalid_on_behalf_of_ip`. The issuer counts an IPv4 address per address and an IPv6
  address per `/64` prefix.

Response: ALWAYS `202 {"sent_if_registered": true}` on success (`SentIfRegistered: true` /
`sentIfRegistered: true`). **It does not say whether the number belongs to anyone**, by design:
an unknown number, a user with no phone and a failed provider send all answer the same, and the
send happens after the response. Show the same text either way, for example "If this number is
registered, we sent a code by SMS."

Errors (§3.1):

| status | code | what to do |
|---|---|---|
| 400 | `invalid_identifier` | ask for the number again, in international form |
| 400 | `unsupported_delivery_mode` | a caller bug: send `sms`, `whatsapp` or `email` |
| 400 | `invalid_on_behalf_of_ip` | a caller bug: `onBehalfOfIp` is not an IP address; pass the real one or omit it |
| 403 | `method_not_enabled` | the realm has one-time-code sign-in off; hide the phone option |
| 429 | `sign_in_ip_rate_limited` | this end user asked for too many codes; wait `Retry-After` seconds |
| 429 | `phone_otp_rate_limited` | this number was sent too many codes; wait `Retry-After` seconds |
| 429 | `email_otp_rate_limited` | `email` mode: this address was sent too many codes; wait `Retry-After` seconds |
| 429 | `rate_limited` | the issuer's burst limiter; back off |
| 503 | `delivery_unavailable` (`details.channel`) | that channel is not working for the realm; offer the other one if discovery lists it, never switch automatically |
| 503 | `store_unavailable` | retry later; nothing was sent |

On both 429 codes the wait is the error's `retryAfter` field (§3), so a caller can drive a resend
countdown from it.

Both 429s are counted BEFORE the issuer looks the number up, so they reveal nothing about the
person. These counters are separate from the ones `otp.issue` uses for signed-in users (MFA,
contact verification), so a burst of sign-in requests never blocks a user's MFA code. Limits:
§6.5 `phone_otp`.

```go
_, err := r.Auth.SendLoginCode(ctx, realmid.SendLoginCodeRequest{
    Identifier: "+919999000011", DeliveryMode: realmid.DeliveryModeSMS, OnBehalfOfIP: clientIP,
})
switch {
case realmid.IsSignInIPRateLimited(err), realmid.IsPhoneOTPRateLimited(err):
    // show "Too many codes requested", wait Retry-After
case realmid.IsDeliveryUnavailable(err):
    // offer the other channel if discovery lists it
case err != nil:
    // other error
}
// later, same identifier (and the same TenantID if one was sent):
// r.Auth.OTPLogin(ctx, realmid.OTPLoginRequest{Identifier: "+919999000011", Presented: code})
```

### X.5 `auth.mfaVerifyOtp(req)` / `Auth.MFAVerifyOTP(...)` — second factor

Wraps `POST /auth/mfa/verify` with `method=otp` (ADR-071 §4; formerly
`otp_internal`). Realm precondition: `otp_mfa_enabled = true` **and**
the user is enrolled in `otp` (per-user `mfa_methods` or per-role
`required_mfa_methods`).

Request: `{ mfaToken, presented }` (TS) / `{ MFAToken, Presented }` (Go).
Response: same shape as `login()`.

### X.6 Worked examples

```ts
// Two-factor login
try {
  await realm.auth.login({ method: "google", token: idToken });
} catch (e) {
  if (e instanceof RealmError && e.code === "mfa_required") {
    const mfaToken = String(e.details?.mfa_challenge_token);
    // (manager-side) issue
    const otp = await realm.otp.issue({ subjectRef: `user:${saId}`, purpose: "login" });
    // (SA-side) verify
    const session = await realm.auth.mfaVerifyOtp({ mfaToken, presented: otp.value });
  }
}

// Single-factor login
const session = await realm.auth.otpLogin({
  identifier: "+919999000011", presented: otp.value,
});

// Delivery gate
await realm.otp.verify({
  subjectRef: `booking:${bookingId}`, purpose: "delivery", presented: code,
});
```

```go
// Two-factor login
_, err := r.Auth.Login(ctx, realmid.LoginRequest{Method: "google", Token: idToken})
var rerr *realmid.RealmError
if errors.As(err, &rerr) && rerr.Code == "mfa_required" {
    mfaToken, _ := rerr.Details["mfa_challenge_token"].(string)
    otp, _ := r.OTP.Issue(ctx, tenantID, realmid.OTPIssueRequest{
        SubjectRef: "user:" + saID, Purpose: "login",
    })
    sess, _ := r.Auth.MFAVerifyOTP(ctx, realmid.MFAVerifyOTPRequest{
        MFAToken: mfaToken, Presented: otp.Value,
    })
    _ = sess
}

// Single-factor login
_, _ = r.Auth.OTPLogin(ctx, realmid.OTPLoginRequest{
    Identifier: "+919999000011", Presented: otp.Value,
})
```

## 11. Route authorization — `scope` (ADR-097)

A partner adding an endpoint to their own product must not have to come back and
update configuration inside RealmID. The division:

| Owner | Artefact |
|---|---|
| RealmID | identity, attestation, session lifecycle, the token |
| **your repo** | the route → scope map, and the map from YOUR roles to scopes |
| the SDK | the gate that evaluates one against the other |

RealmID stores **no** partner catalog. Your scope strings are opaque to it:
never parsed, never validated against a vocabulary, never stored.

> **"Your roles" are not RealmID roles.** A RealmID role's `permissions` (§6.3,
> ADR-074) is a closed catalog governing the **RealmID admin API** — what your
> admins may do inside RealmID. It has nothing to do with scopes, which govern
> what a user may do inside **your** product. Your role → scope map lives in
> your database next to your roles; RealmID never sees it.

Three things in this API look like "a list of permission strings". They are not
interchangeable:

| | role `permissions` (§6.3) | `permissionsCap` (§6.6.2) | `scope` (§11) |
|---|---|---|---|
| Answers | what may my admin do **inside RealmID**? | ceiling on this key | what may this user do **inside my product**? |
| Whose words | RealmID's, fixed catalog | **mine** — see below | **mine** |
| Validated by RealmID? | always | only for `realmid`-audience keys | never — shape only |
| Other operand | n/a | my DB, via `capAllows` | my route map |

**`permissionsCap` is the one that shifts.** Its audience is derived from the
realm the user lives in, never supplied. In **your** realm the strings are yours
and are shape-checked only (count, length) — RealmID cannot validate a
vocabulary it does not hold. In RealmID's own base realm they are the ADR-074
catalog and ARE validated (`unknown_permission`); that is RealmID being a
platform on itself, not a rule about you.

### 11.1 The claim

`scope` — a **space-delimited string**, RFC 9068 §2.2.3, which defines it by
reference to RFC 8693 §4.2 in RFC 6749 §3.3 format. **Not an array.** RFC 9068
§2.2.3.1's array-shaped `groups`/`roles`/`entitlements` express identity
*attributes* of the subject, not granted scope for the token.

> **Conformance, stated honestly:** adopting this claim aligns *this claim* with
> RFC 9068. It does not make the token conformant — RealmID emits neither
> `client_id` nor `typ: "at+jwt"`. Full conformance is a follow-up.

**Charset (RFC 6749 §3.3):** `%x21 / %x23-5B / %x5D-7E` — printable ASCII minus
SPACE, `"` and `\`. **Case-sensitive**, no normalization. A space inside a value
would split one scope into two, so a malformed entry is refused at mint
(`invalid_scope`) rather than silently reshaped.

**Bounded** by the realm's `user_api_keys.max_permission_strings` and
`max_permission_string_len` (defaults 32 / 128) — `too_many_scopes` /
`scope_too_long`. The same knobs, not a second limit vocabulary for the same
kind of string.

### 11.2 Getting a scoped token

Send `scope` on `POST /auth/token`. **From your BACKEND** — and that is
structural, not a request: the ADR-041 escort runs on that route for every
refresh class, so a browser cannot reach it directly and self-assert a scope.

Three properties worth knowing before you build against it:

- **Intersected server-side.** When the session came from a user API key, the
  minted claim is `scope ∩ permissions_cap` — exact match, no wildcards, no
  hierarchy. RealmID does this so a caller who bypasses the SDK still gets a
  narrowed token.
- **Re-resolved on every call.** The claim is never stored on the session. Send
  it each time; omitting it mints no `scope` at all.
- **Refused, not ignored, where it cannot apply.** A service-class refresh
  answers `scope_not_supported`, and a `scope` inside `custom_claims` answers
  `reserved_claim_key`.

### 11.3 Layer 1 — the predicate

```go
realmid.ScopeAllows(claims, "orders:read", "orders:write") // ALL of them
realmid.ScopeAllowsAny(claims, "r:a", "r:b")               // at least one
realmid.ScopesFrom(claims)                                 // []string
```

```ts
scopeAllows(claims, "orders:read", "orders:write");
scopeAllowsAny(claims, "r:a", "r:b");
scopesFrom(claims);
```

```java
Scopes.scopeAllows(claims, List.of("orders:read", "orders:write"));
Scopes.scopeAllowsAny(claims, List.of("r:a", "r:b"));
Scopes.scopesFrom(claims);
```

**All-of is the default**, because it is the safe reading of a list: passing two
scopes and getting any-of would grant you on half the evidence you asked for,
and nothing would tell you. Any-of has to be named.

**Fails closed**, including on an EMPTY requirement — `scopeAllows(claims)` with
no scopes is **false**, not true. "Requires nothing" is almost always a route
someone forgot to configure, and vacuous-true is how a gate silently stops
gating. A genuinely public route is declared (§11.4).

**No pattern matching.** `read` does not imply `read:orders`; `Read` is not
`read`; `*` is a scope named `*`. Same rule as `capAllows` (§6.6.2), same
reason: RealmID does not interpret your vocabulary, and neither does the SDK.

### 11.4 Layer 2 — the route map

```go
policy := realmid.ScopePolicy{Rules: []realmid.ScopeRule{
    {Path: "/health", Public: true},
    {Path: "/orders/**", Method: "GET", Scopes: []string{"orders:read"}},
    {Path: "/orders/**", Scopes: []string{"orders:write", "orders:read"}},
    {Path: "/reports/**", Scopes: []string{"r:a", "r:b"}, AnyOf: true},
}}
for _, err := range policy.Validate() { log.Fatal(err) }
compiled := policy.Compile()
```

**It denies by default.** A request matching no rule is refused — adding an
endpoint and forgetting to declare its scope must produce a locked door, not an
open one. `Public` exists so that "unauthenticated" is something you SAY, never
something you get by forgetting.

**First match wins**, so place a specific rule before the general one it
narrows. Order-dependence is stated rather than sorted-for: "most specific wins"
needs a specificity metric, and any metric would be a guess about your routing.

**`Validate()` returns every problem, not the first** — including a scope RealmID
would refuse to mint, which would otherwise present as a route no token can ever
satisfy. Run it at startup. `Compile()` does **not** validate.

**`ScopeDecision.missing` — the required scopes the token did not carry, in
BOTH modes (2026-10-01).** On an all-of denial that is the subset it lacked. On
an `anyOf` denial it is the rule's **full** `scopes` list, in declared order —
which is the same definition, because an `anyOf` rule denies only when the token
carries none of them; any one would have satisfied it. Empty whenever the
decision is allowed, and empty on a `matched == false` denial (there is no rule
to be missing from). It reaches the partner's server only — `onScopeDenied` and
`writeDenied` — never the wire.

> Until 2026-10-01 all three languages left `missing` EMPTY on an `anyOf` denial
> (go `scope.go:306-308`, ts `scope.ts:213-221`, java `ScopePolicy.java:82-84`,
> each field doc saying "no single scope is the missing one"), so a denial hook
> could not say which scopes would have let the caller in. The field docs change
> with the code.

#### 11.4.1 Path syntax — `{name}` placeholders (owner ruling Q4, 2026-10-01)

A `ScopeRule` path is the §10.2 glob (`*` = within one segment, `**` = across
segments) **plus** one form: `{name}`, which matches **exactly one non-empty
path segment**. So a GoFr or gorilla/mux route string pastes unchanged:
`GET /orders/{id}` matches `/orders/42`.

**Grammar.**

```
placeholder = "{" name "}"
name        = 1*( ALPHA / DIGIT / "_" / "-" )
```

- A placeholder must be a **whole segment**: immediately preceded by `/` and
  followed by `/` or the end of the pattern. `/orders/{id}` and
  `/orgs/{org}/files/**` are valid; `/v{n}/x`, `/files/{id}.json` and
  `/{a}{b}` are not.
- It compiles to the segment class `[^/]+`. The name is **not captured**, not
  exposed on `ScopeDecision`, and need not be unique (`/{id}/{id}` is valid).
- It mixes freely with `*` and `**` in the same pattern.

**`{name}` is NOT `*`, on exactly one point (revised 2026-11-14, audit row 4,
to agree with `SPEC11_4_1_canon` rule 1 and vector m18):** `*` compiles to
`[^/]*` and so matches an EMPTY segment, but only MID-PATH
(`/orders/*/items` matches `/orders//items`); `{name}` never does
(`/orders/{id}` does not match `/orders//42`). A TRAILING empty segment cannot
reach the glob at all: the matcher first folds one trailing slash, so `/orders/`
is `/orders`, which `/orders/*` does NOT match (vector m18, `match: false`; it
was `true` before this release). gorilla/mux's own default for a `{name}`
variable is `[^/]+`, so the SDK agrees with the router the route string came
from; and an empty segment is not a resource id, so `/orders/` falls to a later
rule or to the default deny rather than being decided by a per-id rule.
`*` otherwise keeps its behaviour — it is shared with `exemptPaths` and
`mfaProtectedPaths`, and matching a mid-path empty segment there is not a defect.

**Every other use of `{` or `}` in a `ScopeRule` path is a `Validate()` error**,
one per offending rule, each naming the rule's index and path:

| Form | Example | Message must say |
|---|---|---|
| regex placeholder (a `:` inside the braces) | `/files/{path:.*}` | regex placeholders are unsupported; use `*` for one segment or `**` for any depth |
| empty | `/a/{}` | empty placeholder |
| bad name character | `/a/{org id}` | name may contain only letters, digits, `_`, `-` |
| not a whole segment | `/v{n}/x`, `/files/{id}.json` | a placeholder must be a whole path segment |
| unbalanced or nested | `/a/{id`, `/a/id}`, `/a/{{id}}` | unbalanced brace |

**`Compile()` makes such a rule inert, never a literal.** A rule with an
invalid brace form compiles to a pattern that matches **no** path, so the
request falls through to later rules and, failing those, to the default deny.
(Today the braces are escaped and matched as literal text, which no real
request path carries, so the observable result is the same — but "inert" is
now the stated contract rather than an accident.) A literal `{` or `}` in a
request path can therefore no longer be matched by any `ScopeRule`.

**Precedence is unchanged: first match wins.** Put the literal route before the
placeholder it would otherwise be shadowed by:

```go
{Path: "/orders/export", Method: "GET", Scopes: []string{"orders:export"}},
{Path: "/orders/{id}",   Method: "GET", Scopes: []string{"orders:read"}},
```

**Where `{name}` applies (owner ruling 2026-10-01).** `ScopeRule` paths and
`mfaProtectedPaths` (§10.2). **`exemptPaths` keeps escaping braces as literal
text.** All three languages share ONE glob compiler today (go `globToRegex`,
`middleware.go:1060`, used by `scope.go:271`; ts `globMatch`, `middleware.ts:608`,
imported by `scope.ts:43`; java `GlobMatcher.toRegex`, used by
`ScopePolicy.java:77`), so the implementation needs a placeholder mode the
`exemptPaths` caller does not enable, rather than a change to the shared
default.

**`SPEC11_4_1_canon` — ONE canonical matcher, no options (owner ruling
2026-11-14).** `exemptPaths`, `mfaProtectedPaths` and
`ScopeRule` paths are all decided by the same function
`canonicalMatch(pattern, kind, path)`, identical in go, ts and java. Normative
cases: `testdata/path-match-vectors/vectors.json` § `matcher` (42 cases); each
language runs all of them and reports the count (its README).

**`SPEC11_4_1_ts_exports` — ts exports `canonicalMatch` and deprecates
`globMatch` (dispatcher decision 2026-11-14, owner may overrule; critic row 7).**
The root entry of `@realm-id/sdk` exports `canonicalMatch(pattern, kind, path)`
(a partner building its own gate MUST use it, so its gate agrees with the SDK's).
`globMatch` stays exported for this release (removing it is breaking) with a JSDoc
`@deprecated` tag pointing at `canonicalMatch`, and is removed in a later release.
Reason: `globMatch` is case-sensitive and does not fold a trailing slash, so a
partner gate built on it leaves `/Admin/x` and `/admin/x/` ungated where the SDK
gates them. *Example.* `globMatch("/admin/*", "/Admin/x")` is `false`;
`canonicalMatch("/admin/*", "mfa", "/Admin/x")` is `true`.

1. **One trailing slash is ignored, on both sides.** If `path` is longer than
   `/` and ends in `/`, exactly one `/` is removed; the same for `pattern`.
   `/orders/42/` is `/orders/42`; `/orders/42//` is `/orders/42/`, which still
   ends in an empty segment.
2. **Literals compare ASCII case-insensitively, and only ASCII.** `A`-`Z` and
   `a`-`z` are equal; every other character, non-ASCII letters included, is
   compared exactly. **Implement it by ASCII-lowercasing both sides, never with
   a regex case flag:** Go's `(?i)` folds `ſ` to `s` and `K` (U+212A) to `k`,
   and JavaScript's `/i` without `/u` folds `É` to `é` — each would disagree
   with the other two languages.
3. **Nothing else is normalised.** No percent-decoding, no `//` collapsing, no
   dot-segment resolution, no `;` stripping. Those belong to the path SOURCE
   (below), which hands the matcher the path its router routes on.
   *Planned, not current:* the step-up gate release (go `0.79.0` · ts `0.66.0`
   · java `0.63.0`) cleans
   `//` and dot segments in the gate's input and supersedes this rule for the
   gate only, from that release; vector r15 (and r12/r13 in ts) changes then.
   The `matcher` cases do not: the gate cleans its input BEFORE calling
   `canonicalMatch`, which stays unchanged.
4. The glob forms are unchanged: `*` one segment (empty included), `**` zero or
   more whole segments with its boundaries kept, `{name}` one non-empty segment
   (`mfa` and `scope` only; `exempt` keeps braces literal).

Why case and slash are folded in the matcher and not made options: Express —
the named ts target adapter (§10) — routes case-insensitively and ignores a
trailing slash by default, so the gate must decide the same path the router
serves: `/Admin/users` and `/billing/charge/` are gated by the rules for
`/admin/users` and `/billing/charge`, and `/orders/Export` by the precedence
example above.

On a case-sensitive or strict router, folding usually gates MORE requests,
but NOT always, because the first match in declared order still wins: with
`[/orders/{id} → orders:read, /Orders/export → orders:admin]`, a request to
`/Orders/export` used to match only the second rule and now matches the first,
so `orders:read` is enough. The same holds for two `mfaProtectedPaths` entries
with different freshness. So, for ALL THREE lists: **write every rule as if
the router folded case and ignored a trailing slash.** Do not register two
routes that differ only in case or a trailing slash, and put the specific rule
before the general one by the folded spelling. For `exemptPaths`, folding
exempts more (`/PUBLIC/x` under `/public/*`).

**`SPEC11_4_1_source` — the path each language hands the matcher.** Cases:
`vectors.json` § `request` (25 cases), with per-language expectations where
the languages differ.

| | path source | before matching |
|---|---|---|
| Go | `r.URL.Path` (percent-decoded by `net/url`) | `400 invalid_path` if the raw path text (`r.RequestURI`, see below) contains `%2F`, `%5C` or `%25` (hex case-insensitive) or a literal `\`, or `r.URL.Path` has a dot segment (owner rulings 9 and 16, 2026-11-14) |
| TS | `req.url` (middleware) / `req.path ?? req.originalUrl ?? req.url` (scope adapter), query removed; not decoded, as Express routes it | — |
| Java | `getServletPath() + (getPathInfo() ?? "")` — decoded, `;params` removed, context path excluded: the path the container and Spring MVC route on | `400 invalid_path` if the RAW `getRequestURI()` contains `%2F`, `%5C`, `%25` or `%2E` (hex case-insensitive), or a dot segment (`.` or `..`, judged after the segment's `;params` are removed, so `..;` counts) |

- **Java answers the refusal itself**, in `RealmFilter` and `ScopeFilter` both,
  before any rule or exemption is consulted:
  `400 { error: { code: "invalid_path", message: "request path is not canonical" } }`.
  A raw `;` is allowed: the servlet path already strips it, so the gate and the
  router see the same path. Both filters match the
  servlet path, never the raw `getRequestURI()`, so `;params`, percent-decoding
  and the context path cannot make the gate and the router disagree.
- **`SPEC11_4_1_ingress` — Java compares the INGRESS routes on the same servlet
  path.** The middleware's own routes (`loginPath`, `logoutPath`, `refreshPath`,
  `mfaVerifyPath`, `recoveryPath`, §10.2) are compared in `RealmFilter` on
  `getServletPath() + (getPathInfo() ?? "")`, context-path relative, the path the
  gate rules above use, so the DEFAULTS (`/login`, `/token`, ...) work under a
  context path. A configured path is context-relative only: a configured value
  that is the full `getRequestURI()` (context path included) does not match. The
  comparison is subject to the same `invalid_path` refusal and the same rule
  ordering as every other rule. *Example.* Context path `/app`, request
  `POST /app/auth/login`: the servlet path is `/auth/login`. A config of
  `loginPath="/auth/login"` matches. A config of `loginPath="/app/auth/login"`
  does not match, so the request falls through to the bearer check. Go and ts have
  no context path and are unaffected. Java gets a context-path test
  (`getContextPath()` non-empty).
- **Go refuses, in the middleware and the `ScopePolicy` adapter, with the same
  `400 invalid_path` body, before any rule or exemption (owner rulings 9 and
  16, 2026-11-14):**
  1. the raw path text contains `%2F`, `%5C` or `%25` (hex case-insensitive),
     or a literal `\`;
  2. `r.URL.Path` has a dot segment (`.` or `..`, judged after the segment's
     `;params` are removed, as in Java). The test runs on the DECODED path, so
     an encoded `%2e%2e` segment is refused like a literal one (r11-r14).

  Rule: the gate judges the same path the router serves. `r.URL.Path` is
  decoded, and a router may resolve a dot segment, so neither an encoded
  separator nor a dot segment can be matched safely: both are refused. Go keeps `r.URL.Path` as the matched path and does not refuse `%2E` on its
  own (`/admin/%2Eenv`, r20).

  **The raw path text is the WIRE text: `r.RequestURI`**, with any `?query`
  removed and, in absolute form (`http://host/p`), the scheme and authority
  removed (dispatcher decision 2026-11-14, doc-review row 3). Only when
  `r.RequestURI` is empty or `*` (a request built in-process) does Go scan
  BOTH `r.URL.RawPath` and `r.URL.EscapedPath()`. Neither field is enough
  alone, verified on go 1.27.2 (`auth/.scratch/dsdk-goprobe2/out.txt`):
  `net/url` leaves `RawPath` EMPTY when the raw text equals its default
  escaping (r09 `/admin%5Cusers`, r10 `/%2561dmin/users`), and
  `EscapedPath()` re-escapes the DECODED path whenever `RawPath` holds a
  character such as `|`, `{`, `}`, `^` or `"`, which turns `%2F` back into a
  real `/` (r24 `/files/a%2Fb|` gives `EscapedPath()` = `/files/a/b%7C`).
  The literal `\` is refused explicitly so the two branches agree (r23):
  `EscapedPath()` renders it `%5C`. No browser sends one (it converts `\` to
  `/` in http(s) URLs). The Go request runner checks every case in both
  branches.
- **ts keeps raw-path matching** (owner ruling 9): its raw path is what Express
  routes on, so `%61` stays encoded and simply matches no rule (r03, r04).

Changed rows of the v0.63.0 table (now `matcher` cases): `/orders/{id}` matches
`/orders/42/` (**m14**, was no); `/orders/*` no longer matches `/orders/`
(**m18**, was yes — it is `/orders`); `/orders/{id}/` matches `/orders/42`
(**m15**). Unchanged: `/orders//42` against `/orders/{id}` is no (**m25**);
`/orders/**` matches `/orders` and `/orders/`. The earlier "no normalisation"
rationale — a gate must not decide a path the router routes elsewhere — is the
reason for THIS rule.

> **Aligned in v0.63.0 (owner ruling 2026-10-01):** `/x/**` matches
> the bare `/x` in all three languages — ts and java move to Go's behaviour
> (§10.2; BREAKING there). Until a partner is on v0.63.0, a ts/java rule that
> must cover the bare prefix lists it explicitly: `/x` and `/x/**`.

### 11.5 Layer 3 — framework adapters

| Language | Adapter |
|---|---|
| Go | `compiled.Middleware(...)` — `net/http` |
| TypeScript | `createScopeMiddleware(...)` — Express/Connect; `fastifyScopeHook(...)` |
| Java | `ScopeFilter` — a servlet `Filter` (works in Spring MVC / Boot unchanged) |

Mount them **inside** the auth middleware, which is what verifies the token and
puts the claims where the adapter reads them. Mounted outside, there are no
claims and every request is — correctly, and unhelpfully — denied.

They answer **403** with RFC 6750 §3.1's `insufficient_scope`, and deliberately
**do not name the missing scopes on the wire**: telling an unauthorized caller
which permissions they lack is a map of your authority model, handed out for
free. The names reach *your* server through the denial hook.

#### 11.5.1 Shaping the 403 — `writeDenied` (owner ruling Q3, 2026-10-01)

A partner whose clients already parse a different 403 body can supply a hook
that writes the denial response. **Unset, nothing changes**: status `403`,
`Content-Type: application/json`, and exactly these bytes, in all three
adapters —

```
{"error":{"code":"insufficient_scope","message":"this token does not carry the scope required for this route"}}
```

| Language | Where | Signature |
|---|---|---|
| Go | `ScopeMiddlewareOptions.WriteDenied` | `func(w http.ResponseWriter, r *http.Request, d ScopeDecision)` |
| TS | `ScopeMiddlewareOptions.writeDenied` (both adapters) | `(req: ScopeReqLike, res: ScopeResLike, decision: ScopeDecision) => void \| Promise<void>` |
| Java | new `ScopeFilter(policy, onDenied, writeDenied)` constructor; the two existing constructors are unchanged and mean "no writer" | `@FunctionalInterface interface ScopeDeniedWriter { void write(HttpServletRequest req, HttpServletResponse res, ScopeDecision decision) throws IOException; }` in `dev.realmid.sdk.scope` |

**When it runs: on EVERY denial** — a matched rule the token does not satisfy,
a `matched == false` default deny, and a nil/null policy. It never runs on an
allowed request. A partner who wants a different body for an undeclared route
branches on `decision.matched` inside the hook; the SDK does not split them,
because a client must be able to parse every 403 from one route map with one
parser.

**Order: `onScopeDenied` first, then `writeDenied`.** Observe, then respond —
so the existing promise that `onScopeDenied` runs "before the 403 is written"
stays true. Both receive the same decision value. The wrapped handler is never
called.

**The status defaults to 403 and the response always ends.** The hook owns
headers and body; the SDK guarantees it cannot fail open into a `200` or hang
the request:

- **Go.** The hook receives a wrapper around `w`. If the hook calls `Write`
  without `WriteHeader`, the status sent is `403`, not net/http's implicit
  `200`. If it returns having written nothing, the SDK calls
  `WriteHeader(403)`, empty body. An explicit `WriteHeader(n)` by the hook is
  honoured — the status is the partner's to choose, and SHOULD be 403. The SDK
  sets no `Content-Type` in hook mode. A panic propagates.
- **TS, Express/Connect.** The adapter sets `res.statusCode = 403`, then calls
  the hook. If the hook returns a Promise, the adapter awaits it. Afterwards, if
  `res.writableEnded === false`, the adapter calls `res.end()` (empty body).
  `ScopeResLike` gains an optional `writableEnded?: boolean` (Node's
  `ServerResponse` has it); when it is absent the adapter does not end the
  response. A throw or a rejected Promise goes to `next(err)`; no fallback body
  is written.
- **TS, Fastify.** The adapter calls `reply.hijack()`, sets
  `reply.raw.statusCode = 403`, and calls the SAME `writeDenied` with
  `reply.raw` as `res`, with the same await-then-end rule; errors go to
  `done(err)`. The structural reply type gains optional `hijack()` and `raw`; if
  `writeDenied` is set and either is missing, the adapter calls
  `done(new TypeError(...))` rather than silently writing the default body.
- **Java.** The filter calls `onDenied`, then `res.setStatus(403)`, then the
  writer. It writes nothing afterwards; the container commits on return. An
  exception propagates.

**Nothing about what the hook may reveal is enforced.** It receives the full
decision, `missing` included (§11.4); writing those names to the wire is the
map-of-your-authority-model leak described above, and is the partner's call.

There is no Gin/Echo/Fiber adapter, and no Spring-native one. These SDKs take
zero external dependencies (Java's only web dependency is a `compileOnly`
servlet API), and importing a framework would put it in every partner's tree
including the ones who do not use it. Layer 2 is the adapter surface — three
lines in any framework:

```go
r.Use(func(c *gin.Context) {
    cl, _ := realmid.ClaimsFrom(c.Request.Context())
    if !compiled.Decide(cl, c.Request.Method, c.Request.URL.Path).Allowed {
        c.AbortWithStatus(http.StatusForbidden)
        return
    }
    c.Next()
})
```

### 11.6 Token scope vs `capAllows` — which to use, and when

Both are correct. They trade different things, and mixing them without deciding
gets you the worst of both.

| | token scope (§11) | `capAllows` (§6.6.2) |
|---|---|---|
| per-request I/O | none | one live read |
| revocation lag | the realm's `access_ttl_seconds` (1..86400) | **zero** |
| where the map lives | your repo | your repo |

**The rule: token scope by default; `capAllows` for operations where a stale
grant is unacceptable** — money movement, permission administration, data
export.

`capAllows` is **not deprecated**. Token-carried scope converts zero-lag
revocation from *impossible* to *bounded*; it does not replace it. Set
`access_ttl_seconds` to the lag you can accept.

### 11.7 Renaming a scope

`POST /platforms/{id}/scopes/rename` (realm owner) rewrites one of your scope
strings across every user API key cap in the realm, in one transaction:
idempotent, deduping on collision, `?dry_run=true` for the counts.

**Not reversible in general** — where a key held both `from` and `to`, the merge
destroys what a reversal would need. That is why the dry run and the audit
record exist.

Refused on a `realmid`-audience realm, whose vocabulary is RealmID's own
catalog. `realm_roles.permissions` is not renamed for the same reason: it is
validated against that catalog on every write, in every realm, so it cannot hold
your vocabulary.

### 11.8 Retiring a scope — no endpoint, and none needed

ADR-097 §G's `POST /platforms/{id}/scopes/remove` **is deleted** (ADR-100 D10),
along with its `on_empty` enum, its `scope_removal_would_uncap` / `409` branch
and its `invalid_on_empty` error. There is nothing to call.

**Retiring a scope is self-healing.** Stop emitting the string in the
`role_permissions` list you supply at every token mint (§4.1 / §4.2), map no
route to it, and a stale entry in a stored cap never survives an intersection
again. It is inert the moment you stop naming it. The endpoint was doing work
that the narrowing rule now does for free.

**§11.7 rename is untouched** — that is the operation you genuinely cannot do by
hand, because renaming a value stored as a plain array element has to happen
everywhere at once.

If you want a key gone rather than a string retired, revoke the key
(`realm.userApiKeys.revoke`). Removal never revoked anything you had not named,
and now nothing does.

## 12. Roadmap (deferred)

Detailed proposals tracked in repo `TODO.md`. Headlines:

- **`permissions[]` JWT claim** — `realm_roles.permissions` is stored,
  editable, **and enforced server-side at request time** (ADR-074,
  DB-resolved — see §6.3); only inlining the claim into the access
  token remains deferred. The claim is explicitly *not* needed for
  enforcement — it would serve partner-side **offline** authorization
  only. When demand materializes it's added non-breakingly by sourcing
  from the catalog. No committed ETA.
- Webhooks (`realm.webhooks.verify(payload, signature)`)
- OpenID Connect discovery (`/.well-known/openid-configuration`)
- Impersonation (`auth.impersonate({ targetUserId, reason })`)
- ~~WebAuthn / passkeys~~ — **specified 2026-11-28 in §16** (issuer ADR-126; NOT BUILT, UNRELEASED).
- Custom domains for hosted UIs
- CSRF protection layer in the middleware (double-submit-cookie pattern)
- ~~BFF on-behalf-of parity for the TS SDK's current-user session/MFA
  methods (§4.5–4.10)~~ — **CLOSED 2026-08-21 by measurement, not code.**
  Against a live issuer a platform bearer plus a bare
  `X-On-Behalf-Of-User` answers `401 x_user_token_required`, and a
  platform bearer plus `X-User-Token` — with no id at all — answers
  `200`. `realm.withUserToken()` already sends that shape in all three
  SDKs, so TS was never missing the working mode; the mode it was
  "missing" is the one the issuer refuses. Go and Java now refuse a
  tokenless on-behalf-of call locally (see §4.7)
- Idempotency-key pass-through on mutations

## 13. Versioning

The repository tags each SDK independently. Surface changes that break
wire compatibility require **all three** SDKs to bump together. The
spec in this document is authoritative; if an SDK diverges, it is a
bug in that SDK, not a permitted variation.

**Tag forms.** The Go SDK is a *subdirectory* module
(`github.com/Realm-ID/sdk/go`), so its release tags MUST use the
**slash** form `go/vX.Y.Z` — that is the only form
`go get github.com/Realm-ID/sdk/go@vX.Y.Z` resolves. The `go-vX.Y.Z`
hyphen label is a legacy human convention (stopped at `go-v0.10.0`) and
is **not** a resolvable module version; do not cite it as an install
target. TS and Java use `ts-vX.Y.Z` / `java-vX.Y.Z`.

**Per-language tag matrix** (latest released ↔ this SPEC version):

| Language | Latest released tag | Notes |
|----------|---------------------|-------|
| Go       | `go/v0.68.0` (tagged 2026-10-17)                            | slash form; resolved by `go get`. `0.68.0` adds the ADR-115 phone-delivery surface (§3.1 four codes, §4.1.4a, §6.5 `phone_otp`, §6.16, §X.1; issuer spec 0.60.0); `go/v0.67.0` was the previous tag. Carries §4.1.7 `OnIdentityResolved`, the v0.63.0 surface (§5.1, §5.1.1, §6.7, §10.1, §10.2, §11.4-11.5) and §4.3a. This cell read `go/v0.63.0` until 2026-10-09. The ADR-111 surface (§4.1.8, §4.10, §6.3 passwords) shipped in `go/v0.65.0` (2026-10-12). |
| Web core | no `web-v` tag (published 2026-10-17 by the `ts-v0.56.0` publish-npm run) | `@realm-id/web@0.11.0` (with web-admin 0.23.0, web-bff-realmid 0.8.0): ADR-115 `phoneChannels` / `offersPhoneLogin`. 0.9.0 was cross-tab refresh, `logout({ all })`. |
| TS       | `ts-v0.56.0` (tagged 2026-10-17; `ts-v0.55.0` was previous) | `@realm-id/sdk@0.56.0` (ADR-115 surface added) with `@realm-id/web-admin@0.23.0`. At Go `0.67.0` parity: §4.1.7, the v0.63 surface, the ADR-111 / ADR-104 R-e surface (§4.1.8, §4.10, §6.3 passwords, `revokedSids`) and the ADR-049 amendment (`tenant_disabled`, `joined_via`, bulk status, `sign_out` on detach). This cell read `ts-v0.54.0` until 2026-10-17. |
| Java     | `java-v0.52.0` (tagged 2026-10-17; `java-v0.51.0` was previous) | `dev.realmid:sdk:0.52.0` (ADR-115 surface added). At Go `0.67.0` parity: the same surfaces as TS above, plus the §3.1 password codes, `Session.revokedSids()`, `PasswordResetConsumed`, `PasswordSet`. This cell read `java-v0.50.0` until 2026-10-17. |

> ⚠️ **This table was stale by TWO releases on every language** until 2026-09-21 — it
> read `go/v0.58.0` / `ts-v0.51.0` / `java-v0.48.0` while the repo held `go/v0.60.0`,
> `ts-v0.52.0` and `java-v0.49.0`. That is not a cosmetic drift: a release cut from
> these numbers would have tried to re-use `ts-v0.52.0` and `java-v0.49.0`, which
> already exist. The note below has said "`git tag` is the source of truth" all along;
> it means it. **Read the tags, then fix this table in the same commit.**

> The three languages ship in lockstep per SPEC change (matching
> CHANGELOG entries); this matrix drifts between releases — `git tag`
> in this repo is the source of truth. Browser packages
> (`@realm-id/web@0.7.0`, `@realm-id/web-admin@0.17.0`,
> `@realm-id/web-bff-realmid@0.6.0`, `@realm-id/web-react@0.5.1`, adapters) are
> versioned per-package under `web/` — read them off each `package.json`, not
> off this line, which has drifted before.

## 14. Split signing and login → token (ADDED 2026-10-27, UNRELEASED)

> ⚠️ **UNRELEASED. Additive: no clause above is rewritten.** Where §4.1.1 says `login` returns
> tokens, read it with §14.1 once the SDK carrying this section ships. This SPEC has no version
> number of its own; its versioning is the tag matrix in §13 plus the `SPEC<n>_<m>` test-name
> tags. This section ships in the next go/ts/java release (lockstep, §13), whose version is not
> chosen yet. Cite as `SPEC14_1_login_token`, `SPEC14_2_partial`, `SPEC14_3_cosign`,
> `SPEC14_4_trust`, `SPEC14_5_shares`, `SPEC14_6_handshake`, `SPEC14_7_metrics`,
> `SPEC14_8_integration`, `SPEC14_10_actor`, `SPEC14_11_create_org`, `SPEC14_12_ci_rotation`,
> `SPEC14_14_dealer`, `SPEC14_15_browser_dealer`.
> Why: `DECISIONS.md` 2026-10-27; owner rulings are recorded there (latest wins; ONE release); the HTTP contract is `issuer/docs/swagger.yaml` (authoritative, wins over this text).

### 14.1 Login → token everywhere (R44)

`login` authenticates a person and returns the refresh token, user and tenant list. The SDK never
reads `access_token` from a login response. Every access token comes from `/auth/token`, or
`/auth/token/partial` when the realm is split (option `split: true`). People send `refresh_token`
+ `tenant_id`; the SDK calls it automatically when login returns exactly one tenant (today's
§4.1.1 behaviour) and after tenant choice otherwise. Bots (`api_key`, `user_api_key`, token
exchange, install pass) send the credential to the token endpoint in ONE call and get an access
token ONLY, no refresh token (ADR-089). R58 extends this to `user_api_key` and supersedes
ADR-089's carve-out for user keys: when the token expires the caller presents the key again, so a
revoked key stops working on its next use. CURRENT code: `loginAsUserKey` still returns a refresh
token until R58 is built. The platform-token manager sends `platform_api_key` to `/auth/token`
for EVERY realm and receives a finished `Bearer` token (R49). So does a token exchange (WIF) that
yields a PLATFORM token (R53; today EVERY WIF exchange does, until R12's SA target lands):
`/auth/token` serves it on every realm, split or not, signed whole with the platform key (R45).
`/auth/token/partial` refuses both with a coded `400` (`platform_grant_not_partial`). A token
exchange that yields a USER token on a split realm goes to `/auth/token/partial`.
`/auth/mfa/verify`, `/auth/invitations/accept` and `/auth/mfa/recovery` follow the login
rule (R51). Cross-calls: `/auth/token` on a split realm answers `409 split_signing_required` for
every grant that yields a user token (the platform-token grants above are exempt);
`/auth/token/partial` on a normal realm answers `409 realm_not_split`. There is ONE release
(R62): no release A or B and no `Deprecation` header (this supersedes R52). A bot grant sent to
`/auth/login` is refused with `400 login_grant_removed`. The SDK carries NO fallback to
`/auth/login` (R71): it needs the new issuer, and the issuer, the SDKs and RealmID's BFF cut over
together.

### 14.2 One partial shape (R44)

`/auth/token/partial` always answers `token_type: "partial"` and `signing{kid, header, payload,
partial_ri}`. A rotated `refresh_token` is present iff the grant sent was `refresh_token`; the SDK
knows which case it is from the grant. There is no `refresh_only` branch. It takes the same claim inputs as
`/auth/token` (`product_roles`, `scope`, `custom_claims`; R54a). A lost reply retried
with the spent refresh token is reuse and ends the session (R32). On a non-base realm the people
call carries the partner's platform JWT in `Authorization` (R29).

### 14.3 Co-signing

The SDK completes RI's EXACT `header.payload` bytes, refuses a foreign `iss`/`typ`, verifies the
finished signature under the public key from its own store, and only then releases the token
(verify-before-release). The ladder is constant-time (R27). A share is never logged.

### 14.4 Trust

A `split: true` verifier trusts only the public keys of the partner's bundle (plus a previous key
until `trust_until`) and NEVER the issuer's JWKS (R39). Construction fails without a trust source,
and a share source given WITHOUT the split switch is equally a construction error (set both or
neither). A token under an unpinned `kid` is refused with the coded error `unpinned_kid`
(`ErrCodeUnpinnedKID`). A share source that cannot be read is `share_load_failed`, never
`jwks_fetch_failed`. The expected `iss` of a co-signed token is `issuerUrl + "/" + realmId` (the
issuer's public URL, no trailing slash; `issuerUrl` defaults to `baseUrl`, §1).

**Previous-key window (R91, ADR-068:908).** A rotation retires the old split key but keeps it
trusted until `trust_until` = rotation time + one access-token lifetime + 5 minutes of clock slack.
The lifetime is the longest `expires_in` the SDK has seen on a co-signed mint, never less than 15
minutes. There is no caller-set window and no 24-hour default (the 24 hours in the custody swagger
is the full-to-split overlap, a different thing). A lost-half recovery keeps no previous key.

**The base realm is verified like any realm (owner D3/D4, 2026-10-29).** There is NO base-trust
secret, no `realmid-base-public-keys` secret and no base-only trust rule. The issuer verifies a
base-realm token from its own database (`realm_keys`) exactly as it verifies a partner realm's; a
`split: true` SDK verifier for the base realm (RealmID's own BFF) trusts its own bundle exactly as a
partner's does (above). The only base-realm difference in split signing is WHO holds the second
share (RealmID's BFF). `trust_until` has ONE encoding: an int64 of unix SECONDS (R91), in the
`ShareBundle` `previous[]` entries and the Redis `…:public` document. (This replaces the C5#6
base-trust JWKS paragraph and its RFC 3339 `trust_until` string, both withdrawn by D3/D4; the
history is in `DECISIONS.md` 2026-10-29.)

### 14.5 Share sources

`ShareSource.Load(ctx) → (bundle, version)`. Core, stdlib only: environment (read-only) and file
(atomic rename, mode `0600`, KEK required outside local dev). Add-ons: GSM (R35) and Redis + KEK
(AES-256-GCM, KEK id per entry, persistence required) (G6, R39). Writable sources implement a
write method.

**Share envelope v1 (R93)** is the ONE at-rest format for the file store, Redis, GSM-with-KEK and
the CLI: `{"v":1,"alg":"A256GCM","kek_id":"<16 hex>","nonce":"<b64url 12 bytes>","ct":"<b64url
ciphertext||16-byte tag>","ver":"<version>"}` (`ver` only where the source carries its own
version; the file store omits it). AES-256-GCM with a random 96-bit nonce; the AAD is the UTF-8
string `realmid-share/v1|<realm>|<kek_id>`, so a bundle copied to another realm, or an envelope
whose `kek_id` is edited, fails to open. The realm is an INPUT of the source (Go
`FileShareOptions.Realm`, required with a KEK), never read from the envelope. `kek_id` is the first
16 hex of `sha256("realmid-kek-id/v1" || kek)`, so every language and the CLI derive the same id.
A load under a KEK whose id differs from the envelope's fails without trying to decrypt. Plaintext
(no KEK) is the file source's local-dev mode only.

**Rotation** (`RotateSplit`) opens with the lease `POST …/rotation-lease` whose body is
`{"reason": "rotation" | "recovery"}` (R92: `recovery` when the caller sets the recovery option), so
the issuer can apply the recovery cap, audit it and email the contacts. The lease answers 200
`{"lease_id": "<id>", "expires_at": "<RFC 3339>"}` (issuer owner ruling C5#1) and the SDK sends that
`lease_id` as the optional `lease_id` field of the upload `POST …/signing-keys/split` of the SAME
rotation or recovery. While an unexpired lease is held, an upload with an absent or different
`lease_id` is `409 rotation_lease_held`; the SDK surfaces it as that existing error code (no new
type) and never retries. A lease answer with no `lease_id` (an older issuer) uploads without one.
The FIRST upload (the realm is normal, `init`) takes no lease. A source with no write
method fails with `share_source_read_only` before anything is sent. Pods sync through `realmid:share:<realm>:version` (pub/sub + ~30 s poll) and one
rate-limited re-read on an unknown `kid`. Rotation and lost-half recovery run on a writable store;
an environment source emits `rotation_due` and recovers through the CLI.

### 14.6 Handshake and readiness (G16)

The SDK handshakes at startup and after every share reload. A failed handshake on the realm's
sole active key, or a share that cannot load, makes the BFF not-ready. A handshake failure stops
and alerts; it never loops. RealmID never half-signs a caller-chosen message.

**Wire (R93).** `POST …/signing-keys/split/{kid}/handshake` answers the challenge `{nonce,
partial_ri}` (`partial_ri` base64url). The SDK completes the exponentiation over the digest
`sha256("realmid-split-handshake/v1|<realm>|<kid>|<nonce>")` (that digest IS the message the
PKCS#1 v1.5 SHA-256 encoding wraps) and answers `POST …/handshake/complete` with `{"sig":
"<base64url, no padding, k bytes big-endian>"}`. The handshake answer is GoFr-wrapped:
`{"data":{"nonce","partial_ri"}}`; every other split route answers bare.

**Downgrade preimage.** A downgrade is co-signed over its own purpose-bound challenge,
`POST …/signing-keys/split/downgrade/challenge` (answer wrapped like the handshake). The digest is
`sha256("realmid-split-downgrade/v1|<realm>|<kid>|<nonce>")`, used exactly as the handshake digest
(that digest IS the message the PKCS#1 v1.5 SHA-256 encoding wraps), and the result is sent as the
`cosig` of `POST …/split/downgrade`. A handshake partial is never valid for a downgrade or the
reverse. Pinned by the `downgrade` case in `testdata/split-vectors/vectors.json`.

### 14.7 Metrics (R37)

`realmid_cosign_total{result}` and `realmid_share_load_total{source,result}`, in the partner's
own monitoring. The SDK sends nothing to RealmID about co-sign failures.

### 14.8 Integration token handler (R47, R50, R67.2)

A ready-made server-side handler a target platform mounts; it takes the install pass, rate-limits,
and calls the token endpoint for the realm's custody with `grant_type=integration_installation`.
The handler sends the TARGET realm's platform token in `Authorization` and forwards the pass in
`X-User-Token` (R67.2: the pass is the carried actor, not a body field; a pass anywhere else is
`401 install_pass_invalid`). The source platform's BFF mints the pass with its own platform token and
no actor (`POST /integrations/installations/{id}/pass`, existing unrevoked install only).
On a split target the handler FINISHES the half-signed answer and returns a normal token; on a full
target it relays the issuer's answer unchanged. The pass carries `source_org_id` (R54b), so the
mint names the acting org of the source platform. It does no authorization of its own. There is NO
registration canary in v1 (R94): registering the endpoint stores the URL only, and a wrong URL shows
on the first real integration sign-in. The direct integration grant on `/auth/login` is removed (R34).

**Inbound and outbound shape.** The caller POSTs `{"pass": "<install pass>"}` (body at most 8 KiB).
Answers: `405` + `Allow: POST` for another method; `400 bad_request` for a missing pass; `429
rate_limited` + `Retry-After: 60` over the limit; `502` for an unreachable or unreadable token
endpoint or a co-sign that fails; otherwise the token answer, always with `Cache-Control:
no-store`, and an issuer error relayed with its status, body and `Retry-After`. Errors are
`{"error": {"code", "message"}}`. The limiter is per client: the option **`clientKey`** names the
bucket of a request (Go `IntegrationHandlerOptions.ClientKey func(*http.Request) string`, default
the host of `RemoteAddr`; ts `clientKey: (req) => string`, default ONE global bucket; Java
`Function<String,String>` over the remote address, default identity). Java's `Response` carries
headers (`Response(int status, Map<String,String> headers, String body)`).
The base realm is not an integration target (R68.2): RealmID's BFF mounts no handler.

### 14.9 Scope and public names (R86, R91-R95)

Server-only entry point; browser packages are structurally excluded. The ONE browser exception is
the dealer of §14.15 (`@realm-id/web-admin`): it generates, splits and uploads a key, and never
co-signs, loads a share source or holds a share after it returns. Go and Java ship it in the
core artifact; TypeScript ships it ONLY at the subpath `@realm-id/sdk/split`, which `index.ts`
neither imports nor re-exports (a test walks the import graph). Applies to go, ts and java at
parity. Names follow §3.1's rule: one stem, each language's idiom.

| concept | Go (`realmid`) | TypeScript (`@realm-id/sdk/split`) | Java (`dev.realmid.sdk.split` unless noted) |
|---|---|---|---|
| split realm | `Config{Split: true, ShareSource: s}` | `createSplitRealm({...cfg, shareSource})` | `Realm.builder().split(true).shareSource(s)` |
| construction rule | a source without `Split`, or `Split` without a source, fails `NewRealm` | type-enforced (the factory requires the source) | as Go, at `build()` |
| source / writable | `ShareSource`, `WritableShareSource` | same names | same names |
| load / store | `Load(ctx) (*ShareBundle, string, error)`, `Store(ctx, *ShareBundle) (string, error)` | `load({signal?})` → `{bundle, version}`, `store(bundle, {signal?})` → version | `load()` → `ShareSource.Loaded`, `store(bundle)` → version |
| core sources | `NewEnvShareSource`, `NewFileShareSource` | `envShareSource`, `fileShareSource` | `ShareSources.env`, `ShareSources.file` |
| file options | `FileShareOptions{KEK, LocalDev, Realm}` | `{kek?, localDev?, realm?}` | `FileShareOptions(kek, localDev, realm)` |
| values | `ShareBundle`, `ShareEntry`, `PreviousKey`, `PartialSigning` | same | same (records) |
| low-level co-sign | `CompletePartial`, `CompleteHandshake`, `CoSign` | `completePartial`, `completeHandshake`, `coSign` | `CoSigner.completePartial/completeHandshake/coSign` |
| rotation | `(*SigningKeysClient).RotateSplit(ctx, src, RotateSplitOptions{KID, Recovery})` | `rotateSplit(realm, src, {kid, recovery?})` | `SigningKeysClient.rotateSplit(src, opts)` (`dev.realmid.sdk.signingkeys`) |
| integration handler | `NewIntegrationTokenHandler(r, IntegrationHandlerOptions{RatePerMinute, ClientKey}) http.Handler` | `createIntegrationTokenHandler(r, {ratePerMinute?, clientKey?})` → `(Request) => Promise<Response>` | `new IntegrationTokenHandler(r, opts).handle(method, clientKey, body)` → `Response(status, headers, body)` |
| codes | `ErrCodeUnpinnedKID`, `ErrCodeShareLoadFailed`, `ErrCodeShareSourceReadOnly` | `"unpinned_kid"`, `"share_load_failed"`, `"share_source_read_only"` | `ErrorCode.UNPINNED_KID`, `SHARE_LOAD_FAILED`, `SHARE_SOURCE_READ_ONLY` |

There is no previous-trust option on the rotation call in any language (§14.4). Every listed code is
registered in all three taxonomies (`scripts/taxonomy-parity.py`) and none gets a typed subclass:
they are not raised for partners to branch on by type (§3.1). The env source's rotation refusal is
`share_source_read_only` in all three. A share is never printed: Go `ShareEntry.Format`, ts
non-enumerable `d_partner`, Java `ShareEntry.toString` override. ts `load`/`store` take an optional
`{signal: AbortSignal}`; Java stays synchronous and add-ons take a timeout in their options.

**Specified here, NOT yet built in Go** (tracked in `sdk/TODO.md` § Go SDK only): the startup
handshake and readiness entry point (`(*Realm).SplitReady(ctx) error`, ts `splitReady(realm)`, Java
`Realm.splitReady()`), the metrics hooks and their label values (`realmid_cosign_total{result=ok|
refused|bad_signature|unpinned_kid}`, `realmid_share_load_total{source=env|file|gsm|redis,
result=ok|error}`) [proposed], `rotation_due`, the public-only key list (`PublicKeyList`,
`NewPublicKeySource` / `publicKeySource` / `ShareSources.publicKeys`; if built it carries
`trust_until` as int64 unix seconds, the only encoding, §14.4), the `ShareWatcher` hook, and
logging the fingerprint (not the kid) of an unpinned key.

### 14.13 Add-on share sources (R35, R39, R95)

GSM and Redis sources are add-ons: the core stays stdlib-only. Names [proposed, add-ons unbuilt]:

| | Go module (own `go.mod`) | npm | Maven artifact |
|---|---|---|---|
| GSM | `github.com/Realm-ID/sdk/go/secrets/gsm`, tag `go/secrets/gsm/vX` | `@realm-id/sdk-secrets-gsm` | `realm-id-sdk-secrets-gsm` |
| Redis | `github.com/Realm-ID/sdk/go/secrets/redis`, tag `go/secrets/redis/vX` | `@realm-id/sdk-secrets-redis` | `realm-id-sdk-secrets-redis` |

**Versions (R95).** The ts and java add-ons have their OWN tags and versions, not lockstep with the
core `ts-v*` / `java-v*` tags; the Go add-ons have their own module tags as Go requires (R35). A
`TODO.md` never goes under `sdk/go/`.

Every add-on implements `ShareSource` / `WritableShareSource` over an injectable client interface
(so tests use a fake), seals with envelope v1 (§14.5), and Redis lays keys out as
`realmid:share:<realm>:bundle|public|version` with persistence required (R39(2)). The KEK env var
is `REALM_ID_SHARE_KEK`: `<b64url 32 bytes>[,<b64url 32 bytes>…]`, the FIRST the write key.

**Redis `:public` content (as built, `go/secrets/redis/redis.go`).** `realmid:share:<realm>:public`
is plain JSON (never sealed): `{"realm": "<realm>", "keys": [{"kid","n","e"}, …], "previous":
[{"kid","n","e","trust_until"}, …]}`. `keys` holds one entry per CURRENT share, `previous` the
retired keys still trusted (omitted when none), `n`/`e` the base64url RSA public parameters. It
carries NO `d_partner` and no private material of any kind, so a reader that may only verify can be
given this key and not `:bundle`. `Store` writes `:bundle`, then `:public`, then `:version` last.

### 14.10 Platform token always, and the actor model (R60, R61, R64-R68)

**Presentation (R60).** Every issuer call carries the realm's platform token in `Authorization`.
A person's, key's, service account's or revocation-link token rides in `X-User-Token` (the
"escort form"). Exempt: the platform mints (`platform_api_key`, a WIF exchange yielding a platform
token) and the public well-known, health and OpenAPI routes. A user JWT, key session or SA session
as the bearer is `401 platform_bearer_required`. Opaque body credentials (refresh token, MFA
challenge, reset and invite tokens) stay in the body. The SDK modes that put a user token in the
bearer slot are REMOVED, with a `### Breaking` entry in each SDK changelog: go `resolveOnBehalfOf`
UserBearer, `MintMFAChallenge{AccessToken}`, `MeAuth.UserBearer`, `PassthroughOptions.UserBearer`;
ts per-call `bearer`; java `applyBearerTrio` [names from plan v3 § 3.7, not re-read in source].

**No actor (R61).** A bare platform token passes ONLY: the sign-in front door (`/auth/login`,
`/auth/token` refresh and bot grants and the pass exchange, login-time MFA verify and recovery,
first-login MFA enrol (`/auth/mfa/enroll` with the refresh in the body, only before any access token
exists, R77/R84),
`/auth/logout` by refresh token, `send-login`, the identity-provider list, password reset,
invitation inspect and accept, `GET /domains/resolve`); create-org-with-owner (§14.11); the boot
read `GET /platforms/mine`; split-key rotate, recover, handshake and lease (R67.3, R73); and the
pass mint. Everything else answers `403 actor_required`. A carried actor is judged by its own
rights (a person's live role, a key's cap and the never-via-key list R55, an SA's role).

**Typed error.** `403 actor_required` surfaces as the typed error of R86 with the hint "This action
needs a user or service account. Send its token in X-User-Token." (Go sentinel `ErrActorRequired` (carried in `RealmError.Cause`; also `ErrCodeActorRequired` and `IsActorRequired(err)`), ts `ActorRequiredError extends RealmError` (also `isActorRequired(e)`), java `ActorRequiredException extends RealmException` (also `RealmException.isActorRequired(t)`)). The SAME typed
error covers the SDK's local refusal and the server's `403 actor_required`: each SDK's response decoder
special-cases that code (the first code mapped to a subclass), and a cross-SDK parity test pins it. The
web packages add nothing. A partner job that forgets the actor fails loudly. A partner's `auth.OnBehalfOf`
fallback to a bare call becomes this error (R67 notice).

**Administration (R64, R65).** `platform_api` is app-runtime only. Administration (identity
providers, sources, WIF bindings, realm settings, integration publishing) is done by PEOPLE as the
carried actor; every such gate is a PERMISSION check, never an "is human" test. Service-account
management needs a carried actor (R56 superseded). The hard human-only checks are R9(2), R38,
R40, R55.

**Release notes for partners (R77-R79).** R77/R84: first-login MFA enrolment (refresh in the body,
before any access token exists) is a front-door call; enrolment after login needs `X-User-Token`.
R78: `401 x_user_token_required` is retired; the same situation answers `403 actor_required`.
`### Breaking` (R79): after the release a refresh on a session started by a `user_api_key` sign-in
is refused with `401 m2m_refresh_withdrawn`, as ADR-089 did for earlier machine refresh tokens; the
holder signs in again with its key.

### 14.11 Create org seats its owner (R67.1)

`tenants.create` takes the first owner and returns the org with that owner seated, in ONE no-actor
call (`POST /platforms/{pid}/tenants`). Seating the first owner is exempt from the seating rule
inside create only; seating any other role needs an actor. A follow-up "set role = owner" call
is not made and not needed (R83: the owner is stored at role `owner`, so the dropped call
changed nothing). (The owner is already required at create today, §6.1; this clause
adds that no actor is needed.)

### 14.12 Partner CI key rotation via the RealmID BFF (R63, R66, R72)

A partner's CI never calls `auth.realmid.dev` itself. It signs in by workload identity at the
RealmID BFF (`api.realmid.dev`, `/auth/workload-session`) as the BASE-REALM `platform_mgmt_api`
identity (R66), which the RealmID BFF carries in `X-User-Token` behind its own base platform token.
`platform_mgmt_api` holds only `platform_api_keys:read|manage` and is refused at every `/auth/*`
sign-in; the BFF's own platform token can never mint a key (R9(2)). The BFF skips step-up only for
a carried `platform_mgmt_api` on a platform-key mint or revoke (R72). The sequence (mint, write to
the partner's secret store, wait for the partner BFF to report the new fingerprint, revoke the
old key) is in `docs/partner-integration-guide.md` §6.4.1. The SDKs have no part in it beyond
the platform token mint, and carry NO fallback to the old path (R71).

### 14.14 Dealing a split key (R5, R22, owner Q3 2026-10-29)

Every DEALER makes the same thing: the SDK rotation and recovery (go `rotation.go`, ts
`rotation.ts`, java `SigningKeysClient.rotateSplit`), the CLI (`realm-id signing-keys init`,
`rotate`, `recover`) and the browser dealer (§14.15). A dealer generates one RSA key, splits its
private exponent into RealmID's half `d_ri` and the partner's half `d_partner`, stores the partner
half, and uploads `d_ri`. The whole key exists only inside the dealer, only until the split (the
accepted R5 residual).

**Key.** RSA with `n` of exactly 2048 bits and `e = 65537` (R22). The issuer refuses anything else
at upload: `400 split_key_size_unsupported` for the size, `400 split_key_invalid` for another `e`,
an even `n`, or `d_ri` that is not in `[1, n)` (issuer `splitcustody/service.go` `validKey`).

**The split modulus is λ(n), and this is canonical (Q3).** With `p`, `q` the key's primes:

- `λ(n) = lcm(p−1, q−1) = (p−1)(q−1) / gcd(p−1, q−1)`;
- `d = e⁻¹ mod λ(n)` (a generator that returns `d` modulo φ(n) is reduced modulo λ(n) first);
- `d_ri` is drawn UNIFORMLY from `[1, λ(n))` with a cryptographic RNG (rejection sampling, never a
  bit-length shortcut);
- `d_partner = (d − d_ri) mod λ(n)`; if `d_partner = 0`, draw `d_ri` again (neither half alone may
  sign, R5);
- so both halves lie in `[1, λ(n))` and **`d_ri + d_partner ≡ d (mod λ(n))`**.

A split modulo φ(n) = (p−1)(q−1) also signs correctly, because λ(n) divides φ(n); the choice of λ
changes nothing on the wire or for a partner. It is canonical so that every dealer passes the same
range and vector checks (below) and matches `testdata/split-vectors/vectors.json`, which is
generated under λ.

**As built, re-checked 2026-11-02** against the source (was a W11 checklist-4 builder list, 2026-10-29):

| dealer | modulus | `d_ri` range | conforms? |
|---|---|---|---|
| go `go/rotation.go:161-200` (`splitExponent` → `splitWithDRI`) | λ (`lambdaOf`, `:165`), `d` reduced mod λ | `1 + rand.Int(λ−1)` = `[1, λ)` (`:166-171`), redrawn on a zero `d_partner` | **yes** (go `0.72.0`) |
| ts `ts/src/rotation.ts:38-46` | λ (`:42`) | `randomBelow(lam)` = `[0, λ)` (`:44`); no zero redraw | λ yes; **range no (0 allowed)**: fix held back behind a constant-time measurement (`TODO.md`, `ts/src/rotation.ts` item) |
| java `SigningKeysClient.java:172-200` (`splitExponent` → `splitWithDRi`) | λ (`lambdaOf`, `:172`), `d` reduced mod λ (`:187`) | rejection-sampled uniform `[1, λ)` (`:193-198`), redrawn on a zero half | **yes** (java `0.56.0`) |
| web-admin `web/packages/admin/src/split-math.ts` (`splitWithDRi`, browser dealer, SPEC §14.15) | λ (`lambdaOf`, `:8`), `d` reduced mod λ | refuses `d_ri` outside `[1, λ)` (`:23`) | **yes** (web-admin `0.27.0`) |
| cli `cli/cmd/realm-id/signing_keys.go:315-365` (`dealKey` → `dealFrom` → `splitWithDRI`) | λ (`lambdaOf`, `:345`), `d` reduced mod λ (`:354`) | `1 + rand.Int(λ−1)` = `[1, λ)` (`:330`), redrawn on a zero `d_partner` | **yes** (2026-11-02). The CLI **keeps its own dealer** (console-tier client, owner 2026-11-02; this reverses ruling 9's "replaced by the sdk/go dealer"), held to the shared vectors by `cli/cmd/realm-id/dealer_test.go` over a commit-pinned copy of `vectors.json` |

A zero half is reachable only with probability about 2⁻²⁰⁴⁷, and the issuer refuses a zero `d_ri`
anyway, so the remaining ts gap is a conformance fix, not a live fault. (Java's former
non-uniform range, which leaked at most about one bit of `d_ri`'s position, was fixed in java
`0.56.0`.)

**Encodings.** Every integer on the wire and in a share (`n`, `e`, `d_ri`, `d_partner`) is the
unsigned big-endian byte string of MINIMAL length (no leading zero byte; Java strips the sign byte
of `toByteArray`), in base64url WITHOUT padding (RFC 4648 §5). `e = 65537` is `"AQAB"`. As built:
go `bigB64` (`go/rotation.go:201`), ts `wire` (`ts/src/rotation.ts:48`), java `b64`
(`SigningKeysClient.java:207-211`), cli `bigB64`. The issuer tolerates trailing `=`
(`httpapi/signing_split.go` `b64uDecode`); a dealer never writes it. No decimal or hex form exists
anywhere on this path (the vectors file's lowercase hex is a test encoding only).

**The partner half is a `ShareBundle`** (§14.9 values, `go/sharesource.go:47-51`):

```json
{"realm": "<realm id>", "shares": {"<kid>": {"n": "<b64url>", "e": "AQAB", "d_partner": "<b64url>"}}}
```

plus `previous: [{kid, n, e, trust_until}]` (int64 unix seconds) only when a rotation retired a key;
a FIRST split has no `previous`. `realm` is the realm (platform) id that is also the `{realm}` of
the upload path. This is the document every core source reads (env: raw JSON; file without a KEK:
raw JSON, local dev only; file/GSM/Redis with a KEK: inside envelope v1, §14.5). It never carries
`d_ri`. **Equivalence with the CLI is JSON equality, not bytes:** `realm-id signing-keys init
--share-to stdout` prints a result OBJECT `{fingerprint, kid, n_bits, share, written_to}` preceded by
an `::add-mask::` line, and the ShareBundle is its `share` member (`cli/cmd/realm-id/signing_keys.go`
`skInit`, `writeJSON` in `helpers.go`). A reader parses JSON (`parseBundle`, `go/sharesource.go:69`),
so key order and whitespace are not part of the contract.

**Store before upload.** A dealer makes the partner half durable BEFORE it uploads `d_ri` (a crash
must never leave RealmID holding a half whose partner is gone). The SDK writes its store first; the
CLI writes the share target first; the browser dealer makes the owner download and confirm first
(§14.15).

**Upload.** `POST /platforms/{realm}/signing-keys/split`, body `{"kid", "n", "e", "d_ri"}` plus
optional `overlap_d` and `lease_id`. `overlap_d` is a DURATION STRING (`"24h"`, `"7d"`), not a key
value; absent means 24 hours, and the overlap plus all extensions is capped at 7 days (`400
overlap_cap_exceeded`). `lease_id` belongs to a rotation or recovery and is ignored on the first
upload. The FIRST upload (custody `normal`) is made by the realm OWNER as the carried actor, with
MFA step-up at the RealmID BFF (R73); later uploads are no-actor (§14.10). The caller chooses the
kid (`409 split_kid_in_use` if taken). The answer is bare: `{"status": "uploaded", "kid": "<kid>"}`.
Other refusals: `400 bad_request` (a missing field, a field that is not base64url, a bad
`overlap_d`), `403 actor_required` | `owner_required` | `forbidden`, `404 platform_not_found`, `409
split_upload_not_allowed` | `rotation_lease_held`, `501 split_custody_unavailable`. The key signs
nothing until the partner's SDK completes the handshake (§14.6): after the console's upload the
realm sits at `overlap_pending` until the partner's backend starts with the share.

**Testing a dealer (`SPEC14_14_dealer`).** A dealer is random, so no vector pins its output; it is
pinned by four checks, which go, ts, java, the CLI and web-admin all carry:

1. **Vector split.** Given the key of `testdata/split-vectors/vectors.json` (`p`, `q`, `d`) and its
   `d_ri` injected in place of the RNG, the dealer's pure split returns exactly that file's
   `d_partner`. ⚠️ The current key does not tell λ from φ: its `d > d_ri`, so `(d − d_ri) mod φ`
   equals its `d_partner` (checked 2026-10-29). The file therefore needs a `dealer` case whose
   `d_ri > d` (so the subtraction wraps and λ and φ give different answers), added in
   `scripts/gen-split-vectors.py` and regenerated, never hand-edited.
2. **Range, over at least 20 fresh deals.** `1 ≤ d_ri < λ(n)` and `1 ≤ d_partner < λ(n)`, with λ
   computed from the dealt key's own `p`, `q`. A φ dealer puts `d_partner` in `[λ, φ)` with
   probability at least 1/2 per deal (φ/λ = gcd(p−1, q−1) ≥ 2), so 20 deals miss it with
   probability at most 2⁻²⁰.
3. **Round trip.** For `m` = the EMSA-PKCS1-v1_5 encoding of a SHA-256 digest:
   `(m^d_ri mod n) · (m^d_partner mod n) mod n = m^d mod n`, and that `s` satisfies `s^e mod n = m`.
   Equivalently: half-sign with `d_ri`, half-sign with `d_partner`, combine, and the result equals the
   whole-key signature and verifies under `(n, e)`.
4. **Shape.** The ShareBundle has exactly `realm`, `shares` (and `previous` only when non-empty), each
   entry exactly `n`, `e`, `d_partner`, all minimal base64url; no `d_ri` appears in it; the upload
   body carries no `d_partner`.

The vector file is ONE shared file, `sdk/testdata/split-vectors/vectors.json` (generator
`scripts/gen-split-vectors.py`, README beside it). Today it is read by the combiner tests only (go
`go/cosign_test.go`, ts `ts/src/cosign.test.ts`, java `CosignTest.java`); no dealer test reads it
yet. Never copy it under `go/` (the module hash). The ts dealer's split is the unexported
`splitExponent` (`ts/src/rotation.ts:38`), so check 1 for ts needs that function reachable from a
test.

### 14.15 Browser dealer (`@realm-id/web-admin`, owner decision 6, 2026-10-29)

The console moves a realm from a whole key to a split key with no CLI: the BROWSER generates and
splits the key, the owner downloads the partner half as a plain ShareBundle file, and the browser
uploads RealmID's half. RealmID's servers never see `d_partner`. No passphrase and no KEK: the
download is plaintext, and the partner guide (§6.8.6) tells the owner to load it through the env or
secret-store source and delete the file. First split only (custody `normal`); rotation, recovery and
downgrade stay with the server SDKs and the CLI.

**Surface** [names proposed, fixed when web-admin ships]:

```ts
// @realm-id/web-admin (root entry point)
export interface SplitKeyUpload { kid: string; n: string; e: string; d_ri: string }
export interface SplitShareBundle {
  realm: string;
  shares: Record<string, { n: string; e: string; d_partner: string }>;
}
export interface DealtSplitKey {
  kid: string;
  /** The partner half (§14.14 ShareBundle). Plain JSON object; holds d_partner. */
  share: SplitShareBundle;
  /** JSON.stringify(share), the exact bytes to download. */
  shareJson: string;
  /** "realmid-share-<realm>-<kid>.json" */
  filename: string;
  /** RealmID's half, the body for uploadSplitKey. */
  upload: SplitKeyUpload;
}
export function dealSplitKey(opts: {
  realm: string;        // the platform (realm) id: ShareBundle.realm and the upload path
  kid?: string;         // default "split-<yyyymmdd>-<8 hex>" (UTC date + 4 random bytes; two deals in one second never collide)
  crypto?: Crypto;      // default globalThis.crypto; injectable for tests
}): Promise<DealtSplitKey>;
export function isSplitKeygenUnsupported(err: unknown): boolean;

// on the existing admin.signingKeys (SigningKeysClient)
uploadSplitKey(platformId: string, body: SplitKeyUpload & { overlap_d?: string })
  : Promise<{ status: "uploaded"; kid: string }>;
```

**`dealSplitKey`.** `crypto.subtle.generateKey({name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"}, true, ["sign", "verify"])` (the private
key MUST be extractable), then `exportKey("jwk", privateKey)`, whose `n`, `e`, `d`, `p`, `q` are
already minimal base64url. The split is §14.14 exactly, in `BigInt`, with `d_ri` drawn by rejection
sampling over `crypto.getRandomValues`. `n` and `e` are carried over from the JWK unchanged. The
function keeps nothing: no module state, no storage, no logging, and the CryptoKey and the BigInts
of `d`, `p`, `q`, `d_ri` are dropped when it returns. Refusals: an empty `realm` or a kid that is
empty after trimming is `RealmError` `bad_request`; `crypto.subtle` absent, `generateKey` or
`exportKey` rejecting, or a JWK lacking `d`, `p` or `q` is `RealmError` `invalid_config` with
`details.reason: "split_keygen_unsupported"`, which `isSplitKeygenUnsupported` tests (the console
then shows the CLI commands instead). Generation is not retried inside the function.

**`uploadSplitKey`.** One `POST /platforms/{id}/signing-keys/split` through the package transport
(the BFF `/api` passthrough, like `splitStatus`), body exactly as given (`overlap_d` omitted when
absent), answer returned as is. It never retries and never re-deals. MFA step-up is the caller's
`realm.fetch` wrapper's job (the console's `withStepUpRetry`), not this package's. The issuer's
refusals (§14.14 Upload) reach the caller as `RealmError`, the server code in `.code` or, where the
bundled union lacks it, in `.details.server_code` (the package's existing pattern, `errors.ts`).
After any failure the caller keeps the SAME `DealtSplitKey` and uploads it again: a second
`dealSplitKey` would orphan the share the owner already downloaded.

**Package rules (machine-checked).** No `node:` import and no `Buffer` in any non-test file of
`web/packages/admin/src`, and none in its built `dist/` (a test greps both; tests themselves may use
`node:test`, `node:assert`, `node:fs`). The dealer must NOT import `@realm-id/sdk/split` (server-only,
`node:crypto`), must NOT reuse ts `ShareEntry` (its `toJSON` drops `d_partner` by design,
`ts/src/share-source.ts:38`, so a download built with it would carry no partner half), and must NOT
reuse ts `bigToBytes` (`Buffer`). The pure split lives in its own module with an injectable RNG and
is not re-exported from the entry point, so the §14.14 checks can drive it. Check 3 additionally
verifies the combined signature with `crypto.subtle.verify("RSASSA-PKCS1-v1_5", …)` under the dealt
public key.

## 15. Device login (RFC 8628) — handler set, poll client, browser calls, hook, component (ADDED 2026-11-03, NOT BUILT, UNRELEASED)

**Contract:** issuer ADR-122 and swagger `0.66.0` (`/auth/device-authorizations`, `/inspect`, `/approve`,
`/deny`, and grant `urn:ietf:params:oauth:grant-type:device_code` on `/auth/token` and
`/auth/token/partial`). Rulings: `DECISIONS.md` "2026-11-02 — Device login lives in the issuer once"
and its amendments. Where this section and ADR-122 disagree, ADR-122 wins and this section is fixed.
**Version targets** (no tag, no publish in this work): go `0.73.0`, `@realm-id/web` `0.13.0`,
`@realm-id/web-react` `0.6.0`; every other web package takes a PATCH bump that widens its peer range to
`^0.13.0` (a core minor breaks an unwidened peer with npm `ERESOLVE`; `web/packages/react/package.json:37`
ends at `^0.12.0` today [V]). ts `@realm-id/sdk` and java get ONLY the §3.1 codes (Q8).

**Topology (owner, 2026-11-02).** The device talks only to the partner's BFF, the browser talks only to the
partner's BFF, and the BFF talks only to the issuer. Nothing in this section calls `api.realmid.dev` from a
partner, and no device or browser reaches the issuer directly.

**What is NOT changed (§1.0 of the plan, owner 2026-11-02).** The service-account OTP login,
`OTP.Issue` (`go/otp.go:87`) with `delivery_mode: view_bff` plus `Auth.ServiceAccountOTPLogin`
(`go/auth.go:1001`), keeps its signatures and behaviour and is NOT deprecated. Device login is an
additional method.

### 15.1 `realmid.DeviceHandlers(client, opts)` (Go only, Q8; N3)

```go
func DeviceHandlers(client *Realm, opts DeviceOptions) (*DeviceHandlerSet, error)

type DeviceHandlerSet struct {
    Start, Token                     http.Handler // device-facing (RFC 8628)
    Inspect, Approve, Deny, SignOut  http.Handler // browser-facing (BFF-SPEC § Device approval)
}
// Mount registers all six on mux at DefaultDevicePaths under prefix. A partner that wants its own paths
// mounts the six fields itself (the stable-types ask, 2026-11-02).
func (s *DeviceHandlerSet) Mount(mux *http.ServeMux, prefix string)
```

The constructor returns an error (never a half-built set) when `VerificationURI` is empty, `CanApprove`
is nil, or `ApproveStepUp` is an invalid `MFARule` (`ValidateMFARules`, `go/middleware_mfa_rules.go:115`).
Rationale: a set built without its gate would approve for everyone; the same "refuse to boot" reason as
`MiddlewareE` (`go/middleware.go:382`).

**Default paths** (`DefaultDevicePaths`): `/device/start`, `/device/token` (device-facing);
`/device/inspect`, `/device/approve`, `/device/deny`, `/device/signout` (browser-facing). Six routes: the
sixth, `signout`, is DQ1 option A (owner, 2026-11-02).

**Mounting.** The four browser-facing handlers MUST sit behind the partner's `Realm.Middleware` (or
`MiddlewareE`): they read the approver from `ClaimsFrom(r.Context())` (`go/middleware.go:248`) and answer
`401 unauthorized` when it is absent. The two device-facing handlers MUST NOT: a device has no session, so
the partner lists them in `MiddlewareOptions.ExemptPaths`. Every issuer call carries the platform token as
the bearer (ADR-121 D1). The browser-facing ones also carry the approver's access token as `X-User-Token`
(the actor, ADR-121 D2), taken from the inbound bearer the middleware verified [I: W4 confirms the
middleware's bearer source, `go/middleware.go:446`].

### 15.2 Stable named types (all exported, JSON tags as on the wire)

Device-facing (RFC 8628 wire, form-encoded request, JSON response):
- `DeviceStartRequest{ClientID, DeviceName, SubjectHint string}` — form fields `client_id`, `device_name`,
  `subject_hint` (the last two are RFC 8628 extension parameters, both optional).
- `DeviceStartResponse{DeviceCode, UserCode, VerificationURI, VerificationURIComplete string; ExpiresIn,
  Interval int}` — RFC 8628 § 3.2. `user_code` is shown `XXXX-XXXX`; `verification_uri_complete` is
  `VerificationURI?code=<user_code>` unless `opts.OmitVerificationURIComplete`.
- `DeviceTokenRequest{GrantType, DeviceCode, ClientID string}` — RFC 8628 § 3.4.
- `DeviceTokenError{Error, ErrorDescription string}` — RFC 6749 § 5.2 body; HTTP 400 for the four RFC codes.
- `DeviceTokens` — what the issuer minted, passed to `OnIssued` (§15.3): `SubjectType` (`user`|`service`),
  `DeviceAuthorizationID`, and EITHER `Bot *MintResult` plus `ServiceAccountID` (bot case) OR
  `Self *DeviceLoginResult` (self case: the issuer's `DeviceLoginResponse`: refresh token, user, tenants,
  optional `TenantID`, `SessionID`; NO access token, R44).

Browser-facing (canonical BFF-SPEC JSON, camelCase):
- `DeviceCodeRequest{UserCode string}` (inspect, deny, signout).
- `DeviceApproveRequest{UserCode string; TenantID string; RevokeExistingSessions *bool}`.
- `DeviceRequestView` — inspect answer: `id, status, clientId, deviceName, deviceNameSource
  ("client_declared"), reportedIp, reportedIpSource ("partner"), createdAt, expiresAt, subjectType,
  subjectLabel, collectedSessionId, failureReason, replaceExistingSessions (bool), stepUp (bool)`.
  `subjectHint` and `observedIp` are deliberately NOT relayed to the browser (the hint is untrusted, the
  observed IP is the partner's own server). `subjectLabel` comes from `ResolveSubject` (§15.3).
- `DeviceApproveResponse{ID, Status, SubjectType string; ExpiresAt string}`; `DeviceDenyResponse{ID, Status}`;
  `DeviceSignOutResponse{SubjectType string; Scope string}` (`"account"` bot, `"session"` self).

### 15.3 The hooks (all run on the BFF; T1: the account is named at APPROVE)

```go
type DeviceApprover struct {
    UserID, TenantID, SessionID string // from the verified access token (sub, tenant_id, sid)
    Claims *Claims
}
type DeviceRequest struct { // the issuer's inspect answer, as the hooks see it
    ID, Status, ClientID, DeviceName, SubjectHint, ReportedIP, ObservedIP string
    CreatedAt, ExpiresAt time.Time
}
type DeviceSubject struct {
    Ref      string // "self" or "user:<service account id>"; may be "" in preview (below)
    Kind     string // "self" | "service"
    TenantID string // self case only: the workspace pin (R41); "" = issuer default
    Label    string // what the page shows, e.g. "sync-bot in Acme" or "you"
}

type DeviceOptions struct {
    VerificationURI string // REQUIRED: the partner's approval page (absolute URL)
    OmitVerificationURIComplete bool

    // CanApprove (REQUIRED, Q2) is called TWICE per browser route. First with req == nil, before any
    // issuer call: false -> 403 device_approval_not_allowed, no code read. Then, on inspect, approve
    // and signout, with the looked-up request (client_id reaches it here, N5): false -> the issuer's
    // own 403 forbidden body, byte for byte, so a refusal after the lookup is no oracle.
    CanApprove func(r *http.Request, approver DeviceApprover, req *DeviceRequest) bool
    // OnBeforeApprove (optional) runs after step-up and before ResolveSubject + the issuer approve.
    // A non-nil error aborts: nothing is sent to the issuer, the browser gets the error (a *RealmError
    // is relayed as is; any other error is 500 server_error). A partner provisions its sync SA here.
    OnBeforeApprove func(r *http.Request, approver DeviceApprover, req DeviceRequest) error
    // ResolveSubject (optional; nil = self case) names the account. It MUST be side-effect free: it is
    // called at INSPECT in preview (to fill subjectType/subjectLabel; Ref may be "" when the account
    // does not exist yet) and at APPROVE to bind (after OnBeforeApprove). client_id is req.ClientID (N5).
    ResolveSubject func(r *http.Request, approver DeviceApprover, req DeviceRequest, preview bool) (DeviceSubject, error)
    // OnIssued (optional) shapes what the DEVICE receives at collection. nil: bot case -> RFC 6749
    // token response {access_token, token_type:"Bearer", expires_in, refresh_token?}; self case -> the
    // issuer's DeviceLoginResponse JSON as is (NOT an RFC 6749 response: a partner serving a people CLI
    // supplies OnIssued, as RealmID's BFF does to make its own BFF session).
    OnIssued func(r *http.Request, tokens DeviceTokens) (status int, body any, err error)

    // ReplaceExistingSessions (Q3): true -> every approve sends revoke_existing_sessions: true and the
    // browser's choice is ignored (and hidden: DeviceRequestView.replaceExistingSessions). false -> the
    // browser MUST state it; absent -> 400 revoke_existing_sessions_required, relayed.
    ReplaceExistingSessions bool
    // Approve step-up (Q5): ON by default. DisableApproveStepUp turns it off. ApproveStepUp overrides the
    // rule; nil = MFARule{RequireFresh: true} ("a fresh MFA code to approve", plan § 1.3).
    DisableApproveStepUp bool
    ApproveStepUp        *MFARule
    // DeviceIP returns the device's IP for X-On-Behalf-Of-IP on start and token (Q6). nil = host part
    // of r.RemoteAddr. A partner behind a proxy supplies it (the SDK never trusts X-Forwarded-For itself).
    DeviceIP func(r *http.Request) string
}
```

Why twice: Q2 wants an early refusal the partner can show as "you cannot approve devices here", and N5
wants `client_id` to reach the gate. Only the first call may answer with its own code, because it runs
before the code is read; the second answers exactly what an unknown code would get. Its typical body is "is this person allowed to use the device page at all"
(partner: owner of the current tenant; RealmID: any signed-in console user).

### 15.4 Route behaviour

| route | handler does, in order | issuer call |
|---|---|---|
| `start` | parse RFC form; `client_id` over 64 chars -> `400 invalid_client_id` locally (N5, saves a round trip); forward with `X-On-Behalf-Of-IP = DeviceIP(r)`; add `verification_uri[_complete]` | `POST /auth/device-authorizations` |
| `token` | require `grant_type` = the device-code URN (else RFC `unsupported_grant_type`); forward `device_code` with `X-On-Behalf-Of-IP`; split realm -> `/auth/token/partial` and co-sign (§15.6); map the four RFC codes to `DeviceTokenError` 400; any other issuer code (R-CLI2: e.g. `user_suspended`, `tenant_disabled`) -> `DeviceTokenError{error: <code>}` with the issuer's status; success -> `OnIssued` (`subject_type` is strict: `user` = self, `service` = bot, anything else or missing = `server_error` 500, no token) | `POST /auth/token` (`/partial`) |
| `inspect` | approver required; `CanApprove(r, a, nil)`; forward with actor; `CanApprove(r, a, &req)`; then `ResolveSubject(preview=true)` for an UNBOUND (`pending`) request; build `DeviceRequestView` | `POST /auth/device-authorizations/inspect` |
| `approve` | approver required; `CanApprove(r, a, nil)`; step-up gate (§15.5); inspect (actor) -> `CanApprove(r, a, &req)`; `OnBeforeApprove`; `ResolveSubject(preview=false)`; `revoke_existing_sessions` per `ReplaceExistingSessions`; forward | `.../approve` |
| `deny` | approver required; `CanApprove(r, a, nil)`; forward | `.../deny` |
| `signout` | approver required; `CanApprove(r, a, nil)`; inspect (actor; the issuer's eligibility rule = "gated like deny", DQ1); `CanApprove(r, a, &req)`; status must be `collected` else `409 device_authorization_not_pending`; bot case -> service-account revoke; self case -> session delete with `collectedSessionId` | see §15.5 |

Every issuer error is relayed with its status and BOTH envelope levels (BFF-SPEC § Relaying an upstream
error). The issuer's `403 forbidden` (unknown code OR not eligible, byte-identical, Q2) and
`429 device_code_attempts_exceeded` (with `Retry-After`, relayed) are never rewritten.

### 15.5 Step-up on approve, and sign-out

**Step-up (Q5, ADR-096).** The handler set evaluates freshness ITSELF on the approve route, with the same
evaluator and the same `412` envelope `Realm.Middleware` writes for an `MFAProtectedPaths` hit
(`go/middleware.go:483-500`: `{error:{code:"mfa_required"}, mfa_challenge_token, methods,
max_age_seconds, reason}`), so the browser's existing step-up client (`web/packages/core/src/stepup.ts`)
handles it unchanged. It does not rely on the partner listing the path in `MFAProtectedPaths`, because
"ON by default" must hold for a partner who configures nothing. **Gap carried to W4 [V]:** today's
middleware mints a VERIFY challenge even for an approver with no confirmed factor (`mintMFAChallenge`,
`go/middleware.go:334-344`, falls back to `methods: ["totp"]` with an empty token), while ADR-096 D4 and
`stepup.ts` expect `412 mfa_registration_required` (an ENROLL challenge) for that person. The device
approve gate answers `mfa_registration_required` when the challenge mint reports no enrolled factor; the
component renders the enroll screen for it (and, defensively, for an `mfa_required` with an empty
challenge token).

**Sign-out (Q7, DQ1 option A, owner 2026-11-02).** Bot case: `POST /tenants/{id}/service-accounts/{said}/revoke`
with the actor, which ends ALL the bot's sessions (issuer `internal/httpapi/service_accounts.go:573-596`,
gate `requireServiceAccountManage`); `{id}` is the approver's pinned tenant (`DeviceApprover.TenantID`;
the bot lives in the approver's pinned tenant, ADR-122 D1.2) [I: ADR-122's inspect answer carries no
`tenant_id`, so an approver who switched workspace after approving gets the issuer's refusal; flagged to
W3]. Self case: `DELETE /auth/sessions/{collected_session_id}` with the actor (issuer
`internal/httpapi/sessions.go:276-286`). No new issuer route.

### 15.6 Split-signing realm at the poll

When the client is split (`client.split != nil`, the same switch `ServiceAccountOTPLogin` uses,
`go/auth.go:1023-1025`), `token` posts to `/auth/token/partial` and, for the bot case, finishes the
signature with the existing co-sign path (`splitToken` / `finishPartial`, `go/split_token.go:29-40`;
`CoSign`, `go/cosign.go:136`). The self case's `DeviceLoginResponse` carries no `signing` block (it mints
no access token, ADR-122 D6) and is passed through without co-signing. A partial that fails to co-sign
answers the device `500 server_error` and NO token, as `splitToken` does today.

### 15.7 `sdk/go/deviceclient` — the device side

A standalone RFC 8628 client in package `github.com/Realm-ID/sdk/go/deviceclient`. **Standard library
only**: it adds no `require` to `go/go.mod` and does not import the root `realmid` package (it talks to
the partner's BFF, not the issuer, so it needs nothing from it).

```go
type Config struct {
    StartURL, TokenURL string       // the partner BFF's /device/start and /device/token
    ClientID, DeviceName, SubjectHint string
    HTTPClient *http.Client         // nil = http.DefaultClient
}
type Authorization struct { DeviceCode, UserCode, VerificationURI, VerificationURIComplete string; ExpiresIn, Interval int }
func Start(ctx context.Context, cfg Config) (*Authorization, error)
// Poll waits Interval between polls, adds 5 s on slow_down (and keeps the larger interval), keeps going
// on authorization_pending, returns ErrAccessDenied / ErrExpiredToken (terminal), returns ctx.Err() on
// cancel, and returns *Error{Code, Description, Status} for any other code (R-CLI2: the real reason).
// On success it returns the raw JSON body: its shape is the partner's OnIssued choice.
func Poll(ctx context.Context, cfg Config, a *Authorization) (json.RawMessage, error)
var ErrAccessDenied, ErrExpiredToken error
```

The deadline is `ExpiresIn` from Start; past it `Poll` returns `ErrExpiredToken` without another request.
RealmID's CLI keeps its own loop (`cli/cmd/realm-id/main.go:425-470`; N2, the CLI does not change).

### 15.8 `@realm-id/web`: `realm.device.*` (0.13.0)

```ts
realm.device.inspect(userCode: string): Promise<DeviceRequestView>
realm.device.approve(req: { userCode: string; tenantId?: string; revokeExistingSessions?: boolean }): Promise<DeviceApproveResult>
realm.device.completeStepUp(challenge: StepUpChallenge, code: string): Promise<void> // verify + adopt; caller retries approve once
realm.device.deny(userCode: string): Promise<{ id: string; status: "denied" }>
realm.device.signOut(userCode: string): Promise<{ subjectType: "user" | "service"; scope: "account" | "session" }>
```

Paths come from `Endpoints` (`web/packages/core/src/types.ts:327`), four new keys with these defaults:
`deviceInspect: "/device/inspect"`, `deviceApprove: "/device/approve"`, `deviceDeny: "/device/deny"`,
`deviceSignOut: "/device/signout"`; a partner renames them with the existing `endpoints` setting
(BFF-SPEC). Errors are the usual `RealmError` with the §3.1 code. **Step-up is handled IN THE CARD, never
by a host-wide prompt** (R41, umbrella `DECISIONS.md` 2026-10-30; ui's 2026-10-30 rule that a route
handling its own `412` skips the global wrapper; coordinator constraint for W1b, 2026-11-03). Mechanism
(chosen: the device calls OPT OUT of the core retry): every `realm.device.*` request carries the
RequestInit marker `realmidStepUp: "caller"`, and `withStepUpRetry` (`stepup.ts:166`) returns the response
of a marked request untouched, so a partner's global step-up modal never fires for a device call. The
`412` then reaches `approve`, which throws a `RealmError` (`mfa_required` or `mfa_registration_required`)
whose `details.stepUp` is the `StepUpChallenge` classified exactly as `stepup.ts` classifies it. The hook
turns that into `needs_mfa`; the card collects the code and calls `completeStepUp`, which runs the
verify -> adopt half of the same sequence (W3 factors it out of `withStepUpRetry` rather than copying it),
and the hook retries approve ONCE. An enroll challenge is never answered with a code: the card shows the
host's enrol link (`<DeviceApproval enrollHref>`). A
`412 session_limit_reached` is never treated as step-up; it is thrown with `revocation_token` and the
session list for `createRevocationSessions` (`revocation-sessions.ts:49`). User codes are sent as typed;
the issuer ignores case and the dash.

### 15.9 `@realm-id/web-react`: `useDeviceApproval(userCode)` (0.6.0)

```ts
const { state, request, approve, deny, signOut, mfa, sessionLimit, error } = useDeviceApproval(userCode);
// state: "loading" | "ready" | "needs_mfa" | "approved" | "denied" | "expired" | "not_owner" | "not_found"
```

| state | entered when |
|---|---|
| `loading` | an inspect (or approve/deny) call is in flight, or `userCode` changed |
| `ready` | inspect answered `pending`. Recoverable errors stay here with `error` set: `subject_suspended` (DQ2), `device_code_attempts_exceeded` (`error.retryAfter` seconds), `tenant_not_member`, `session_limit_reached` (then `sessionLimit` is set) |
| `needs_mfa` | approve hit the step-up `412`; `mfa = {kind: "verify" \| "enroll", methods, submit(code), cancel()}`; `submit` calls `realm.device.completeStepUp` then retries approve once; `cancel` returns to `ready`. `kind: "enroll"` (ADR-096 D4 `mfa_registration_required`, also used for a verify challenge with an empty token) has no `submit` |
| `approved` | approve succeeded, or inspect answered `approved` or `collected`. The hook re-inspects every 5 s until `collected`, `denied`, `failed` or expiry, so `request.status === "collected"` drives the Q7 line |
| `denied` | deny succeeded, inspect answered `denied`, or `failed` (then `request.failureReason` is set) |
| `expired` | inspect answered `expired`, approve answered `device_authorization_not_pending` for an expired request, or the local countdown to `request.expiresAt` reached zero |
| `not_owner` | the BFF answered `403 device_approval_not_allowed` (the partner's `CanApprove`) |
| `not_found` | the issuer's `403 forbidden` (an unknown code, or a request this person cannot act on; Q2 makes them one answer, so the hook cannot and does not tell them apart) |

`not_owner` and `not_found` MUST render the same copy (Q2). `sessionLimit` = `{sessions, revokeAndRetry(ids)}`
built on `createRevocationSessions`; after the revoke it retries the same approve once. A `userCode` that is
empty or malformed (not 8 characters of the alphabet after removing the dash) never calls the BFF; the hook
stays `ready` with `request` null and `error.code = "bad_request"`, so the code-entry screen can show
"Check the code". Approve stays possible only in `ready`; deny in `ready` and `approved`-not-collected
(Q7); `signOut` only when `request.status === "collected"`.

### 15.10 `@realm-id/web-react`: `<DeviceApproval/>` (0.6.0; N1, styling ruling 2026-11-02)

A rendered component built ONLY on `useDeviceApproval`, so RealmID's ui and every partner's page share it.
Its parts, stable class names, `className` props, optional stylesheet, every UX state and its copy are
specified in `docs/device-approval-component.md`; that file is part of this contract. No Tailwind (or any
CSS framework) in `web/packages/react/package.json`; the default stylesheet is a separate import and reads
only CSS custom properties.

## 16. Passkeys (WebAuthn) — client calls, middleware routes, `PasskeyHandlers`, browser ceremony, step-up, admin settings (ADDED 2026-11-28, NOT BUILT, UNRELEASED)

**Contract:** issuer ADR-126 (`issuer/docs/adr/126-passkeys.md`, as of its 2026-11-28 fix pass) and issuer
swagger `0.71.0`, both unreleased. **The swagger is authoritative for every path, field, status and code
below.** This block was **reconciled against both on 2026-11-28** (and again after each doc review the same
day): every wire claim that was once unconfirmed is now confirmed or corrected. Where ADR-126 and the
swagger disagree with each other, this block follows the ADR's decision and names the swagger line as an
open issuer item (§16.16; none is open today). Rulings: root `plans/2026-11-28-passkeys.md` (owner rulings R1-R7, Q1-Q5, F1-F4; planning
decisions 1-10) and ADR-126's PROVISIONAL narrowings (N-F3, N-R7, N-MFA, N-REC; owner away, open as ADR O-4
to O-7) plus O-8 (recovery-code redeem deletes passkeys, §16.1).

**Markers, the same meaning here and in `ui/docs/passkeys-screens.md`:** `[V]` = read in source (SDK source
here) on 2026-11-28; `[W]` = checked against the issuer wire (swagger `0.71.0` / ADR-126 as of its
2026-11-28 fix pass) on 2026-11-28; unmarked wire claims in §16.2 and §16.10 are `[W]`; `[P]` = an issuer
change ruled but not yet in ADR-126 / the swagger (none remains in this block today);
`[B]` = a BFF route or shape, which the issuer swagger does not describe; `[I]` = inferred, not checked.
"(dispatcher-attributed amendment, date; implemented in sdk `<commit>`)" marks text written after the fact
to match what the code at that commit does, without a separate owner ruling; "(owner ruling, date)"
marks a decision the owner made.

**Version targets** (no tag, no publish in this work; tags only after the issuer swagger is frozen): go
`0.80.0` (`const Version` in `go/realmid.go` already reads `0.80.0` [V]), ts `0.67.0`, java `0.64.0`,
`@realm-id/web` `0.15.0`, `@realm-id/web-react` `0.7.0`, `@realm-id/web-bff-realmid` `0.10.0`,
`@realm-id/web-admin` `0.31.0`, and a PATCH bump to `0.6.5` for `@realm-id/web-firebase` and
`@realm-id/web-google` (they are `0.6.4` today [V]). Every sibling package's peer range on `@realm-id/web`
ends at `^0.14.0` today [V], which does not match `0.15.0` in 0.x, so all five widen it to add
`^0.15.0` (the §15 rule: a core minor breaks an unwidened peer with npm `ERESOLVE`).

**`sdk/go` stays ZERO-DEPENDENCY.** No `require` is added to `go/go.mod`. The SDK never parses, builds or
verifies a WebAuthn structure: the creation/request options and the browser's credential travel through
every server SDK as OPAQUE JSON (Go `json.RawMessage`, ts `unknown`, java `JsonNode`, the type java
already uses [V]). The issuer is the only verifier (Q4: `go-webauthn/webauthn`, wrapped in the issuer's
`internal/passkey`). `@realm-id/web` keeps its zero-runtime-dependency policy too: `webauthn.ts` uses the
browser's own `navigator.credentials` and `PublicKeyCredential`, nothing else.

### 16.1 The model, as a client sees it

- **One method name, `passkey`, for sign-in AND for MFA** (decision 2). `webauthn` is not a synonym: the
  issuer answers it `400 unknown_mfa_method`, as today.
- **A passkey is a first factor and a second factor** (R1), with one exception per org (R7, §16.12).
- **A passkey is never the first credential** (Q1). A person signs in another way first, then registers a
  passkey. A client never offers "create an account with a passkey".
- **A passkey MAY become a person's only way in** (ADR-126 O-10, owner 2026-11-29, second round; replaces
  Q2's "never the only one"). It is treated like a password: where it may sign in on its own, a member
  whose other methods were switched off keeps signing in with it, and the issuer adds no refusal or count
  for this case. If that person later loses the passkey, an admin sets them a password (ADR-104 admin
  set). Client copy must not say "a passkey can't be your only way in".
- **A passkey sign-in where the authenticator verified the user counts as MFA** (F1): the login answer
  carries no `mfa_required` gate for it. The window is the realm's `mfa_session_ttl_seconds` when it is
  in `[60, 86400]` and 900 s when it is unset or `≤ 0`, never "the whole session" (ADR-126 D4). No other
  value can be stored: the config PATCH refuses values outside 60..86400 (`400 invalid_config_value`,
  `issuer/internal/httpapi/tenants.go:891-893` [W]). The SDK computes no window and needs none, because
  the issuer decides. The SDK still runs the
  ordinary login tail, so an `mfa_required` that does arrive (a later mint after the window) is handled
  as for any other grant.
- **A passkey never turns MFA on** (ADR-126 O-6, ruled 2026-11-29). Adding one changes no membership's
  `mfa_required`, and the membership `mfa_methods` enum stays `[totp, otp]`. `passkey` appears in a
  challenge's `methods` only when a challenge was raised for ANOTHER reason (realm floor, org policy, role
  requirement, a confirmed TOTP, an ADR-096 step-up) and the person holds a passkey usable there. Client
  copy must never promise "your passkey now protects every sign-in": in an org without MFA, a Google
  sign-in still has no second step.
- **Whether a person "has" a passkey is derived live by the issuer, never stored in `mfa_methods`**
  (decision 4). A client learns it only from the issuer's answers: the `methods` list of a 412 or an
  `MFAChallengeResponse`, the authenticator list (§16.11), and discovery.
- **Discovery** (ADR-126 D8, 2026-11-29). A `passkey: { rp_id, sign_in }` object (ts `@realm-id/sdk` keeps the
  wire's snake_case, `passkey?: { rp_id, sign_in }`, as its discovery type does for `credential_methods`
  (§4.1.4 table above; `sdk/ts/src/identity-providers.ts:41`); `@realm-id/web` camelCases it, `passkey?:
  { rpId, signIn }`, as it does `credentialMethods` (`sdk/web/packages/core/src/phone-login.ts:13`)) is present exactly when passkeys are switched on AND an RP ID is set (Q3); absent
  means "the server did not say", never "off". `sign_in` follows the realm's `password_login_enabled`: a
  passkey signs a person in ON ITS OWN only while password sign-in is on (ADR-126 D1.6). `credentialMethods`
  (§4.1.4) contains `"passkey"` exactly when the object is present AND `sign_in` is true. A login screen
  shows the passkey sign-in button and autofill only when the list contains it AND the browser supports
  WebAuthn (§16.14); the Account & security card and the MFA prompt need only the object. With
  `sign_in: false` the issuer answers a passkey login `403 passkey_sign_in_disabled`.
- **What one passkey opens: the ONE membership it was registered from** (ADR-126 O-4, ruled
  2026-11-29). A passkey never signs anyone into another org. A person in several orgs registers one
  passkey in each (one authenticator holds them side by side; each has its own user handle). It keeps
  working when the sign-in method it was registered from is switched off; it stops when that membership
  is suspended or deleted, and it is DELETED by a delink, a drift hard reject or a "not this person"
  address edit (the table below; ADR-126 D10, O-9 ruled 2026-11-29, refined by round 3, ruled
  2026-11-30). A passkey session is confined to its
  org: any other org answers `403 login_confined_to_tenant`. On a sign-in page pinned to an org
  (`tenantId` sent), a passkey from a different org is refused `403 passkey_wrong_org`, and the answer
  does not say which org the passkey belongs to (ADR-126 D1.7, round 2); with no `tenantId` the passkey
  decides the org. The SDK never computes reach.
- **The browser's account label is "identifier · Org"** (ADR-126 D3, round 2). The issuer sets the
  creation options' `user.name` and `user.displayName` to `<identifier> · <org name>`, for example
  `sam@x.com · Acme` (a space, U+00B7 MIDDLE DOT, a space), so a person in several orgs can tell their
  passkeys apart in the browser's list. The SDK passes the options through untouched and never rewrites
  the label. The label is fixed at registration: renaming the org later does not change it. Client copy must never say "your passkey works in every organization you belong
  to"; say "this passkey signs you in to <org>".
- **What deletes a passkey besides its owner's `DELETE`** (ADR-126 D10 and D4; each audited
  `passkey.admin_revoke` with a `reason` and noticed `passkey_removed`). These change the behaviour of
  EXISTING SDK calls once a realm has passkeys, so partner copy beside them must say so:

  | Path (SDK call) | Which passkeys | Sessions |
  |---|---|---|
  | admin MFA reset, `DELETE /tenants/{tid}/users/{uid}/mfa` (`tenants.users.resetMfa`, §6.3) | the passkeys registered from that row (this org only, O-7), `reason=mfa_reset` | none revoked; a deleted passkey's sessions stop at their next mint |
  | admin member removal, `POST /tenants/{tid}/users/{uid}/passkeys/revoke` (`tenants.users.revokePasskeys`, §16.3) | the passkeys registered from that row (this org only, O-7) | the sessions signed in with them |
  | password reset link redeemed, `POST /auth/password/reset` (ADR-111; `tenants.users.sendPasswordReset` only SENDS the link and deletes nothing) | the password-seeded ones, `reason=password_reset` | the existing reset rule |
  | password CHANGE, `PUT /me/password` (a first set deletes nothing) | the password-seeded ones, `reason=password_change` | the existing rule (other sessions) |
  | change at sign-in, `POST /auth/login` with `new_password` (§4.1.8) | the password-seeded ones, `reason=password_change` | the existing rule |
  | admin password set, `PUT /tenants/{tid}/users/{uid}/credentials` with a `password` (`tenants.users.setCredentials`, §6.3) | the password-seeded ones, `reason=password_set_by_admin` | the existing rule |
  | recovery-code redeem, `POST /auth/mfa/recovery` | the passkeys registered from that row, orphans included, none in another org, `reason=recovery_redeem` (ruled O-8) [W] | the redeem itself succeeds and its session stays satisfied (the deletion runs after the redeem's own mint); a deleted passkey's sessions, the redeeming one included if it is a passkey session, stop at their next mint |

  | delink, `POST /tenants/{id}/users/{uid}/contacts/{contactId}/delink` (Go `Tenants.Users.DelinkContact`, ts `tenants.users.delinkContact`, java `tenants().users().delinkContact`, web-admin `tenants.users.delinkContact`) — needs `users:manage` in `{id}` (any caller holding it, a service key included; ADR-126 P4), a REQUIRED `reason` and, with `not_this_person`, a REQUIRED `method` naming the disowned login (below) | the passkeys on that row created at or after the NAMED binding's `approved_at` (approved bindings only; older ones stay), `reason=identity_delinked`; the row's password too when it was set at or after that moment (P3). Example: Victor's Google login linked 1 January, passkey 10 January; Mallory's Microsoft login auto-linked 3 March, passkey 5 March; `method: "microsoft"` deletes the 5 March passkey and keeps January's. The disowned `(method, provider_uid)` is recorded so a trusted IdP cannot re-link that exact account to the address (P13). A `method` matching NO binding (approved or pending; a REJECTED row is never a binding, so a method whose only row is rejected is this no-op, OQ-k ruled A): a true no-op, `200`, `revoked_bindings: 0`, nothing revoked (the other bindings stay live), deleted or recorded, `disowned: null` (P1c, R3-Q3, RQ-B, OQ-b ruled B). A PENDING binding on the named method counts: it is disowned and recorded and `disowned` is filled, with no cut (OQ-a ruled A) | EVERY session anchored at that row (P11): the person's realm session anchored there ends too, so they are signed out of their other orgs in the realm; an intruder session anchored at another row keeps its access token until expiry |
  | drift hard reject, `POST /tenants/{id}/contact-drift-reviews/{reviewId}/reject` with `{"hard": true}` (Go `DriftReviews.RejectHard`, ts `driftReviews.rejectHard`, web-admin `rejectHard`) — `users:manage` alone, as today (ADR-126 P4) | EVERY passkey on that row, `reason=drift_hard_reject` (no safe cut-off exists: the member's own provider account was taken over at an unknown time); no password residual, the reject releases every contact on the row | every session anchored at that row (P11, as the delink). A SOFT reject changes nothing |
  | admin address edit, `PATCH /tenants/{id}/users/{uid}` sent WITH `reason: "not_this_person"` (for example, an invitation went to the wrong person and a stranger accepted) — `users:manage`, HUMAN CALLERS ONLY: a key session, a `users:manage` service key included, is refused `403 not_available_to_api_keys` on every PATCH, reason or not (ADR-126 RQ-A, ruled 2026-11-30); the direct-parent break-glass caller may NOT send the reason, `403 forbidden` (P6) | EVERY passkey on that row and ALWAYS the row's password (P2 (C), P3), whatever contact path the edit takes; no `method`. It ALSO revokes every live PROVIDER binding (approved or pending; never `password`/`otp`; never a rejected row, OQ-k) on the contacts it replaces and records each as disowned (P13), on the supersede path too (ADR-126 OQ-i, ruled 2026-11-30): a stranger who accepted with Google cannot sign straight back in with Google | every session anchored at that row (P11). With NO `reason` (the default, most edits are typos) passkeys, sessions and provider bindings are KEPT (the supersede rule is unchanged) |

  "Password-seeded" = registered from a password sign-in of that row (ADR-126 D1.5). Every path acts on
  the row's own org only; the same person's passkeys in other orgs are untouched (ADR-126 O-7).
  **Deactivating a member deletes nothing**: the passkeys stop working while the row is deactivated and
  work again when it is reactivated (owner, 2026-11-29). Delink and hard reject answer with two extra
  counts, `passkeysRevoked` and `sessionsRevoked` (wire `passkeys_revoked`, `sessions_revoked`; the delink
  also echoes `reason`), which every SDK decodes. **`delinkContact` decodes `reason` from the issuer's
  answer only; the SDK never copies the request's `reason` into the result** (`web/packages/admin/src/user-binding.ts`) (dispatcher-attributed amendment, 2026-12-02; implemented in
  sdk `3fe0142`, web-admin). **The delink also answers `disowned` (ADR-126 RQ-B,
  ruled 2026-11-30):** the login it disowned and recorded (P13) as `{method, provider_uid}`, or `null`
  when the named `method` matched no binding, approved or pending (the R3-Q3 no-op, OQ-b ruled B:
  `revoked_bindings` is `0`, nothing revoked, deleted or recorded; a pending-only method is disowned,
  OQ-a ruled A). Result shapes, on the EXISTING result type `DelinkContactResult` in every SDK (Go
  `sdk/go/user_binding.go:33`, ts `sdk/ts/src/tenants.ts:475`, java `UsersClient.java:215`, web-admin
  `sdk/web/packages/admin/src/user-binding.ts:53`), which gains one field and is NOT renamed: Go
  `DelinkContactResult.Disowned *DisownedLogin` with `type DisownedLogin struct
  { Method string \`json:"method"\`; ProviderUID string \`json:"provider_uid"\` }` (`nil` on the no-op;
  `ProviderUID` as `sdk/go/contact_verifications.go:19`); ts and web-admin `disowned: { method: string;
  providerUid: string } | null`; java `DelinkContactResult.disowned()` returning a `DisownedLogin(String method,
  String providerUid)` record, `null` on the no-op (`providerUid` as
  `sdk/java/src/main/java/dev/realmid/sdk/tenants/ImportUserRow.java:27`). **Author's choice, not
  ruled:** the new type name `DisownedLogin` (the result type keeps its existing name `DelinkContactResult`, so no rename) and Java's `null` over `Optional` are this
  SPEC's proposal for W4 (RQ-B lets the SDK author rename the field, keeping its meaning). The address edit's `200` carries the same two counts
  beside the `User` (ADR-126 P2; swagger `0.71.0` `allOf`), on every `200` and `0` when no `reason` was
  sent. **It also carries `disowned`, but as an
  ARRAY (ADR-126 OQ-i, ruled 2026-11-30):** every provider binding the reasoned edit revoked and recorded,
  each `{method, provider_uid}`, empty when no `reason` was sent or none existed; the delink keeps its single
  object-or-null. **`updateContact` returns a NEW result type, not `User` (owner ruling 2026-11-30, a
  BREAKING SDK change in all three languages and web-admin):** Go `UpdateContactResult{User User;
  PasskeysRevoked int; SessionsRevoked int; Disowned []DisownedLogin}`; ts and web-admin
  `UpdateContactResult { user: User; passkeysRevoked: number; sessionsRevoked: number; disowned: {
  method: string; providerUid: string }[] }`; java `record UpdateContactResult(User user, int
  passkeysRevoked, int sessionsRevoked, List<DisownedLogin> disowned)`. `User` itself gains no field.
  `disowned` is never `null` (empty list). Why: the three values describe what the edit did, not the
  user, and on `User` they would be a constant `0`/empty on every other read. Every partner calling
  `updateContact` must change their code, so the change goes on each SDK's `### Breaking` list and into
  the ADR-126 partner notice. **Author's choice, not ruled:** reusing `DisownedLogin`; the Java input
  keeps `UpdateContactInput.of(email, phone)` and gains a `reason` component with
  `.withReason("not_this_person")`.
  `revoked_bindings` on the delink counts approved and pending rows only: a rejected row is never stamped
  revoked or counted (OQ-k). Every other row of this table needs no
  SDK code change; the change there is documentation and partner copy.

  **Delink now REQUIRES a reason and a method: a BREAKING change to an existing SDK call (ADR-126 D10,
  O-9 ruled 2026-11-29; round 3 P1 and R3-Q1 A, ruled 2026-11-30).** It is the ONE break of ADR-126 (P4
  (A) removed the possible second, a gate narrowing). Today every delink method sends NO body (`sdk/go/user_binding.go:33`,
  `sdk/ts/src/tenants.ts:475`, `sdk/java/src/main/java/dev/realmid/sdk/tenants/UsersClient.java:215`,
  `sdk/web/packages/admin/src/user-binding.ts:49` [V]), and issuer `0.71.0` answers that `400
  reason_required`. So each method gains a `reason` argument and a `method` selector and sends
  `{"reason": "not_this_person", "method": "<method>"}` (`not_this_person` is the only reason accepted in
  v1; `method` names the binding on the contact that is not the person, e.g. `"microsoft"`; without it
  the issuer answers `400 delink_method_required`; only `password` and `otp` answer `400 delink_method_not_linkable`; any other value matching no binding, an unknown provider name or a typo included, is the OQ-b `200` no-op): Go `DelinkContact(ctx, tenantID, userID, contactID
  string, reason DelinkReason, method string)` with `const DelinkReasonNotThisPerson DelinkReason =
  "not_this_person"`; ts and web-admin `delinkContact(tenantId, userId, contactId, { reason:
  "not_this_person", method: "microsoft" })`; java `delinkContact(tenantId, userId, contactId,
  DelinkReason.NOT_THIS_PERSON, "microsoft")`. Both arguments are REQUIRED, with no default, because the
  ruling is that the caller states them; a typed reason keeps a typo from reaching the wire. The SDK
  does not check `method` against the contact's bindings: a method with no binding (approved or pending) is the
  issuer's `200` true no-op (R3-Q3, OQ-b): `revokedBindings` is 0, the counts say nothing was deleted and `disowned` is `null` (RQ-B). Every language
  changes in lockstep (W4), each CHANGELOG lists it under `### Breaking`, and partners who call delink are
  told before the issuer release (plan W7). **Author's choice, not ruled:** the exact parameter shapes
  above are this SPEC's proposal for W4 (the register's P1 note leaves the selector's shape to it). The address-edit `reason` is OPTIONAL and additive: the update-user methods gain
  an optional `reason` field, absent by default.

### 16.2 The issuer wire the SDKs call (confirmed against swagger `0.71.0`)

| Purpose | Issuer route | Auth | Body | Answer |
|---|---|---|---|---|
| Sign-in, step 1 | `POST /auth/passkeys/login/begin` | platform bearer (no actor; `X-User-Token` optional); public-auth rate limit, `429` | `{tenant_id?}` | `200` `PasskeyCeremony` — `public_key` is `PublicKeyCredentialRequestOptionsJSON` with an EMPTY `allowCredentials` (discoverable, so autofill works) |
| Sign-in, step 2 | `POST /auth/login` | platform bearer | `{grant_type: "passkey", ceremony_id, credential, tenant_id?}` (`LoginRequestPasskey`) | the ordinary `LoginResponse` (§4.1: refresh + user + tenants, never `access_token`, R44), plus `passkey_reenrol_suggested` (§16.13); `403 passkey_wrong_org` when `tenant_id` names an org that is not the passkey's (no org in the error object, §3.1); `403 passkey_second_factor_only` (§16.12) |
| MFA, step 1 | `POST /auth/mfa/passkey/begin` | platform bearer (no actor); the challenge token in the body is the credential | `{mfa_challenge_token}` | `200` `PasskeyCeremony` |
| MFA, step 2 | `POST /auth/mfa/verify` | as today | `{mfa_challenge_token, method: "passkey", ceremony_id, credential}` — no `code` | `MFAVerifyResponse` as §4.3, plus `passkey_reenrol_suggested` |
| Enrol as the first MFA factor, step 1 | `POST /auth/mfa/enroll/passkey/begin` (**in v1**) | platform bearer + the refresh token in the BODY (ADR-061 front door, as `POST /auth/mfa/enroll`, §4.8; `X-User-Token` optional, needed after first login) | `{refresh_token, tenant_id}` (`tenant_id` REQUIRED, owner ruling Q-W3c-1: the server never guesses the membership; the server SDKs refuse an empty one locally as `400 bad_request` with `details.server_code` `missing_tenant_id`, no HTTP call) | `200` `PasskeyCeremony` with `public_key` = creation options AND an ENROLL-scoped `mfa_challenge_token` |
| Enrol, step 2 | `POST /auth/mfa/verify` | as today | `{mfa_challenge_token (enrol-scoped), method: "passkey", ceremony_id, credential}` — `credential` is the REGISTRATION response | `MFAVerifyResponse`: registers the passkey AND confirms MFA in one call; carries `recovery_codes` when this passkey is the first second factor (F4) |
| Register, step 1 | `POST /auth/passkeys/register/begin` | platform bearer + `X-User-Token` | `{}` | `200` `PasskeyCeremony` — `PublicKeyCredentialCreationOptionsJSON`, whose `user.name` and `user.displayName` are `<identifier> · <org name>` (§16.1; the enrol begin sets the same) |
| Register, step 2 | `POST /auth/passkeys/register/finish` | platform bearer + `X-User-Token` | `{ceremony_id, credential, name?}` (`name` ≤ 120) | `201` Passkey (§16.11), with `recovery_codes` when F4 applies |
| Rename | `PATCH /auth/passkeys/{id}` | platform bearer + `X-User-Token` | `{name}` (1-120) | `200` Passkey; `404 passkey_not_found` |
| Remove | `DELETE /auth/passkeys/{id}` | platform bearer + `X-User-Token`, fresh MFA (`412`) | — | `200` `{status: "ok"}`; `404 passkey_not_found`; `409 last_mfa_factor`; `409 passkey_needs_fresh_sign_in` (an unusable passkey, no other usable factor, sign-in older than 5 min) |
| List | `GET /auth/mfa/authenticators` (existing) | as today | — | the list gains `type: "passkey"` entries (§16.11) |
| Admin: remove a member's passkeys | `POST /tenants/{tid}/users/{uid}/passkeys/revoke` | platform bearer + `X-User-Token`; `users:manage` in `tid` alone, any caller holding it, a `users:manage` service key included (ADR-126 P4 and its follow-up, ruled 2026-11-30; not `x-realmid-human-only`) | `{}` (optional) | `200` `{revoked, sessions_revoked}` (both `0` when there were none); `403 forbidden` without `users:manage` in `tid`; `404 user_not_found` (§16.10) |

`PasskeyCeremony` = `{ceremony_id, public_key, expires_at, mfa_challenge_token?}`: `ceremony_id` is the
ONE field name on every route, `/auth/mfa/verify` included (ADR-126 D3 dropped the planning draft's
`passkey_ceremony_id`); `expires_at` is an RFC 3339 `date-time` string; `mfa_challenge_token` rides on
the enrol begin only. `credential` is the browser's `RegistrationResponseJSON` / `AuthenticationResponseJSON`,
sent as the browser produced it (swagger: "passed through unchanged"). Each ceremony is single-use (GETDEL)
and lives `min(realm challenge TTL, 300 s)`; `expires_at` lets a client restart one before it lapses.
**Decoder shape:** each route's answer is bare or `{"data":…}` per its handler's `return` (the
`sdk/CLAUDE.md` trap); none of these handlers exists yet, so build each decoder and each fake from the
issuer handler when it is written, never from this table.

**Step-up (F2) is the ISSUER's gate.** Register begin: a person with MFA (a confirmed TOTP, an OTP MFA
method on the row, or a usable passkey; ADR-126 D4, swagger enrol begin `412`) gets the ADR-096
`412 mfa_required` envelope (operation `passkey.register`, §3.2) and the client answers it as any
step-up (for an OTP-only person the `412`'s `methods` is `["otp"]`); a person WITHOUT MFA who has not
signed in within the last **5 minutes** (owner-confirmed 2026-11-28) gets `409
passkey_needs_fresh_sign_in`, whose remedy is to sign in again, never an enrolment screen. The enrol
begin applies the same rule, `412` and `409` both. **Remove:** `412 mfa_required` as for any step-up;
BUT for an UNUSABLE passkey (orphaned, switch off, anchor suspended) when the person has no
OTHER usable factor (TOTP, OTP MFA, another usable passkey), the issuer uses the 5-minute rule instead and
answers `409 passkey_needs_fresh_sign_in` when the sign-in is older (ADR-126 D4): such a passkey
cannot answer a step-up, and a `412` would force a TOTP enrolment just to delete a dead credential.

**Recovery codes (F4), shown once:** `recovery_codes` on the `201` of `register/finish`, or on the
enrol-scoped `MFAVerifyResponse`, present only when this passkey became the person's FIRST second factor.
They are not retrievable again. A person who already had TOTP gets none.

### 16.3 Server SDK calls (Go, ts, java in lockstep)

**Amendment 2026-11-29 (ADR-126 D4 F4 rule 8, owner UX Q5).** The two calls that can issue recovery
codes, register finish (`POST /auth/passkeys/register/finish`) and the enrol-scoped MFA verify
(`POST /auth/mfa/verify` `method: passkey`), take an optional boolean `emailRecoveryCodes` (Go
`EmailRecoveryCodes bool`, java `emailRecoveryCodes(boolean)`; wire `email_recovery_codes`, sent only when
true, default false), and their answers decode `recoveryCodesEmailed` (wire `recovery_codes_emailed`,
`*bool` / optional; present only when it was requested AND codes were issued; `false` = not sent). The
person's opt-in, never defaulted on by an SDK. The `.txt` / PDF downloads are client-only (§16.7).

| Go | ts (`@realm-id/sdk`) | java | Issuer route |
|---|---|---|---|
| `Auth.PasskeyLoginOptions(ctx, PasskeyLoginOptionsRequest{TenantID, OnBehalfOfIP}) (*PasskeyCeremony, error)` | `auth.passkeyLoginOptions({tenantId?, onBehalfOfIp?})` | `auth().passkeyLoginOptions(...)` | login/begin |
| `Auth.PasskeyLogin(ctx, PasskeyLoginRequest{CeremonyID string; Credential json.RawMessage; TenantID, OnBehalfOfIP string}) (*Session, error)` | `auth.passkeyLogin({ceremonyId, credential, tenantId?})` | `auth().passkeyLogin(...)` | `/auth/login` `grant_type: passkey` |
| `Auth.MFAPasskeyOptions(ctx, MFAPasskeyOptionsRequest{ChallengeToken, OnBehalfOfIP}) (*PasskeyCeremony, error)` | `auth.mfaPasskeyOptions({challengeToken})` | `auth().mfaPasskeyOptions(...)` | mfa/passkey/begin |
| `MFAVerifyRequest` gains `CeremonyID string` and `Credential json.RawMessage` | `mfaVerify` gains `ceremonyId?`, `credential?` | same fields | `/auth/mfa/verify` |
| `Me.Passkeys.RegisterOptions(ctx, MeAuth) (*PasskeyCeremony, error)` | `me.passkeys.registerOptions()` | `me().passkeys().registerOptions(...)` | register/begin |
| `Me.Passkeys.RegisterFinish(ctx, PasskeyRegisterRequest{MeAuth; CeremonyID string; Credential json.RawMessage; Name string}) (*Passkey, error)` | `me.passkeys.registerFinish({...})` | `...registerFinish(...)` | register/finish |
| `Me.Passkeys.List(ctx, MeAuth) ([]Passkey, error)` | `me.passkeys.list()` | `...list(...)` | `GET /auth/mfa/authenticators`, filtered to `type == "passkey"` |
| `Me.Passkeys.Rename(ctx, PasskeyRenameRequest{MeAuth; ID, Name string}) (*Passkey, error)` | `me.passkeys.rename(id, name)` | `...rename(...)` | `PATCH /auth/passkeys/{id}` |
| `Me.Passkeys.Delete(ctx, PasskeyDeleteRequest{MeAuth; ID string}) error` | `me.passkeys.remove(id)` | `...delete(...)` | `DELETE /auth/passkeys/{id}` |
| `Auth.MFAEnrollPasskeyOptions(ctx, MFAEnrollPasskeyRequest{RefreshToken, UserToken, TenantID string}) (*PasskeyCeremony, error)` (TenantID required) | `auth.mfaEnrollPasskeyOptions({refreshToken, userToken?, tenantId})` (tenantId required) | `auth().mfaEnrollPasskeyOptions(MFAEnrollPasskeyRequest.of(refreshToken, tenantId).withUserToken(..))` (tenantId required) | `POST /auth/mfa/enroll/passkey/begin` |
| `Session` (what `Auth.MFAVerify` and `Auth.PasskeyLogin` return; there is no `MFAVerifyResult` type) gains `RecoveryCodes []string` (`json:"recovery_codes,omitempty"`) and `PasskeyReenrolSuggested bool` (`json:"passkey_reenrol_suggested,omitempty"`); each `Session.Tenants[i]` gains `PasskeySecondFactorOnly bool` | `LoginResponse` (what `auth.mfaVerify` and `auth.passkeyLogin` return) gains `recoveryCodes?: string[]`, `passkeyReenrolSuggested?: boolean`; each tenant gains `passkeySecondFactorOnly?: boolean` | `Session` gains `recoveryCodes()` (`List<String>`, empty when absent), `passkeyReenrolSuggested()` (`boolean`); each tenant gains `passkeySecondFactorOnly()` | `/auth/mfa/verify` and `/auth/login` answers |
| `Tenants.Users.RevokePasskeys(ctx, tenantID, userID string) (*PasskeyRevokeResult, error)`; `PasskeyRevokeResult{Revoked, SessionsRevoked int}` | `tenants.users.revokePasskeys(tenantId, userId)` → `{revoked, sessionsRevoked}` | `tenants().users().revokePasskeys(...)` | `POST /tenants/{tid}/users/{uid}/passkeys/revoke` |

- `PasskeyCeremony{CeremonyID string; PublicKey json.RawMessage; ExpiresAt time.Time; MFAChallengeToken string}` —
  `expires_at` is an RFC 3339 `date-time` string on the wire (swagger `PasskeyCeremony`), which Go's stdlib
  decodes into `time.Time` with no dependency; ts keeps it a `string`, java an `Instant`. The ceremony's
  `expires_at` is the ONLY passkey timestamp that is a date-time string: every authenticator-list
  timestamp, passkey entries included, is unix seconds (§16.11).
  `MFAChallengeToken` is set only by `MFAEnrollPasskeyOptions`.
- **`MFAEnrollPasskeyOptions` follows `selfEnrollMfa` (§4.8)**: refresh-authed, the refresh token in the
  body, no per-session lock (it does not rotate), `X-User-Token` sent when the caller has one (required
  after first login). Like the other begin calls it forwards the end user's IP as `X-On-Behalf-Of-IP`
  (`MFAEnrollPasskeyRequest.OnBehalfOfIP` / ts `onBehalfOfIp` / java `onBehalfOfIp`; the issuer rate-limits
  this route per IP, so omitting it puts every user behind a BFF in one bucket). The caller runs `navigator.credentials.create()` on `public_key` and finishes with
  `MFAVerify{ChallengeToken: <the enrol-scoped token>, Method: "passkey", CeremonyID, Credential: <the
  registration response>}`; that one call registers the passkey, confirms MFA and mints, as the TOTP enrol
  verify does. **Begin errors** (swagger `POST /auth/mfa/enroll/passkey/begin`): `400 missing_tenant_id` (also raised locally by the server SDKs), `401` (bad refresh
  token), `403 passkeys_disabled` | `passkey_not_for_service_accounts` | `actor_required` (the platform
  token alone passes only in the first-login "must enrol" state; §3.1 typed error), `409
  passkey_rp_id_unset` | `passkey_origins_unset` | `passkey_needs_fresh_sign_in`, `412 mfa_required` (the row already has MFA, F2),
  `429` (public-auth limiter). **Verify errors** are the register-finish ones: `400
  passkey_ceremony_invalid` | `passkey_verification_failed` (bad attestation, not counted as an MFA
  miss), `409 passkey_already_registered` | `passkey_needs_fresh_sign_in` (the verify re-checks the seed
  on the challenged row exactly as register/finish does: nothing is stored, MFA is not confirmed, no
  `recovery_codes`; ADR-126 D1.5, swagger `/auth/mfa/verify` `409` [W]), `422` / `503` attestation codes,
  and `401 "invalid challenge token"` when the session the challenge is bound to was revoked (for example
  ended by a delink since begin): NOT counted as an MFA miss, nothing stored (ADR-126 OQ-j, ruled
  2026-11-30). No new SDK code: it is the same `401` body the route already answers for a revoked
  session; only a wrong code (`"invalid code"`) is a miss.
- **Names, pinned (ts and java, beside the Go names in the table).** ts results are camelCase
  interfaces: `PasskeyCeremony {ceremonyId: string; publicKey: unknown; expiresAt: string;
  mfaChallengeToken?: string}`, `Passkey` (§16.11, `recoveryCodes?` on the register-finish answer),
  `PasskeyRevokeResult {revoked: number; sessionsRevoked: number}`; requests `{ceremonyId, credential,
  tenantId?, onBehalfOfIp?}`, `{challengeToken}`, `{refreshToken, userToken?}`; `MfaVerifyRequest` gains
  `method?`, `ceremonyId?`, `credential?`. java types live in `dev.realmid.sdk.passkeys`
  (`PasskeyCeremony`, `Passkey`, `PasskeyRevokeResult`, and the request types), accessors without `get`:
  `ceremonyId()`, `publicKey()` (`JsonNode`), `expiresAt()` (`Instant`), `mfaChallengeToken()`
  (`null` when absent), `revoked()`, `sessionsRevoked()`. java signatures:

  ```java
  PasskeyCeremony auth().passkeyLoginOptions(PasskeyLoginOptionsRequest req)   // PasskeyLoginOptionsRequest.of().withTenantId(..).withOnBehalfOfIp(..)
  Session         auth().passkeyLogin(PasskeyLoginRequest req)                 // PasskeyLoginRequest.of(ceremonyId, JsonNode credential).withTenantId(..)
  PasskeyCeremony auth().mfaPasskeyOptions(MFAPasskeyOptionsRequest req)       // MFAPasskeyOptionsRequest.of(challengeToken)
  PasskeyCeremony auth().mfaEnrollPasskeyOptions(MFAEnrollPasskeyRequest req)  // MFAEnrollPasskeyRequest.of(refreshToken, tenantId).withUserToken(..)
  Session         auth().mfaVerify(MFAVerifyRequest req)                       // MFAVerifyRequest.of(challengeToken, null).withMethod("passkey").withCeremonyId(..).withCredential(JsonNode)
  PasskeyCeremony me().passkeys().registerOptions(MeAuth auth)
  Passkey         me().passkeys().registerFinish(PasskeyRegisterRequest req, MeAuth auth)  // PasskeyRegisterRequest.of(ceremonyId, credential).withName(..)
  List<Passkey>   me().passkeys().list(MeAuth auth)
  Passkey         me().passkeys().rename(String id, String name, MeAuth auth)
  void            me().passkeys().delete(String id, MeAuth auth)
  PasskeyRevokeResult tenants().users().revokePasskeys(String tenantId, String userId)
  ```

  `AuthenticatorList.passkeys()` (java) / `Passkeys()` (Go) returns the passkey entries of the list.
- **`Me.Passkeys.Delete` errors:** `404 passkey_not_found`, `409 last_mfa_factor`, `409
  passkey_needs_fresh_sign_in` (§16.2 Remove), and the `412` step-up, which `withStepUpRetry` (web) or the
  caller answers.
- **`Tenants.Users.RevokePasskeys` is the admin removal (ADR-126 D10, N-REC, PROVISIONAL).** It needs
  `users:manage` in the tenant (`403 forbidden` otherwise; ADR-126 P4 and its follow-up, ruled
  2026-11-30), any caller holding it, a `users:manage` service key included: the route is not
  human-only, and org admins hold it. It deletes the
  passkeys ANCHORED AT the member's row, in that org only (ADR-126 O-7, ruled 2026-11-29: no cross-org
  effect; an earlier "REALM-WIDE" here predated that ruling), and ends the sessions signed in with them. Beside the admin session revocation it differs on purpose: web-admin
  `SessionsClient.revokeUser` (`web/packages/admin/src/types.ts:212` [V]) ends passkey SESSIONS but never
  deletes a passkey; this call is how an admin does that. No fresh-MFA gate.
- **`PasskeyLogin` runs the SAME tail as `PasswordLogin`** (`go/auth.go:1098` [V]): login → token (R44,
  §14.1), the MFA gate, `productRoles` (§4.1.2), `onIdentityResolved` (§4.1.7), the session limit, and the
  §4.1.6 hand-back when the mint fails after a session exists. `LoginMethod` gains `"passkey"` and
  `LoginRequest` gains `CeremonyID` and `Credential`, so `Auth.Login` with `Method: "passkey"` is
  `PasskeyLogin` and a `BeforeLogin` hook sees passkey logins like every other. **A passkey sign-in
  reports its own flow, `passkey`, to the `onIdentityResolved` hook and the product-roles resolver** (Go
  `FlowPasskey`, `go/identity_resolved.go:57-59`; ts `"passkey"`, `ts/src/identity-resolved.ts:83`; java
  `AuthFlow.PASSKEY`); every other lane keeps its value (§4.1.7 rule 6). A hook that
  switches only on `FlowPassword` does not match it (owner ruling 2026-12-02; implemented in sdk
  `b67bb16` go, `fbeeef8` ts).
- **`MFAVerifyRequest` with a `Credential`:** `Method` defaults to `"passkey"` (still `"totp"` without
  one, `go/auth.go` `mfaVerify` [V]) and `code` is OMITTED from the body. A request with BOTH a `Code` and a
  `Credential`, a `Credential` with a `Method` other than `passkey`, or `Method: "passkey"` with no
  `Credential`, is refused locally as `bad_request` and the
  issuer is not called (Go `go/auth.go:1259`, ts `mfaVerify` in `ts/src/auth.ts`; java `AuthClient.java`
  `c92c045`; dispatcher-attributed amendment, 2026-12-02; implemented in sdk `b67bb16`, `fbeeef8`). The §4.3 per-session lock (`RefreshToken`) applies unchanged.
- **`Me.Passkeys.*` carries the person's token as `X-User-Token`** beside the platform bearer, like every
  `realm.Me` call (`go/me.go:22-28` [V]); an empty `MeAuth.UserToken` falls back to `WithUserToken(ctx, …)`
  as there. The ts placement under `me` follows §6.15 (ts `readonly me: MeClient`, `ts/src/realm.ts:275`
  [V]); java is the same shape [I: java source not checked].
- **Opaque JSON is passed through byte for byte.** The SDK does not re-encode `credential` or
  `public_key`, so a field the SDK does not know survives (the §4.1.4 re-serialisation trap).

### 16.4 Middleware routes (Go, ts, java)

- **The login route accepts `method: "passkey"`** with `ceremonyId` (or `ceremony_id`) and `credential`,
  and dispatches to `PasskeyLogin` through the same `LoginRequest` path every other method takes
  (`go/middleware.go:555-590` [V]), so `BeforeLogin`, the MFA gate, the cookie or body delivery and
  `OnSessionSuccess` behave as for a provider login.
- **Two new routes, `PasskeyLoginOptionsPath` and `MFAPasskeyOptionsPath`, are OPT-IN with NO default.**
  This reuses the `RecoveryPath` precedent (owner ruling 2026-10-02, `go/middleware.go:125-129` [V]): a
  partner that does not use passkeys gets no route it never asked for, and an anonymous ceremony-minting
  route is exactly such a route. Empty = route off. ts options `passkeyLoginOptionsPath` /
  `mfaPasskeyOptionsPath`; java `MiddlewareConfig` builder methods of the same names. The browser SDK's defaults `/passkey/login/options` and
  `/mfa/passkey/options` (§16.7) are the paths a partner SHOULD configure. Both routes forward
  `X-On-Behalf-Of-IP` from `ClientIP` (the issuer rate-limits both ceremony starts per IP through the
  public-auth limiter, swagger `login/begin` and `mfa/passkey/begin`; ADR-126 D3), and both are
  answered without a bearer: the login one is anonymous, the MFA one is authorised by the challenge token
  in its body.
- **The MFA-verify route forwards `ceremonyId` and `credential`**, and drops an empty `code`.
- **No middleware route for the enrol begin, on purpose: it matches the TOTP enrol.** The SDK middleware
  has no route for `POST /auth/mfa/enroll` today (no enrol route in `go/middleware.go` or
  `ts/src/middleware.ts` [V]); the refresh-authed enrol needs the session's REFRESH token, which only the
  BFF holds, so each BFF exposes it from its own session store (RealmID's BFF: `POST /auth/mfa/enroll`,
  `api/cmd/bff/main.go:360` [V], bearing the pending-MFA `session_token`). The passkey enrol begin follows
  the same split: a partner BFF calls `Auth.MFAEnrollPasskeyOptions` (§16.3) from its own route, and
  RealmID's BFF adds `POST /auth/mfa/enroll/passkey/options` beside `/auth/mfa/enroll` [B], same bearer,
  same refresh unsealing. The finish is the ordinary MFA-verify route above.
- **An unconfigured passkey-options path is not served by the ts middleware** (dispatcher-attributed
  amendment, 2026-12-02; implemented in sdk `5ebfc81`, pinned by `ffca27a`'s test
  `SPEC16_4_opt_in_routes`). The request gets
  exactly what the middleware gives any other unknown path (`401` when unauthenticated, or whatever the
  partner's `onAuthFailure` hook answers instead, since the ts middleware answers every non-exempt
  unauthenticated request that way instead of calling `next()`; only a request carrying a bearer that
  verifies falls through to `next()`, an invalid one gets the auth failure (`401` or `onAuthFailure`); `ts/src/middleware.ts` [V]), and the issuer is not called.
- **TS and java get these routes and the client calls, but no handler set** (decision 9). A TS or java
  partner that lets people manage passkeys mounts its own routes on `me.passkeys.*`.

### 16.5 `realmid.PasskeyHandlers(client, opts)` (Go only, decision 9; like `DeviceHandlers`)

```go
func PasskeyHandlers(client *Realm, opts PasskeyOptions) (*PasskeyHandlerSet, error)

type PasskeyHandlerSet struct {
    RegisterOptions, RegisterFinish, List, Rename, Delete http.Handler
}
// Mount registers all five at DefaultPasskeyPaths under prefix, as DeviceHandlerSet.Mount does
// (go/device_handlers.go:143 [V]). A partner that wants its own paths mounts the five fields itself.
func (s *PasskeyHandlerSet) Mount(mux *http.ServeMux, prefix string)
```

- **Default paths** (`DefaultPasskeyPaths`): `POST /passkeys/register/options`, `POST
  /passkeys/register/finish`, `GET /passkeys`, `PATCH /passkeys/{id}`, `DELETE /passkeys/{id}`.
- The constructor returns an error, never a half-built set, for a nil `client` (the `DeviceHandlers`
  pattern, `go/device_handlers.go:110` [V]).
- **Mounting.** All five MUST sit behind `Realm.Middleware` (or `MiddlewareE`). Each reads the person from
  `ClaimsFrom(r.Context())` and answers `401 unauthorized` when it is absent. **Each sends the inbound
  verified bearer as `X-User-Token`, by construction.** A typed handler that had to add the actor token by
  hand is the bug RealmID's own BFF shipped (B3, 2026-11-28); the set leaves the partner no way to forget it.
- **Step-up is relayed, not evaluated.** The issuer gates register and remove (§16.2); the set relays the
  `412` with both envelope levels and its `methods`, so the browser's step-up client (§16.7) answers it
  unchanged. `409 passkey_needs_fresh_sign_in` is relayed as is.
- **Request and answer bodies** are the BFF-SPEC canonical camelCase: `{ceremonyId, publicKey, expiresAt}`
  for options, `{ceremonyId, credential, name?}` for finish, `{name}` for rename, and the camelCase
  Passkey of §16.7 (`{id, name, aaguid, authenticatorName, createdAt, lastUsedAt?, backupEligible,
  backupState, transports, state, rpId, recoveryCodes?}`) for answers. `credential` and `publicKey` are
  the opaque WebAuthn JSON, passed through byte for byte (their inner keys are WebAuthn's own camelCase and
  are never re-cased). `GET /passkeys` answers `{passkeys: Passkey[]}`, read from
  `GET /auth/mfa/authenticators` and filtered to `type == "passkey"`.
- **The casing rule, one for every passkey surface:** the ISSUER wire is snake_case (§16.2, §16.11); the
  BFF ↔ browser contract that `@realm-id/web` speaks is camelCase (this section, §16.7). A BFF that relays
  the issuer's snake_case unchanged (RealmID's `/api/` passthrough) is translated by its preset's
  adapters (§16.8), never by `realm.passkeys` itself. web-admin is the exception it already is: it returns
  issuer shapes unchanged (`MfaClient.listAuthenticators` answers snake_case today, its test
  `web/packages/admin/src/mfa.test.ts:24-35` [V]).

### 16.6 `methods` is the issuer's list; `["totp"]` is only a FALLBACK

A 412's `methods` is relayed from the issuer's challenge mint. Every SDK also has a hard-coded
`["totp"]`, used ONLY when the issuer's list is absent or the mint failed: `go/middleware.go:356,364,367,370`,
`go/device_handlers.go:668`, `ts/src/middleware.ts:736,753`, `web/packages/core/src/stepup.ts:149` [V].
**That fallback is never authoritative.** A client offers passkey ONLY when the issuer's `methods` contains
`"passkey"`: never from the fallback, and never because the authenticator list shows a passkey. The fallback
sites keep `["totp"]` and are NOT widened to include `passkey`: a fallback that named a method the person may
not have would offer a ceremony that cannot succeed.

**Device approval's `hasConfirmed` MUST change** (corrected 2026-11-28; it was assumed unchanged). It
decides "enrol, not verify" from `a.Confirmed` alone (`go/device_handlers.go:669, 689-699` [V]), and the
swagger's passkey entry carries NO `confirmed` flag ("it exists only once registered", swagger
`GET /auth/mfa/authenticators`). Unchanged, a person whose only factor is a passkey would be sent
`mfa_registration_required` instead of a verify challenge. It counts an entry as confirmed when
`confirmed` is true OR (`type == "passkey"` AND `state == "active"`); an orphaned passkey answers nothing
and does not count. The ts and java device step-up paths follow the same rule. Test
`SPEC16_6_has_confirmed_passkey`.

### 16.7 `@realm-id/web` `0.15.0`: `webauthn.ts`, `realm.passkeys`, `realm.mfa.verifyPasskey`, `StepUpAnswer`

**New module `core/src/webauthn.ts`** (exported, zero dependencies):

- **`passkeySupport(): Promise<{ webauthn: boolean; platform: boolean; conditional: boolean; relatedOrigins?: boolean }>`.**
  `webauthn` is `window.isSecureContext && "PublicKeyCredential" in window`; `platform` comes from
  `isUserVerifyingPlatformAuthenticatorAvailable()`; `conditional` from
  `isConditionalMediationAvailable?.()`. It prefers `PublicKeyCredential.getClientCapabilities?.()` when
  present. `relatedOrigins` is read from it (the key ADR-126 D7 and the swagger's related-origins route
  name: `PublicKeyCredential.getClientCapabilities().relatedOrigins`) and is `undefined`, never `false`,
  when the browser does not say. Support per ADR-126 D7 (outside sources, not re-checked here): Chromium
  128+; Safari 18+ per web.dev only; Firefox does not ship it.
- **`toCreationOptions(json)` / `toRequestOptions(json)`** use `PublicKeyCredential.parseCreationOptionsFromJSON`
  / `parseRequestOptionsFromJSON` when present, else decode base64url by hand (`challenge`, `user.id`,
  `excludeCredentials[].id`, `allowCredentials[].id`).
- **`credentialToJSON(cred)`** calls `cred.toJSON()` inside a `try`, and falls back to a manual encoder
  producing the `RegistrationResponseJSON` / `AuthenticationResponseJSON` fields (`id`, `rawId`, `type`,
  `authenticatorAttachment`, `clientExtensionResults`, and `response.*`; `userHandle` may be `null`).
- **One ceremony at a time per realm.** A private `AbortController` per realm: starting a modal `get` or
  `create` aborts any pending conditional `get` first.
- **Browser errors become `RealmError` codes** (§3.1, browser-only codes):

  | DOMException | Code | Meaning |
  |---|---|---|
  | `NotAllowedError` | `passkey_cancelled` | Cancelled, timed out, or no matching credential. Browsers deliberately do not tell these apart, so copy stays neutral. |
  | `AbortError` | `passkey_aborted` | The SDK aborted its own ceremony. A UI ignores it. |
  | `InvalidStateError` on `create` | `passkey_already_registered` | `excludeCredentials` matched: this authenticator already holds one of the caller's passkeys. The SAME code as the issuer's 409 (§3.1 R86 rule: a local occurrence and the matching server code are one code), whose meaning is wider (the credential exists in the realm, possibly under another account), so copy stays neutral: "This passkey is already registered." |
  | `SecurityError` | `passkey_origin_mismatch` | Wrong RP ID for this page, insecure context, or a TLS certificate error. |
  | `NotSupportedError`, `ConstraintError` | `passkey_unsupported` | The authenticator or browser cannot do what was asked. |
  | anything else | `passkey_failed` | |

**`realm.passkeys`** (on `Realm`):

```ts
realm.passkeys.support(): Promise<PasskeySupport>
realm.passkeys.register(o?: { name?: string }): Promise<Passkey>          // options -> create -> finish
realm.passkeys.list(): Promise<Passkey[]>
realm.passkeys.rename(id: string, name: string): Promise<Passkey>
realm.passkeys.remove(id: string): Promise<void>
realm.passkeys.signIn(o?: { mediation?: "optional" | "conditional"; signal?: AbortSignal; tenantId?: string }): Promise<LoginResponse>
realm.passkeys.autofill(h: { onSignedIn(r: LoginResponse): void; onError?(e: RealmError): void }): { stop(): void }
realm.passkeys.reenrolSuggested(): Promise<boolean>                       // §16.13
```

- `register`, `list`, `rename` and `remove` go through `this.fetch`, so they carry the bearer and the
  host-wide step-up wrapper (`withStepUpRetry`), or `RealmConfig.stepUpPrompt` (below), answers an issuer
  `412` for them, **except `register`'s finish call, which carries `realmidStepUp: "caller"`: a step-up
  `412` there is never replayed (the ceremony is single-use); it surfaces as the thrown error, nothing is
  saved, and the caller restarts** (owner ruling 2026-12-02; implemented in sdk `8fe6876`).
- `signIn` runs options → `navigator.credentials.get` → the existing `loginVia` tail with
  `{ method: "passkey", ceremonyId, credential }` (`core/src/realm.ts:478` [V]), so `mfa_required`,
  `tenants_required` and the session limit behave as for every login.
- `autofill` starts a conditional `get` and restarts it before the options' `expiresAt`, so a page left
  open never presents an expired ceremony. Its `passkey_cancelled` and `passkey_aborted` are never passed to
  `onError`: autofill is silent.
- **A tenant pick after a passkey sign-in never resubmits the credential.** An assertion is single-use, so
  `resolveTenant` cannot replay it the way it replays a provider token (`core/src/realm.ts:505-535` [V]);
  `pendingProviderLogin` stays provider-only. Under R44 the passkey login already created the session, so
  the pick is a plain tenant mint (`POST /auth/token` with the refresh token and the chosen `tenant_id`),
  re-evaluated by the issuer at every mint (ADR-126 D1.4). Picking an org flagged
  `passkey_second_factor_only` answers `403 passkey_second_factor_only` there (§16.12); a client should not
  offer it as a pick at all.
- **New `Endpoints` keys** (`core/src/types.ts:329` [V]), ONE KEY PER CALL so that a preset can point
  each at a different path (a single base plus fixed sub-paths cannot reach RealmID's BFF, whose list
  lives under another route, §16.8):

  | Key | Default (= §16.5 / §16.4 paths) | Used by |
  |---|---|---|
  | `passkeyLoginOptions` | `/passkey/login/options` | `signIn`, `autofill` |
  | `mfaPasskeyOptions` | `/mfa/passkey/options` | `verifyPasskey`, `challenge.passkey` |
  | `mfaEnrollPasskeyOptions` | `/mfa/enroll/passkey/options` | `mfa.enrollPasskey` |
  | `passkeyRegisterOptions` | `/passkeys/register/options` | `register` |
  | `passkeyRegisterFinish` | `/passkeys/register/finish` | `register` |
  | `passkeyList` | `/passkeys` (`GET`) | `list`, `reenrolSuggested` fallback |
  | `passkeyItem` | `/passkeys` (`PATCH` / `DELETE` `{base}/{id}`) | `rename`, `remove` |

  `RequestAdapters` / response adapters gain the matching entries, defaulting to the identity (the
  canonical camelCase of §16.5). **`Passkey` (ts)** is the camelCase entry: `{ id: string; name: string;
  aaguid?: string | null; authenticatorName: string; createdAt: number; lastUsedAt?: number;
  backupEligible: boolean; backupState: boolean; transports: string[]; state: "active" | "orphaned";
  rpId: string; recoveryCodes?: string[] }`; both timestamps are unix seconds (§16.11).
- **Adapter slot names equal the `Endpoints` keys** (dispatcher-attributed amendment, 2026-12-02; implemented
  in sdk `484d0f4`). The request adapter slots are
  `passkeyLoginOptions`, `mfaPasskeyOptions`, `mfaEnrollPasskeyOptions` and `passkeyRegisterFinish`. The
  response adapter slots are those four plus `passkeyRegisterOptions`, `passkeyList` and `passkeyItem`
  (`core/src/types.ts`, `RequestAdapters` / `ResponseAdapters` [V]). A slot is read by the call whose
  endpoint key it shares. An absent slot is the identity. Every ceremony answer (the options calls), an adapter's
  output included, is normalized, in either casing (`ceremony_id` / `ceremonyId`, `public_key` / `publicKey`,
  `mfa_challenge_token` / `mfaChallengeToken` / `challengeToken`), and an answer missing the id or the key
  is refused with `server_error` (`core/src/realm.ts:1238-1245` [V]), so a snake_case answer needs no adapter.

**`realm.mfa.verifyPasskey(): Promise<LoginResponse>`** fetches the MFA options (sends the pending
`challengeToken`), runs `get`, and posts `{ challengeToken, method: "passkey", ceremonyId, credential }` to
`mfaVerify`. On failure `mfaPending` stays set, exactly as `realm.mfa.verify` leaves it. The canonical
`RequestAdapters.mfaVerify` input (`core/src/types.ts:246` [V]) gains `ceremonyId?` and `credential?`,
and its `code` becomes optional.

**`realm.mfa.enrollPasskey(o: { sessionToken: string; tenantId: string; emailRecoveryCodes?: boolean }): Promise<MfaEnrollPasskeyResult>`**
— first-login enforced enrolment with a passkey (ADR-126 D4, issuer route in v1). `@realm-id/web` has NO
TOTP enrol call today: RealmID's console hand-rolls it (`ui/web/src/api.ts:170` `selfEnrollMfa`, `:189`
`verifyMfa`, both `bffCall` to the BFF's `/auth/mfa/enroll` and `/auth/mfa/verify` bearing the
pending-MFA `session_token` [V]). The passkey enrol is built in the SDK instead, so the console never
touches `navigator.credentials`:
1. `POST Endpoints.mfaEnrollPasskeyOptions` with `Authorization: Bearer <sessionToken>` (the pending-MFA
   session token of `mfa_registration_required`, as the TOTP enrol bears it) and `{tenantId}`. **`tenantId`
   is required (owner ruling Q-W3c-1, 2026-12-01); a missing or empty one is refused locally with
   `bad_request` before any request** (implemented in sdk `9f542b6`; the issuer requires `tenant_id` on the
   enrol begin and never guesses it). The BFF
   unseals the refresh and calls the issuer's `POST /auth/mfa/enroll/passkey/begin` (§16.4). Answer:
   `{ceremonyId, publicKey, expiresAt, challengeToken}` (the enrol-scoped token). The token may arrive as
   `challengeToken`, `mfaChallengeToken` (the name §16.3's ts `PasskeyCeremony` carries) or
   `mfa_challenge_token` (the issuer's wire name); an answer without one is refused with
   `server_error` BEFORE `navigator.credentials.create`, so no passkey is created that could never be
   confirmed (dispatcher-attributed amendment, 2026-12-02; implemented in sdk `6481e5a`).
2. `navigator.credentials.create()` on `publicKey` (`toCreationOptions`), then `credentialToJSON`.
3. `POST Endpoints.mfaVerify` `{challengeToken, method: "passkey", ceremonyId, credential}` with the same
   bearer, so the BFF can evict the pending placeholder on success, as `verifyMfa` does. A bad
   attestation is `400 passkey_verification_failed`; the other errors are §16.3's verify errors.

`MfaEnrollPasskeyResult` = the canonical MFA-verify answer plus `recoveryCodes?: string[]` (present when
this passkey became the first second factor, F4). It does NOT write the session itself: the caller adopts
the answer exactly as it adopts the TOTP enrol verify today (the console's `MfaEnroll` `onComplete`).
On RealmID's BFF the enrol-scoped verify answers the same `{data: {status, session_token, …}}` login
shape as a TOTP verify, plus `recovery_codes` and `passkey_reenrol_suggested` (§16.8) [B]. Refuses
locally with `passkey_unsupported` and no network call when `passkeySupport().webauthn` is false.

**`StepUpAnswer` (additive; `core/src/stepup.ts`).** Today `StepUpPrompt` resolves `string | null`
(`stepup.ts:78` [V]).

```ts
export type StepUpAnswer =
  | string                                                  // a code, exactly as today
  | { method: string; code: string }
  | { method: "passkey"; ceremonyId: string; credential: unknown };
export type StepUpPrompt = (c: StepUpChallenge) => Promise<StepUpAnswer | null>; // a string-returning prompt still type-checks
interface StepUpChallenge { /* existing fields */ passkey?: (o?: { signal?: AbortSignal }) => Promise<StepUpAnswer>; }
```

- `parseStepUp` attaches `challenge.passkey` ONLY when `methods` contains `"passkey"` (§16.6) AND
  `passkeySupport().webauthn` is true. Calling it fetches the MFA options lazily, runs `get`, and returns the
  answer, so the prompt UI never touches WebAuthn and a person who picks a code never starts a ceremony.
- `verifyStepUp(..., answer)`: a string sends the same bytes as today (`{ mfa_challenge_token, code }`); a
  passkey answer sends `{ mfa_challenge_token, method: "passkey", ceremony_id, credential }`.
- `realm.device.completeStepUp(challenge, answer: StepUpAnswer)` (§15.8) and `StepUpDeps` widen the same
  way. Every existing prompt and `verifyStepUp` caller compiles and behaves unchanged.
- **Default choice** (decision 9): when `challenge.passkey` is present the prompt SHOULD offer the passkey
  first, with a code one action away.
- **`RealmConfig.stepUpPrompt`** (dispatcher-attributed amendment, 2026-12-02; implemented in sdk
  `484d0f4`, refined by `6481e5a`, `d7e3875`). When it is set, `realm.fetch` (every call made through it:
  the `realm.passkeys` management calls, `bffCall`, and so on) answers a step-up `412` itself: it parses
  the challenge, asks the prompt, verifies the answer, adopts the verified session, and replays the
  original request ONCE with the new bearer. Calls made on the transport directly (`me`, `switchTenant`,
  logout, the ceremony begin calls) and calls sent `anonymous` never reach it. The replay goes through the
  raw fetch, never back through the wrapper, so a second `412` is returned to the caller as is and cannot
  loop. A call that opts out with the `realmidStepUp: "caller"` marker (§15.8) is passed through
  untouched. When `stepUpPrompt` is unset nothing changes: the host-wide `withStepUpRetry` wrapper remains
  available and is still how a host wires its own prompt. Outcomes:
  - The prompt answers `null` (including for an enrol challenge), or the verify call fails: the ORIGINAL
    `412` response is returned to the caller.
  - **The prompt throws `passkey_cancelled` or `passkey_aborted`** (for example it called
    `challenge.passkey()` and the person cancelled): a declined answer, the same as `null`, so the
    ORIGINAL `412` is returned (owner ruling 2026-12-02). **Any other error the prompt throws
    propagates** to the caller. **A failure after a successful verify** (adopting the minted session when
    there is no tenant or user to adopt it into) throws `mfa_failed`, never the `412`. The cancel rule
    lives in the shared `withStepUpRetry`, so it applies to a host-wired wrapper too.
  - **Stacking.** When `RealmConfig.fetch` is already a `withStepUpRetry` wrapper, the realm wraps the
    fetch underneath it (`unwrapStepUp`), so the host wrapper's prompt never runs for calls made through `realm.fetch`. Calls on the transport
    (`me`, logout, `switchTenant`, the login tail, `mfa.verify`, the ceremony begins) and the `realm.device`
    verify still go through `RealmConfig.fetch` as given, so a host wrapper's prompt can still fire there. The
    `realmidStepUp: "caller"` marker is honoured, and at most one replay happens (dispatcher-attributed
    amendment, 2026-12-02; implemented in sdk `6481e5a`).
- **Known limit, not yet ruled: `realm.fetch` never applies `RealmConfig.csrf`.** Only the realm's own
  transport calls add the CSRF header, so the `realm.passkeys` management calls that write (`register`,
  `rename`, `remove`), `bffCall` writes and `realm.device` send none: a partner BFF that enforces a CSRF
  header refuses them. The step-up passkey path (the ceremony options fetched by `challenge.passkey()` and
  the verify call, `core/src/stepup.ts` `runPasskeyStepUp`, `verifyStepUp`) goes the same way: it calls the
  raw fetch directly, so it skips the request and response adapters, the CSRF header and
  `credentials: "include"` too. What breaks for a partner with CSRF configured: a BFF that enforces the
  header refuses the step-up verify and its passkey options call, and a cross-origin BFF cookie is not
  sent (a same-origin one still travels). The bodies are the fixed snake-case ones, never the
  `mfaPasskeyOptions` / `mfaVerify` adapter output. Whether `realm.fetch` should apply `csrf` is open.
- **Error names on the transport calls keep the server's own code** (owner ruling 2026-12-02; sdk
  `4398f0a`). The nine named passkey codes
  (`PASSKEY_CODES` in `core/src/errors.ts`: `passkey_cancelled`, `passkey_aborted`,
  `passkey_origin_mismatch`, `passkey_unsupported`, `passkey_failed`, `passkey_already_registered`,
  `passkey_second_factor_only`, `passkey_sign_in_disabled`, `passkey_wrong_org`) keep their own name through
  `classifyHttpStatus` [V], as does `token_stale` on a `401`. On `realm.passkeys.signIn` (and autofill),
  `realm.mfa.verifyPasskey` and `realm.mfa.enrollPasskey` (their options and verify calls), a refusal whose
  server error code the SDK does not itself map is thrown with that server code as `RealmError.code`: on a
  realm with passkeys off `passkeys.signIn` throws `passkeys_disabled`, a stale session at first-login setup
  gets `passkey_needs_fresh_sign_in`, and the two `409` begin codes `passkey_origins_unset` and
  `passkey_not_offered` (§3.1) keep their names. Codes the SDK already maps keep their mapping, and every
  other transport call keeps its status-class classification. A matching `gates` rule wins before classification. The
  `realm.passkeys` management calls (`register`, `list`, `rename`, `remove`) read the error envelope's
  `code` first and keep every server code's own name.
- **A login-tail MFA `412` that no configured gate rule matched is a pending challenge** (owner ruling
  2026-12-02). When the `412` `mfa_required` or `mfa_registration_required` on the shared login tail
  (password, provider token, OTP, invitation accept and passkey) matches NO configured `gates` rule (no
  `gates` at all, or none for these codes), it enters the pending-MFA state instead of surfacing
  `bad_request`: the thrown `RealmError` carries the wire code (`mfa_required` or
  `mfa_registration_required`) and `realm.mfa.pending()` holds the challenge. `mfa.verify` and
  `mfa.verifyPasskey` answer an `mfa_required`; `mfa.enrollPasskey` answers an
  `mfa_registration_required` (`@realm-id/web` has no TOTP enrol call; an app's own TOTP enrol, such as the
  console's, is not covered). `mfa.enrollPasskey` takes `sessionToken` from its caller and does not read
  `pending()`. An app whose `gates` match these codes is unaffected. This is a behaviour
  change for `0.15.0` and the `@realm-id/web` changelog lists it under Changed.
- **MFA verify refuses a mismatched credential locally** (dispatcher-attributed amendment, 2026-12-02;
  implemented in sdk `b67bb16` go, `fbeeef8` ts): a `credential` sent with a `method` other than `passkey`
  is refused as `bad_request` before any call, like a `code` together with a `credential` (§16.3).

### 16.8 `@realm-id/web-bff-realmid` `0.10.0`

- The `mfaVerify` adapter sends `method`, `ceremony_id` and `credential` when present, and drops `code` when
  it is empty. **This body is built field by field** (`bff-realmid/src/index.ts:367` [V]): a missing line
  silently drops the credential, the same trap `new_password` hit. A test asserts each field reaches the wire.
- The `login` adapter adds `ceremony_id` and `credential`.
- **RealmID BFF wire, the two session-minting routes [B]** (the BFF's own shape, `api/internal/handlers`;
  not the issuer's):
  - `POST /login` body: `{"method": "passkey", "ceremony_id": "…", "credential": {…}, "tenant_id"?: "…"}`.
    The BFF field is `method`, never `grant_type`; the BFF sends `grant_type: "passkey"` to the issuer.
    `credential` reaches the issuer unchanged. `method: "passkey"` without both `ceremony_id` and
    `credential` is refused `400` locally and the issuer is not called.
  - `POST /auth/mfa/verify` body: `{"mfa_challenge_token": "…", "method": "passkey", "ceremony_id": "…",
    "credential": {…}}`, no `code` (an empty `code` is dropped). A step-up answered this way rotates the
    caller's session record (a new `session_token`, the old one evicted), as a TOTP step-up does.
  - **Success** is GoFr's envelope `{"data": {"status": "ok", "session_token": "…", "expires_at": …,
    "realm_id": "…", "user": {…}, "tenants": [ … each with `passkey_second_factor_only` when set … ],
    "recovery_codes"?: […], "passkey_reenrol_suggested"?: true}}`. **The refresh token NEVER reaches the
    browser**: the BFF keeps the issuer's refresh token in its session record, keyed by `session_token`,
    and no answer carries `refresh_token` or `access_token`.
  - **The MFA gate** travels as the ERROR envelope, not inside `data`: `412 {"error": {"code":
    "mfa_required", "message": "…", "mfa_challenge_token": "…", "tenant_id": "…", "methods": [ … ]}}`
    (the challenge token is a sibling of `code`, as the issuer sends it). For first-login enrolment
    (`mfa_registration_required`) the same error object also carries a pending `session_token`, which the
    SPA bears on `/auth/mfa/enroll/passkey/options`.
  - The three typed `…/options` routes answer `{"data": {"ceremony_id", "public_key", "expires_at",
    "mfa_challenge_token"?}}` in issuer snake_case (`public_key` byte for byte); the enrol one never
    carries a refresh token. The `web-bff-realmid` adapters below re-case them.
- **Two request adapters are not in the table below** (dispatcher-attributed amendment, 2026-12-02;
  implemented in sdk `7debb3d`, the enrol one corrected in `bf8aef8`). The `passkeyLoginOptions` request
  adapter maps `tenantId` to `tenant_id` and sends `{}` when there is none (`bff-realmid/src/index.ts:379`
  [V]). `mfaEnrollPasskeyOptions` sends `{ tenant_id }`; the pending-MFA `session_token` is the bearer
  (`index.ts:383` [V]; the core passes it as `accessToken`, `core/src/realm.ts:741,906-918` [V]).
  `tenant_id` is required on the issuer's enrol begin and the issuer never guesses it (owner ruling
  Q-W3c-1, 2026-12-01), which is why `realm.mfa.enrollPasskey` requires `tenantId` (§16.7).
- `realmidBffEndpoints` adds one path per §16.7 key. RealmID's BFF does NOT mount `PasskeyHandlers`; the
  management calls ride its `/api/` passthrough, which forwards the issuer's own paths with the platform
  token and the session's `X-User-Token`, so every path below is the ISSUER's route under `/api` and the
  answers are issuer snake_case:

  | Key | RealmID BFF path | Issuer route reached | Adapter |
  |---|---|---|---|
  | `passkeyLoginOptions` | `/auth/passkey/login/options` [B: typed route, pre-session] | `POST /auth/passkeys/login/begin` | response snake → camel |
  | `mfaPasskeyOptions` | `/auth/mfa/passkey/options` [B: typed route, pre-session] | `POST /auth/mfa/passkey/begin` | request `challengeToken` → `mfa_challenge_token`; response snake → camel |
  | `mfaEnrollPasskeyOptions` | `/auth/mfa/enroll/passkey/options` [B: typed route beside `/auth/mfa/enroll`, §16.4] | `POST /auth/mfa/enroll/passkey/begin` | request `tenantId` → `tenant_id` (required); response snake → camel, `mfa_challenge_token` → `challengeToken` |
  | `passkeyRegisterOptions` | `/api/auth/passkeys/register/begin` | `POST /auth/passkeys/register/begin` | response snake → camel |
  | `passkeyRegisterFinish` | `/api/auth/passkeys/register/finish` | `POST /auth/passkeys/register/finish` | request `ceremonyId` → `ceremony_id`; response Passkey snake → camel |
  | `passkeyList` | `/api/auth/mfa/authenticators` | `GET /auth/mfa/authenticators` (there is NO `GET /auth/passkeys`) | keep `type == "passkey"` entries, each snake → camel, wrapped as `{passkeys}` |
  | `passkeyItem` | `/api/auth/passkeys` (`/{id}`) | `PATCH` / `DELETE /auth/passkeys/{id}` | response Passkey snake → camel |

  The adapters re-case only the RealmID envelope fields; `publicKey` / `credential` stay byte for byte
  (§16.5 casing rule). The three typed routes are [B] (swagger `0.71.0` does not describe BFF paths;
  confirmed when the BFF routes are written); the passthrough rows are the issuer's routes, confirmed in
  §16.2. A test asserts each key's path and each adapter's field mapping (`SPEC16_8_fields`).

### 16.9 `@realm-id/web-react` `0.7.0`

- `useDeviceApproval` (§15.9): in `needs_mfa`, `mfa.passkey?: () => Promise<void>`, present only when the
  challenge's `passkey` is. It verifies, adopts and retries approve once, as `submit(code)` does. A
  cancelled or aborted ceremony (`passkey_cancelled`, `passkey_aborted`) keeps the state at `needs_mfa`
  and adds no error line (below).
- **`<DeviceApproval/>` passkey screen** (dispatcher-attributed amendment, 2026-12-02; implemented in sdk
  `a30aa08`). `mfa.passkey` exists only when the challenge carries `passkey`
  (`useDeviceApproval.ts:173-176` [V]). When it is set the component shows the passkey screen first:
  the note "Use your passkey to approve this device.", a primary "Use a passkey", a secondary "Cancel"
  and a "Use a code instead" link. The code form stays hidden until that link is clicked
  (`DeviceApproval.tsx:232-242` [V]). A failed ceremony shows "That passkey didn't work. Try again, or
  use a code instead." (`useDeviceApproval.ts:175` [V]). After a cancelled or aborted passkey prompt
  (`passkey_cancelled`, `passkey_aborted`) the state stays `needs_mfa`, the component shows the note
  "Cancelled. Try again or use a code." in place of any earlier "didn't work" line, and keeps both "Use a
  passkey" and "Use a code instead" (owner, 2026-12-06; shipped in web-react `0.7.2`); a later successful
  attempt clears it. The passkey copy (title, body, button, link, cancelled note) is accepted: owner
  2026-12-03 accepted it in `ui/docs/passkeys-screens.md` § 7, and the owner ruled 2026-12-06 that the
  sdk shows it. The full text is in `docs/device-approval-component.md` §4.7.
- New `usePasskeyAutofill(realm, { onSignedIn })` mounts `realm.passkeys.autofill` and calls `stop()` on
  unmount. It mounts nothing when `conditional` is false.

### 16.10 `@realm-id/web-admin` `0.31.0`: realm settings and the member passkey removal (confirmed against swagger `0.71.0`)

**Amendment 2026-11-29 (owner UX Q7, ADR-126 D5).** `platforms.passkeyAuthenticatorModels(id)` → `GET
/platforms/{id}/passkeys/authenticator-models` → `{ listVersion, models: [{ aaguid, name }] }` (wire
`list_version`), sorted by name, for the approved-authenticators picker; raw AAGUID entry in
`aaguid_allow_list` stays accepted. web-admin ONLY: like the other `/platforms/{id}/passkeys/*` admin
reads in this section it is not added to go/ts/java (a partner server has no picker). Member removal
(`tenants.users.revokePasskeys`) is org-local (O-7): it removes the member's passkeys for that org and
reports `revoked` / `sessionsRevoked`, `0` when there were none.

- **`tenants.users.revokePasskeys(tenantId, userId)`** → `{ revoked, sessionsRevoked }`
  (`POST /tenants/{tid}/users/{uid}/passkeys/revoke`, `users:manage` in the tenant, else `403
  forbidden`; §16.3; ADR-126 P4, ruled 2026-11-30).
  Org-local removal (O-7), no fresh-MFA gate, `404 user_not_found` for a
  row outside the tenant. A console shows it only to a caller holding `users:manage`, beside
  `sessions.revokeUser`, and says the difference: signing out ends passkey sessions and keeps the
  passkeys; this removes them.
- `RealmConfig` gains `passkeys: { enabled?: boolean | null; rp_id?: string; attestation?: "none" | "required";
  aaguid_allow_list?: string[] }` (swagger `PasskeysConfig`; a partial object patches only the keys it
  names; `enabled` null or absent = ON), written through the existing `platforms.updateConfig`
  (`PATCH /platforms/{id}/config`).
  - **Off switch** (R3): `enabled` defaults to on. Off refuses every passkey sign-in, MFA answer and
    registration (`403 passkeys_disabled`); existing credentials are kept and work again when switched back.
  - **RP ID** (Q3): chosen ONLY from `platforms.passkeyRpCandidates(id)` (`GET
    /platforms/{id}/passkeys/rp-id-candidates` → `{candidates: [{rp_id, source}]}`, `source` one of
    `domain_mapping` | `hosted_subdomain` | `hosted_apex`; an org's ADR-094 domain grant is never a
    candidate). Free text is refused `400 passkey_rp_id_not_proven`. Unset = passkeys inert, and every
    ceremony answers `409 passkey_rp_id_unset`.
  - **Changing a set RP ID** answers `409 passkey_rp_id_orphans` with `details.orphan_count` = N (wire
    `error.orphan_count`, a sibling of `code`), the active passkeys it would orphan. The caller re-sends the
    same write with `?confirm_orphans=N` (a non-negative integer QUERY parameter, never a header, as
    `confirm_lockout` is in §3.1). A count that changed since is refused again with the new number. The
    swagger defines no "could not count" value here (corrected 2026-11-28: the earlier `-1` reading is
    withdrawn; the count is taken under the realm-row lock). Setting a first RP ID orphans nothing.
  - **Emptying the RP ID** is allowed (no candidate check) and is an RP ID change like any other: with
    passkeys registered it answers the same `409 passkey_rp_id_orphans` until re-sent with
    `?confirm_orphans=N`. To pause passkeys without orphaning anything, set `enabled: false` instead.
  - **Attestation** (Q5): `"none"` (default, any authenticator) or `"required"`, optionally with an AAGUID
    allow-list. **The list applies only when attestation is `required`; under `none` it is stored but
    ignored** (an unattested AAGUID is self-reported and proves nothing), so a console must not present it
    as active under `none`. A policy change never touches existing credentials.
- **Related origins, the READ:** `platforms.relatedOrigins(id)` (`GET
  /platforms/{id}/passkeys/related-origins` → `RelatedOriginsResponse`, the same auth as the PUT: platform
  owner or `platform:config`) [W]. It returns the SAVED list, each origin's current
  status, and `well_known_json`, with NO side effect: it fetches nothing from the partner's site, unlike
  `checkRelatedOrigins`. This is what a settings screen loads on open; it must never call the check on
  load (an audited outbound fetch). **An unset RP ID still answers `200`, with `origins: []` and
  `well_known_json` absent or null, never `409`** [W] (there is no `https://<rp_id>/` to host a file at);
  a console then asks the owner to set a passkey domain first. So the decoded `wellKnownJson` is optional.
  The PUT and the check keep `409 passkey_rp_id_unset`.
- **Related origins (the domain-move bridge):** `platforms.setRelatedOrigins(id, origins)` (`PUT
  /platforms/{id}/passkeys/related-origins`) returns each origin with its status `pending | served |
  not_served` and `well_known_json`, the exact `{"origins": [...]}` the partner hosts at
  `https://<rp_id>/.well-known/webauthn`; `platforms.checkRelatedOrigins(id)` (`POST …/related-origins/check`)
  asks the ISSUER to fetch that file (server-side: a browser fetch to the partner's domain is blocked by
  CORS). Only `served` origins are accepted. Each origin must be `https://` with no path, its host must
  EQUAL a proven candidate host (not a subdomain of one: with only `example.com` mapped,
  `https://app.example.com` is refused), its host must not be the RP ID nor under it, and the list stays
  within 5 distinct registrable labels (`400
  passkey_related_origin_not_proven`, corrected from `related_origin_not_proven`). Each `RelatedOrigin` is
  `{origin, status, checked_at?, failure?}`. Browser support is partial (ADR-126 D7: Chromium 128+, Safari
  18+ per web.dev only, not Firefox), so on a related origin a client offers the passkey sign-in ONLY when
  `passkeySupport().relatedOrigins === true`; `false` and `undefined` (unknown) both hide it (ADR-126 D7:
  "when it is not `true` on a related origin, hides the passkey sign-in"). On the RP ID's own site every
  supporting browser works and the flag is not consulted.
- `MfaClient.listAuthenticators` returns the widened `Authenticator` of §16.11.

### 16.11 The authenticator list: a passkey entry (confirmed against swagger `Passkey`)

**Amendment 2026-11-29.** The entry gains REQUIRED `sign_in` (ts/web `signIn`, Go `SignIn bool`, java
`signIn()`): whether this passkey can sign its person in on its own right now (false when orphaned,
passkeys off, the realm's password sign-in off, or its org domain-SSO); display only. The list holds
only the passkeys of the membership the access token names (ADR-126 O-4). `authenticator_name` now comes
from the issuer's built-in model list (ADR-126 D5).

`GET /auth/mfa/authenticators` keeps its shape (`{authenticators, backup_codes_remaining}`, today
`Authenticator{type, confirmed, created_at, confirmed_at}`, `go/mfa_recovery.go:11-24` [V]) and gains
entries with `type: "passkey"`, shaped as the swagger's `Passkey` and told apart by `type`. A passkey entry
has NO `confirmed` flag (§16.6). Swagger-required on a passkey entry: `type, id, name, created_at,
backup_eligible, backup_state, transports, state, rp_id`. It never carries the public key or credential id.

| Wire | Go | Meaning |
|---|---|---|
| `id` (uuid) | `ID` | The passkey's id, for rename and remove. |
| `name` | `Name` | The person's name for it (default: the authenticator's name, else `Passkey`; ≤ 120). |
| `aaguid` (uuid, nullable) | `AAGUID` | The authenticator model id. |
| `authenticator_name` | `AuthenticatorName` | FIDO-metadata name, else the issuer's small map, else `Passkey`. Display only. |
| `created_at` (`integer` int64, unix seconds) | `CreatedAt int64` (ts `createdAt: number`, java `long`) | When it was registered. The SAME encoding as the TOTP entry's `created_at` (swagger `Passkey.created_at`). |
| `last_used_at` (`integer` int64, unix seconds; ABSENT when never used, not nullable) | `LastUsedAt int64` with `omitempty`, `0` = never used (ts `lastUsedAt?: number`, java `Long`, `null` = absent) | Last sign-in or MFA answer. Absent = never used; the issuer never sends `null`. |
| `backup_eligible` | `BackupEligible` | The authenticator can sync it. |
| `backup_state` | `BackupState` | It IS synced ("Synced" vs "This device only"). |
| `transports` | `Transports` | As the authenticator reported them (never null). |
| `state` | `State` | `"active"` or `"orphaned"` (§16.13). An orphaned passkey is listed but cannot be used. |
| `rp_id` | `RPID` | The RP ID it was registered under, so an orphaned row can say which site it was made for. |
| `recovery_codes` | `RecoveryCodes` | On the `register/finish` answer only (F4), never in the list. |

**One decoder reads every entry, then the SDK splits on `type`.** Every timestamp in the list is unix
seconds: the TOTP entry's `created_at` / `confirmed_at` (`issuer/internal/httpapi/mfa_self.go:491`,
`CreatedAt: enr.CreatedAt.Unix()` [V]; swagger `0.71.0` now documents them as int64, correcting the
earlier `date-time`) and the passkey entry's `created_at` / `last_used_at` (swagger `Passkey`, ADR-126
D3). So no entry can break the decode of another, and no per-entry `json.RawMessage` is needed. The Go
`Authenticator` (`go/mfa_recovery.go:11-24` [V]) gains the passkey fields of the table above, all
optional (`omitempty`), and `AuthenticatorList` gains a convenience `Passkeys() []Passkey` that returns
the `type == "passkey"` entries; a TOTP entry leaves the passkey fields empty.
**The decode note that DOES matter:** code that reads `confirmed` alone misjudges a passkey entry,
which has no `confirmed` flag. Device approval's `hasConfirmed` (`go/device_handlers.go:689-699` [V])
is one such reader; §16.6 changes it. Any partner code testing `a.Confirmed` to mean "has a second
factor" needs the same change. Test `SPEC16_11_mixed_list`.

**The ts / web-admin `Authenticator` type** (dispatcher-attributed amendment, 2026-12-02; implemented in
sdk `06cd5be` for web-admin, `web/packages/admin/src/types.ts`, and `fbeeef8` for ts, `ts/src/auth.ts`): the
passkey-only fields are optional, and `confirmed` and `confirmed_at` became optional too in BOTH, because a
passkey entry has no `confirmed` flag. Code that reads `a.confirmed` as a boolean now sees `undefined` on a
passkey entry. This is listed under Breaking in the ts and web-admin changelogs (web-admin `0.31.0`,
`web/packages/admin/CHANGELOG.md:13` [V]). **Go is different on purpose:** `Authenticator` keeps the
non-pointer `Confirmed bool` and `ConfirmedAt int64`, so an absent field decodes as `false` / `0`. That is
safe because "confirmed" is derived as `confirmed` OR (`type == "passkey"` AND `state == "active"`), never
from `Confirmed` alone (the decode note above).

`Passkey` (the §16.3 return type) is this entry. `Me.Passkeys.List` returns only `type == "passkey"`
entries.

### 16.12 Per-org second-factor-only: domain-SSO orgs (R7, as the SDK sees it)

In a domain-SSO org a passkey is only a second factor: the org's IdP is the authority, so removing someone
there must end their access. Everywhere else it signs in alone (its own org only, §16.1, and only while
the realm's password sign-in is on). **The rule is per org and the issuer decides it; the SDK never
computes it** (it has no domain-SSO knowledge). It applies to every member of such an org however they
joined (R7, "whole org", owner-confirmed 2026-11-28). An org counts when it holds an `active` OR
`suspended` ADR-094 grant, whatever its sign-up mode; an org's own tenant identity provider alone does
NOT count (ADR-126 D1.7, owner rulings O-5 (c) and O-1 (a), 2026-11-29).

What a client receives (rewritten 2026-11-29; the login-time refusal and the hide-when-known rule were
RULED by the owner on 2026-11-29, second round, R7):
- **Hidden where the org is already known.** When a sign-in page is pinned to an org and that org is
  domain-SSO, discovery for that page answers `passkey.sign_in: false` and `credentialMethods` omits
  `"passkey"`, so §16.1's rule already hides the passkey button and autofill there; the MFA prompt still
  offers the passkey after the org's own sign-in (ADR-126 D8). Hiding is a courtesy, and the refusal below
  is the guard: a stale page, a partner's own UI or a direct call still reaches `POST /auth/login`.
- **A passkey from ANOTHER org on a pinned page** gets `403 passkey_wrong_org`, never this section's
  `403`, because the wrong-org check runs first and its answer names no org (§3.1, ADR-126 D1.7). An SDK
  never fills in an org from the credential or from an earlier answer.
- **The login itself is refused:** a passkey belongs to one org, so when that org is domain-SSO,
  `POST /auth/login` `grant_type: passkey` answers `403 passkey_second_factor_only` with
  `details.tenant_id` (wire `error.tenant_id`) AFTER the assertion verified, and creates no session. The
  SDK raises the typed error (§3.1). The client offers "sign in with your organization's account" and
  then the passkey at that org's MFA step. (Superseded: the 2026-11-28 "flag, not refusal" login answer.)
- **An existing passkey session** whose org gains a grant after sign-in: `POST /auth/token` for it (a
  refresh, the R44 tail) answers the same typed `403`; `GET /me` flags the membership
  `passkey_second_factor_only: true` (ABSENT = false, like `outside_session_confinement`). §4.1.6 applies:
  the session is handed back and the mint is refused. The same membership flag and a mint `403
  passkey_sign_in_disabled` follow the realm turning password sign-in off.
- **Device approval** from a passkey session into a flagged org answers the same `403` (ADR-126 D1.4a).
- **As a second factor R7 does not apply:** after the person signs in with the org's IdP, that org's MFA
  challenge may list `passkey`, and the passkey answers it.
- Every OTHER org answers `403 login_confined_to_tenant` (existing code): a passkey session is confined to
  the org its passkey belongs to.
- Re-evaluated at every mint (ADR-126 O-3): an org gaining a grant stops an existing passkey session
  minting into it at its next mint.
- A client never retries the `403` with the same credential (it is single-use) and never falls back to
  another org on its own.

### 16.13 Domain move: orphaned passkeys and the re-enrol signal

Changing a realm's RP ID orphans the passkeys made for the old one (§16.10). They stay listed with `state:
"orphaned"` and are unusable; switching back to the old RP ID makes them active again. Passkeys bridged
through a `served` related origin stay active.

**The re-enrol signal is the issuer's, not a client guess:** `passkey_reenrol_suggested: true` on `GET
/me`, `LoginResponse` and `MFAVerifyResponse` (swagger `0.71.0`; absent = false) when, among the person's
OWN passkeys (ADR-126 D1.9), at least one is orphaned and none is active, and the realm has passkeys on and
an RP ID set. It clears once they register a new passkey or remove
the orphaned ones. `realm.passkeys.reenrolSuggested()` returns that flag; against an issuer that does not
send it, it falls back to `list()` (an orphaned entry and no active one) — it never reads a missing flag
as `false`. A client shows the prompt after sign-in only when the flag is true, passkeys are on, and the
browser supports WebAuthn.

### 16.14 A browser without WebAuthn

`passkeySupport().webauthn === false` (an old browser, an insecure context, or an embedding iframe without
`allow="publickey-credentials-get; publickey-credentials-create"`) means:
- **No passkey sign-in is offered** (hide it; never show it disabled), and `challenge.passkey` is never
  attached, so the step-up prompt offers codes only.
- `realm.passkeys.register`, `signIn` and `verifyPasskey` refuse locally with `passkey_unsupported` and
  make NO network call (no ceremony is minted).
- `list`, `rename` and `remove` still work: managing passkeys needs no WebAuthn.
- On a related origin, the sign-in is offered only when `relatedOrigins === true` (§16.10, ADR-126 D7);
  `false` or `undefined` hides it. A ceremony that still fails there with `SecurityError` maps to
  `passkey_origin_mismatch`, and the copy names the RP ID.

### 16.15 Cite as

`SPEC16_wire` (fake issuer from the real handler shapes), `SPEC16_3_passkey_login`, `SPEC16_3_mfa_credential`
(credential replaces code; both set refused locally), `SPEC16_4_opt_in_routes`, `SPEC16_5_user_token`
(every handler sends `X-User-Token`), `SPEC16_6_totp_fallback`, `SPEC16_7_errors` (each DOMException),
`SPEC16_7_stepup_bytes` (a string answer sends byte-identical bodies), `SPEC16_7_single_ceremony`,
`SPEC16_8_fields`, `SPEC16_11_authenticator`, `SPEC16_12_second_factor_only`, `SPEC16_13_reenrol`,
`SPEC16_14_unsupported`, `SPEC16_3_enrol_passkey` (enrol begin → verify with a registration response,
`recovery_codes` decoded), `SPEC16_3_revoke_passkeys` (admin removal, both counts decoded),
`SPEC16_6_has_confirmed_passkey`, `SPEC16_11_mixed_list` (one list holding a TOTP entry and two passkey
entries, all timestamps unix seconds, one passkey with `last_used_at` ABSENT: decoded by one decoder,
the absent field read as "never used", `Passkeys()` returns exactly the two), `SPEC16_12_flag_not_refusal`
(login answers the flagged list; the `403` comes from the mint), `SPEC16_3_delete_fresh_sign_in` (DELETE's
`409 passkey_needs_fresh_sign_in` surfaces as that code, not as a step-up), `SPEC16_7_enrol_passkey`
(`realm.mfa.enrollPasskey`: options with the session bearer, create, verify with the registration
response, `recoveryCodes` returned, session not written), `SPEC16_10_related_origins_read` (the GET
decodes `RelatedOriginsResponse` and calls no check).

### 16.16 Open issuer items found in the 2026-11-28 reconcile (the swagger wins on the wire once fixed)

Swagger `0.71.0` already fixed the items an earlier draft listed here (the R7 predicate wording, the
device-approve `403 passkey_second_factor_only`, the TOTP list timestamps as int64, the enrol begin's
`412`, and the `429` on all three begin routes); they are folded into §16.2-§16.12 and not repeated. The
Go placement of `RevokePasskeys` is checked (`TenantsClient.Users *UsersClient`, `go/tenants.go:180`
[V]). **Nothing is open today.** The two items the previous draft listed are closed: the F1 window has
no undefined value (the config PATCH stores only 60..86400, §16.1), and the ruled additions (the
related-origins GET, §16.10; the enrol-scoped verify's `400 passkey_verification_failed` and `409
passkey_needs_fresh_sign_in`, §16.3; ADR-126 O-8, §16.1) are in ADR-126 and swagger `0.71.0` and marked
`[W]`. A new disagreement found later is listed here.

## 17. Customer workload links and sign-in (ADR-057 § Amendment 2026-12-23) (ADDED 2026-12-23; SDK calls built, NOT BUILT in the issuer, UNRELEASED)

**Contract:** issuer ADR-057 § Amendment 2026-12-23 (C1 to C11) and `issuer/docs/swagger.yaml`. Where this
section and the swagger disagree, the swagger wins and this section is fixed. Release 1 covers Google Cloud and
GitHub Actions only.

**What it is for.** A platform's customer links its own cloud workload to a service account in its own
organization. Example: Acme is a customer of an observability platform. Acme's service on Cloud Run hands its
Google identity token and its link id to the platform's backend. The backend exchanges them for a short-lived
token of Acme's service account. Nobody stores a key.

**Words.** A *link* is a federation binding with `target.kind = "service_account"`. A *link id* is the `id` its
creation returned; on the wire it is `binding_id`. An *organization* is a tenant.

**Not in this section:** the ready-made setup screen, its browser calls and its server handlers. They get their
own section.

### 17.1 `target` on the binding types

`FederationBinding` (read) and `FederationBindingCreate` (write) gain `target`.

| Field (wire) | Type | Rule |
|---|---|---|
| `target.kind` | `platform` \| `platform_mgmt` \| `service_account` | required when `target` is sent |
| `target.tenant_id` | uuid | required for `service_account`, else not allowed: the organization the account belongs to |
| `target.user_id` | uuid | required for `service_account`, else not allowed: the service account |

- Absent on create means what it means today: `platform`, or `platform_mgmt` when `mapped_role` is
  `platform_mgmt_api`. The SDK sends no `target` when the caller gave none.
- `mapped_role` is ignored for a `service_account` target: the account's own current role governs.
- The SDK does not check the shape. The issuer answers `400 invalid_target`.

```go
type FederationBindingTarget struct {
	Kind     string `json:"kind"`
	TenantID string `json:"tenant_id,omitempty"`
	UserID   string `json:"user_id,omitempty"`
}
// Kind values.
const (
	FederationTargetPlatform       = "platform"
	FederationTargetPlatformMgmt   = "platform_mgmt"
	FederationTargetServiceAccount = "service_account"
)
// FederationBinding and FederationBindingCreate both gain:
//	Target *FederationBindingTarget `json:"target,omitempty"`
```

```ts
export type FederationTargetKind = "platform" | "platform_mgmt" | "service_account";
// read: the wire row as it is, like the other fields of FederationBinding
export interface FederationBindingTarget { kind: FederationTargetKind; tenant_id?: string; user_id?: string }
// write: camelCase, like matchClaims
export interface FederationBindingTargetInput { kind: FederationTargetKind; tenantId?: string; userId?: string }
// FederationBinding       gains  target?: FederationBindingTarget
// FederationBindingCreate gains  target?: FederationBindingTargetInput
```

```java
public record FederationBindingTarget(
        String kind,
        @JsonProperty("tenant_id") @JsonAlias("tenantId") String tenantId,
        @JsonProperty("user_id") @JsonAlias("userId") String userId) {
    public static FederationBindingTarget serviceAccount(String tenantId, String userId);
}
// FederationBinding       gains the LAST component  FederationBindingTarget target
// FederationBindingCreate gains the LAST component  FederationBindingTarget target;
//   the four-argument constructor and of(issuer, matchClaims) stay and mean "no target"
```

`federationBindings.create` is unchanged otherwise. For a `service_account` target it is called with the
organization's person as the actor (§14.10) and needs that person's fresh authenticator code: the
`412 mfa_required` arrives as for every binding today, and `mfaChallenge()` (§3.2) reads it. `409
binding_exists` means this organization already has an active link with these claims. It never tells the caller
about another organization's link.

### 17.2 An organization's own links: `realm.tenants.federationBindings.*`

| Call | Wire |
|---|---|
| `list(tenantId, opts?)` | `GET /tenants/{id}/federation-bindings` |
| `revoke(tenantId, bindingId)` | `DELETE /tenants/{id}/federation-bindings/{bid}` |

| Language | Signatures |
|---|---|
| go | `func (c *TenantFederationBindingsClient) List(ctx ctxpkg.Context, tenantID string) *Paginated[FederationBinding]` |
| go | `func (c *TenantFederationBindingsClient) Revoke(ctx ctxpkg.Context, tenantID, bindingID string) (*FederationBindingRevokeResult, error)` |
| ts | `list(tenantId: string, opts?: PageOpts): Paginated<FederationBinding>` |
| ts | `revoke(tenantId: string, bindingId: string): Promise<FederationBindingRevokeResult>` |
| java | `public Paginated<FederationBinding> list(String tenantId)` |
| java | `public FederationBindingRevokeResult revoke(String tenantId, String bindingId)` |

Reached as go `realm.Tenants.FederationBindings`, ts `realm.tenants.federationBindings`, java
`realm.tenants().federationBindings()`. In ts and java the class is `TenantFederationBindingsClient` too.

- **An actor is required.** Both calls carry the person in `X-User-Token` (§14.10). Without one the answer is
  `403 actor_required`.
- **`list`** returns the pager (§7), oldest first, active and revoked links. The answer has no `total`.
  No code is asked for.
- **`revoke`** needs a signed-in person and a fresh code for this exact request. The first call answers
  `412 mfa_required`; the caller verifies, takes the new token and repeats the call. An approval given for the
  platform-level route does not fit this one. The SDK does not run that loop itself, as for
  `federationBindings.revoke` today.
- After a revoke the next exchange with that id is refused. Tokens already given out last until they expire.
- **The platform-level calls change meaning, not shape.** `federationBindings.list` and its `total` leave
  `service_account` bindings out. `federationBindings.revoke` answers `404 binding_not_found` for one.
- There is no organization-level `create`: a link is created with `federationBindings.create` (§17.1).

### 17.3 The platform setting `federation_bindings.managed_by`

Who in an organization may create, list and revoke that organization's links. One value governs all three.

| Value | Who |
|---|---|
| `owner` (default; an unset realm reads this) | the organization's owner |
| `owner_and_admins` | also a member whose role grants `service_accounts:manage`. He may link only to a service account whose role confers no authority; otherwise `403 role_owner_only` |

- **Read and written through the existing config calls** (§6.5). go and java use the generic maps:
  `ConfigPatch{"federation_bindings": map[string]any{"managed_by": "owner_and_admins"}}` and
  `Map.of("federation_bindings", Map.of("managed_by", "owner_and_admins"))`. ts `realm.config.update` is generic too.
- **Typed on `@realm-id/web-admin`:** `RealmConfigPatch.federation_bindings?: { managed_by: "owner" | "owner_and_admins" }`.
  `RealmConfigView` carries the same key as optional, because an older issuer does not send it.
- Only the platform's OWNER, signed in as a person, may change it, in either direction. Anyone else gets
  `403 forbidden` (`403 not_available_to_api_keys` for a key) and nothing in the PATCH is written.
- A wrong value is `400 invalid_config_value`. `null` and `""` are wrong values, not a reset.
- Going back to `owner` leaves every existing link working.
- The SDK never reads the setting to decide anything. A screen learns who may manage links from the refusal
  code (§17.6), not from the setting.

### 17.4 `auth.workloadLogin`: the exchange

Modelled on `serviceAccountOtpLogin` (§X.4b): ONE call, no `/auth/login`, the same split-realm path.

```go
type WorkloadLoginRequest struct {
	SubjectToken string // the workload's identity token (OIDC JWT). Required.
	BindingID    string // the link id. Required.
	OnBehalfOfIP string // optional: the workload's IP, sent as X-On-Behalf-Of-IP
}

func (a *AuthClient) WorkloadLogin(ctx ctxpkg.Context, req WorkloadLoginRequest) (*MintResult, error)
```

```ts
workloadLogin(req: {
  subjectToken: string;
  bindingId: string;
  onBehalfOfIp?: string;
}): Promise<WorkloadLoginResponse>;

export type WorkloadLoginResponse = Omit<TokenResponse, "refreshToken" | "refreshExp" | "tenantId" | "role">;
```

```java
public TokenResponse workloadLogin(WorkloadLoginRequest req)

public record WorkloadLoginRequest(String subjectToken, String bindingId, String onBehalfOfIp) {
    public static WorkloadLoginRequest of(String subjectToken, String bindingId);
    // toString() never prints subjectToken
}
```

**Wire.** `POST /auth/token`, or `POST /auth/token/partial` on a split realm, finished locally like every split
mint (§14.2, §14.3). The platform token rides in `Authorization`. No `X-User-Token` is needed: there is no
actor yet.

```text
{
  "grant_type":         "urn:ietf:params:oauth:grant-type:token-exchange",
  "subject_token":      "<identity token>",
  "subject_token_type": "urn:ietf:params:oauth:token-type:jwt",
  "binding_id":         "<link id>",
  "platform_id":        "<the handle's RealmID>"
}
```

**Rules (MUST, all three languages).**

1. **An empty or absent link id is refused BEFORE anything is sent,** the platform token's own mint included:
   `bad_request`, HTTP status `400`, `details.server_code = "missing_binding_id"` (go `RealmError.Details`, ts
   `details`, java `getDetails()`). Only the SDK raises this code. The issuer never does: without an id it
   searches, and on a platform's realm answers a plain `401 unauthorized` that names no cause.
2. **An empty or absent subject token is refused the same way,** with `missing_subject_token`, the code the issuer
   gives it. The link id is checked first.
3. **`platform_id` is always sent,** set to the handle's realm, as the platform-token manager does (§4.0.1).
4. **No organization is sent, and there is no parameter for one.** The organization comes from the link.
5. **Sent exactly once.** Both routes are on the never-resent list (§4.0 rule 4b). The §4.0.1 replay retry does
   NOT apply: it re-fetches the token from a credential source, and here the caller holds the token.
   `409 assertion_replayed` reaches the caller.
6. **The identity token and the minted token are never logged,** and never appear in an error.
7. **A failure to get the platform token is told apart from a refused identity token.** When the handle's own
   platform-token mint fails with `unauthorized` and no `details.server_code`, the SDK sets
   `details.server_code = "platform_token_unavailable"` on that error. Only the SDK raises this code. Example: a
   platform whose own backend signs in without a key (§4.0.1), and whose binding was revoked. The issuer refuses
   that mint with the same bare `unauthorized` it gives a bad identity token of a customer.

**The answer.** `access_token`, `expires_in` and `subject_type`. There is no refresh token (ADR-089): the workload
fetches a new identity token and exchanges again. `tenant_id` and `role` are absent for a `service` subject, so
`MintResult.TenantID` / `Role` are empty and java's are null; the ts type leaves them out. Read the
organization from the `tenant_id` claim of the token.

**`subject_type`.** `service` for a link. The method also accepts the id of the platform's own bindings, because
the issuer does: a `platform` binding answers `subject_type: "platform"`, and on a split realm `400
platform_grant_not_partial`. A backend that hands the result to a caller MUST refuse anything but `service`.

**What to do with each refusal.** Read `details.server_code` BEFORE `code`. An unregistered code lands on the
generic code of its HTTP status (§3.3), so `code = unauthorized` alone does not say whose token was refused. In the
table, † marks a code that arrives that way: `code` is `unauthorized` for a `401`, `conflict` for a `409`,
`server_error` for a `503`, and the name shown is in `details.server_code`. The others arrive on `code`.

| Answer | Identity token used up? | Meaning for the caller |
|---|---|---|
| `401 binding_refused` | yes | The link cannot be used. One answer for every reason (§17.6). |
| `401 unauthorized` with no `details.server_code` | possibly | The identity token itself is refused: unknown issuer, signature, expiry, audience, age. |
| `401 binding_requires_repository_ids` † | yes | A GitHub link pins the repository name only. Create a link with the numeric ids. |
| `409 assertion_replayed` | it already was | Fetch a new identity token, at least one second later. |
| `401 invalid_bearer` †, `platform_bearer_required` †, `bff_bearer_invalid_tenant` †; `403 user_suspended`, `tenant_disabled` | no | The PLATFORM's own token, account or organization. Not the workload's fault; do not tell it to sign in again. |
| `unauthorized` with any other `details.server_code`, such as `invalid_credentials` or `platform_token_unavailable` (rule 7) | no | The platform could not get its own token, for example because its API key was revoked. Same as the row above. |
| `409 split_signing_required` †, `realm_not_split` † | yes | The handle's `split` option does not match the realm. |
| `410 realm_suspended` | yes | The platform is suspended. |
| `503 store_unavailable` † | possibly | RealmID could not read its data. Retry with a new identity token. |

### 17.5 Giving a linked service account a powerful role

A link uses the account's CURRENT role, so a new role reaches every linked workload. When the target of
`tenants.updateUserRole` (§6.3) is a service account with active links, and the new role confers authority (any
permission whose action is not `read`), the issuer answers `409 service_account_has_links`, writes nothing, and
puts the number in `active_links` (`details.active_links`, §3.2). Repeating the call with the confirmation sends
`?confirm_links=true` and writes the role. The links stay.

| Language | Signature |
|---|---|
| go | `func (c *TenantsClient) UpdateUserRoleWithOptions(ctx ctxpkg.Context, tenantID, userID, role string, opts UpdateUserRoleOptions) (*UpdateUserRoleResult, error)` with `UpdateUserRoleOptions{ConfirmLinks bool}` |
| ts | `updateUserRole(tenantId: string, userId: string, role: string, opts?: { confirmLinks?: boolean }): Promise<UpdateUserRoleResult>` |
| java | `public UpdateUserRoleResult updateUserRole(String tenantId, String userId, String role, boolean confirmLinks)` |

The existing calls stay and never confirm. `false` or absent sends no query. The SDK never confirms by itself:
a person must see the number first. A count the issuer could not take is `503 store_unavailable`, confirmed or not.

### 17.6 Codes

Four codes are new to the wire. All four are REGISTERED in go, ts and java in the release that carries this
section, so each lands on `code` and never in `details.server_code`. No existing branch breaks.

| Code | HTTP | go | java | Raised by | Meaning / remedy |
|---|---|---|---|---|---|
| `binding_refused` | 401 | `ErrCodeBindingRefused` | `BINDING_REFUSED` | `auth.workloadLogin` | One answer when the id is unknown or badly formed, the link is revoked or on another platform, the identity token does not match it, or the account or its organization is gone or suspended. It never says which. Check them in that order. |
| `binding_owner_only` | 403 | `ErrCodeBindingOwnerOnly` | `BINDING_OWNER_ONLY` | `federationBindings.create` (service account), `tenants.federationBindings.*` | On this platform only the organization's owner may manage its links. |
| `binding_managers_only` | 403 | `ErrCodeBindingManagersOnly` | `BINDING_MANAGERS_ONLY` | same | Only the owner, or a member whose role grants `service_accounts:manage`. |
| `service_account_has_links` | 409 | `ErrCodeServiceAccountHasLinks` | `SERVICE_ACCOUNT_HAS_LINKS` | `tenants.updateUserRole` | §17.5. |

Codes these calls also answer keep their present place. `role_owner_only`, `binding_exists`, `binding_not_found`,
`tenant_not_found`, `invalid_target`, `not_available_to_api_keys` and `store_unavailable` stay unregistered and
arrive in `details.server_code` (§3.3). `service_account_not_found` and `assertion_replayed` are registered already.
`404 tenant_not_found` on §17.2 is one answer for "no such organization" and "the person belongs to another one".

### 17.7 Tests each SDK MUST carry (red first), and cite as

| Name | Proves |
|---|---|
| `SPEC17_1_target` | create sends `target` in wire spelling, and no `target` key when none was given; a listed row decodes it and re-encodes it |
| `SPEC17_2_org_links` | both paths; the list returns a pager and reads `has_more`; the actor rides in `X-User-Token`; a `412` keeps its challenge |
| `SPEC17_4_missing_link_id` | empty id: `bad_request` + `missing_binding_id`, and the fake server saw ZERO requests, the platform mint included |
| `SPEC17_4_exchange` | the exact body above, sent to `/auth/token`; no `tenant_id`; no `X-User-Token` added by the method |
| `SPEC17_4_split` | a split handle calls `/auth/token/partial` and returns a finished token that verifies |
| `SPEC17_4_once` | `401 invalid_bearer`, a code-less `401`, `401 binding_refused` and `409 assertion_replayed` each reach the server once and reach the caller unchanged |
| `SPEC17_4_whose_fault` | `invalid_bearer`, `platform_bearer_required`, `bff_bearer_invalid_tenant`, `binding_requires_repository_ids` and a platform key refused as `invalid_credentials` each arrive as `unauthorized` with that name in `details.server_code`; a bare `unauthorized` from the platform-token mint gets `platform_token_unavailable`; a bare `unauthorized` from the exchange has no `server_code` |
| `SPEC17_5_confirm_links` | `409` carries `active_links`; the query is sent only when confirmed |
| `SPEC17_6_codes` | the four codes land on `code` (with `scripts/taxonomy-parity.py`) |

The fake server copies the issuer's shape: `/auth/token` and `/auth/token/partial` answer bare, not inside `data`.

### 17.8 OPEN: not yet decided

**Which audience the workload asks its cloud for (issuer ADR-057 C10, OPEN 3).** Not decided. It does not change
any signature above: the method passes the identity token on and never reads its `aud`, and
`FederationBinding.audience` already exists. It does decide what a workload must be configured with, so no SDK
helper, example or default may state a value for a link until it is answered. The constant
`https://api.realmid.dev` stays the default for the platform's OWN credential (§4.0.1) only.


## 18. An organization chooses, per domain, which company accounts open it (ADDED 2026-12-24, UNRELEASED)

**No released server has the `/sign-in` routes yet.** A call to them today answers `404`; what §18.5 adds to
existing routes is ignored or absent today, as it says there. This section is the whole definition
of what the SDKs send and read; once the issuer's OpenAPI document carries a route, it wins where the two
disagree.
**What it is for.** Each domain that an organization has proven, or that the platform has approved for it, has
one choice by the organization's owner:

| `accounts` | Who may open the organization with an address at that domain |
|---|---|
| none (the field is absent) | no rule: nobody is bound by this domain (see below for joining) |
| `company` | any company account (Google or Microsoft) |
| `google` | a company account at Google |
| `microsoft` | a company account of the domain's Microsoft directory |

A person with an address at a domain with a choice must sign in that way; everybody else is unaffected. The
owner can name exceptions. The platform can take a choice away, never make one.

Without a choice, where choices can be made (`available` is not empty) nobody joins by the domain either;
elsewhere joining works as before. A domain that has had a choice stays closed for joining.

### 18.1 The domains and their choices: `realm.tenants.signIn.*`

go `realm.Tenants.SignIn`, ts `realm.tenants.signIn`, java `realm.tenants().signIn()`; the class is
`TenantSignInClient`. web-admin inherits it as `admin.tenants.signIn`. Every call acts as a person
(`withUserToken`, §14.10).

| Go | ts and java | Wire |
|---|---|---|
| `Domains(ctx, tenantID)` | `domains(tenantId)` | `GET /tenants/{id}/sign-in/domains` |
| `Preview(ctx, tenantID, domain, accounts)` | `preview(tenantId, domain, accounts)` | `GET .../sign-in/domains/{domain}/preview?accounts=company\|google\|microsoft\|none` |
| `SetDomain(ctx, tenantID, domain, SignInChoice{Accounts, DirectoryID})` | `setDomain(tenantId, domain, {accounts, directoryId?})`; java `setDomain(tenantId, domain, accounts[, directoryId])` | `PUT .../sign-in/domains/{domain}`, body `{accounts, directory_id?}`; an empty `directory_id` is left out |
| `RemoveChoice(ctx, tenantID, domain)` | `removeChoice(tenantId, domain)` | `DELETE .../sign-in/domains/{domain}`, no body |

`Domains`, `SetDomain` and `RemoveChoice` answer the **state object**. Rows stay as the wire names them
(snake_case in ts).

| Field | Present | Meaning |
|---|---|---|
| `available` | always | the choices that can be made here. Empty: not available yet. An answer without it is an error |
| `firebase_sign_in` | only as `true` | Firebase is switched on for people of this organization. There `company` cannot tell a company account from a private Google account that somebody linked to their Firebase account; `google` and `microsoft` accept no sign-in through Firebase (go `FirebaseSignIn`, java `firebaseSignIn()`: `false` when absent) |
| `domains` | always | the domains the organization holds, without claimed, rejected and removed ones. An answer without it is an error |
| `domains[].domain`, `checked` | always | `checked`: proven or approved |
| `domains[].accounts` | with a choice | `company`, `google` or `microsoft` |
| `domains[].directory_id` | `microsoft` | the Microsoft directory ID that the server stored |
| `domains[].since` | with a choice | when it was chosen |
| `domains[].ended` (`at`, `side`, `from`) | without a choice, after one | `side` is `organization` or `platform`; `from` is the choice that ended |
| `domains[].people`, `ready`, `with_password`, `to_clear`, `people_only_here` | organization's side | active people with an address in the domain; of them those with an account that meets the choice, those not ready with a password, those whose old sign-in must be cleared first; those whose only address is here |
| `members` | organization's side | every active person in exactly one of `ready`, `other_account`, `not_known`, `outside_address`, `no_address`, `exceptions` |
| `owner_notified` | only as `false` | the platform took a choice away and the owner got no email |

**The preview** says what a choice would do, before the yes. `accounts=none` shows what taking the choice
away, or removing the domain, would do.

| Field | Present | Meaning |
|---|---|---|
| `domain`, `people`, `shut_out_elsewhere` | always | `shut_out_elsewhere`: active people without an address in this domain who are ready now and would not be. An answer without `domain` is an error |
| `accounts`, `ready`, `with_password`, `to_clear` | not with `none` | as in the state |
| `other_ways` | not with `none` | how many active people can still sign in another way **after** this choice; their names are `show=other_ways` with the same `domain` and `accounts` (go `OtherWays`, java `otherWays()`: `nil`/`null` when absent) |
| `directory_id` | `microsoft` | the ID the server looked up; hand it to `SetDomain` |
| `locks_you_out` | only as `true` | the caller's session would no longer open the organization |
| `reason` | with `locks_you_out` | `locks_you_out` or `sign_in_again` |

- `-1` in any count means "could not count" and is handed on unchanged: never read it as none.
- A number that is absent is absent, not zero: the platform's side gets no numbers and no `members`. In go and
  java a count of `members`, `people` or `shut_out_elsewhere` that did not come reads `-1` (unknown).
- **`directory_id` in `SetDomain`** is only compared with what the server looks up, never stored. When it
  differs, the call answers `409 directory_not_available` with `directory_moved`.
- **Fresh second factor.** `SetDomain` (except `company` for a domain without a choice), `RemoveChoice` and
  the writes of §18.2 need a signed-in person and a fresh second factor: the first call answers `412
  mfa_required` with `reason: fresh_required`; verify, take the new token, send the same request again (§3.2).
  The SDK does not run that loop. A personal API key is refused.
- **Every success answer is bare JSON, never inside `data`.** The SDKs do not unwrap one.

### 18.2 Exceptions, names and the owner's old link

| Go | ts and java | Wire |
|---|---|---|
| `Exceptions(ctx, tenantID)` (pager) | `exceptions(tenantId)`; ts also takes `opts?` | `GET .../sign-in/exceptions` |
| `AddException(ctx, tenantID, userID)` | `addException(tenantId, userId)` | `POST`, body `{user_id}` |
| `RemoveException(ctx, tenantID, userID)` | `removeException(tenantId, userId)` | `DELETE .../exceptions/{uid}` |
| `MembersToClear(ctx, tenantID, domain[, accounts])` (pager; `""`: all) | java `membersToClear(tenantId[, domain[, accounts]])`; ts `membersToClear(tenantId, {domain?, accounts?, ...opts})` | `GET .../sign-in/directory-members?show=to_clear[&domain=][&accounts=]` |
| `MembersWithOtherWays(ctx, tenantID, domain[, accounts])` (pager) | `membersWithOtherWays`, same forms | `...?show=other_ways[&domain=][&accounts=]` |
| `MembersNotReady(ctx, tenantID, domain[, accounts])` (pager) | java `membersNotReady(tenantId, domain[, accounts])`; ts `membersNotReady(tenantId, domain, {accounts?, ...opts})` | `...?show=not_ready&domain=[&accounts=]` |
| `MembersShutOut(ctx, tenantID, domain, accounts)` (pager) | `membersShutOut(tenantId, domain, accounts)`; ts also takes `opts?` | `...?show=shut_out&domain=&accounts=` |
| `Member(ctx, tenantID, userID)` (nil when no item) | `member(tenantId, userId)` (undefined / empty) | `...?user_id=` |
| `ClearOwnerLink(ctx, tenantID)` | `clearOwnerLink(tenantId)` | `POST .../sign-in/owner-link/clear`, no body |

- An exception is `{user_id, name, added_at, added_by, other_ways}`. `other_ways` lists what would open the
  organization for this person today; `null` when it could not be read, empty when there is no other way in.
- A row of `to_clear` is `{user_id, name, contact_id, address, method, account}`, `account` `other` or
  `not_known`. A row of `other_ways` is `{user_id, name, why, domain}`, `why` `exception`, `no_choice`
  (`domain` names it), `outside_address` or `no_address`. A row of `shut_out` is `{user_id, name,
  address}`. `Member` answers `{user_id, name, standing, covered}`.
- A row of `not_ready` is `{user_id, name, address, with_password, exception}`: the people behind `people` minus
  `ready` of `domain`. `address` is one at that domain; `exception` is sent only as `true`: this person goes
  on getting in.
- `accounts` (`company`, `google` or `microsoft`, always with `domain`) asks for the list after that choice
  for the domain, before it is made, with the refusals of the preview. `to_clear` and `not_ready` still name
  the people of the domain; `other_ways` then names everybody who has another way in.
- `clearOwnerLink` is the platform's way back when the organization's directory itself is new: after the
  platform took the choice away, it clears the owner's old link. It names nobody. It answers
  `{status: "cleared", providers}` or `{status: "nothing_to_clear"}`, with `owner_notified` only as
  `false`. The organization's side gets `403 forbidden`.
- Clearing a member's old provider link is the existing `tenants.users.delinkContact` (§16.1).

### 18.3 The refusal

`403 directory_sign_in_required` is a typed error with `tenant_id`, `domain` and, only when the choice is
`google` or `microsoft`, `provider`: go sentinel `ErrDirectorySignInRequired` and
`AsDirectorySignInRequired(err)` (`Provider` `""` when absent), ts `DirectorySignInRequiredError` (`provider`
`undefined`), java `DirectorySignInRequiredException` (`provider()` `null`). In `@realm-id/web` it keeps its
code on `RealmError.code` with the fields in `details`. Without `provider` either a Google or a Microsoft
company account of the domain will do. **The session is not ended and the call is not retried:** take the
organization off the session and offer the others.

- **At sign-in**, when the person's only (or the pinned) organization refuses the token, the sign-in call itself
  throws the refusal and carries the session: go `errors.As(err, &lme)` (`*LoginMintError`) beside
  `errors.Is(err, ErrDirectorySignInRequired)`, ts `error.session`, java `e.session()`.
- **Through an SDK middleware** such a sign-in answers `403` with no refresh token and no `not_opened`: the
  browser is not signed in. After a second factor on a request that carried an earlier refresh token, the
  middlewares do hand the rotated token back beside the refusal, so that the spent one is not presented again.
- **No token and no address is printed:** a log line or a serialisation of the typed error, or of the error
  that carries the session, shows neither.
- **Where the fields stand:** an SDK middleware puts `tenant_id`, `provider` and `domain` beside `error`; a
  backend of your own may put them inside it. `@realm-id/web` reads both. An absent `provider` stays absent.
- **A backend on an older SDK** sends `error.code: "forbidden"` with `server_code: "directory_sign_in_required"`;
  `@realm-id/web` reads that as this refusal, only on a `403`.

Codes registered in go, ts and java: `directory_sign_in_required`, `directory_not_available` (409, `reason`),
`directory_lookup_failed` (503), `invalid_accounts` (400), `sign_in_choice_set` (409), `admin_organization`
(403), `invalid_show` (400), `request_changed` (409), `directory_address_restricted` (403),
`owner_link_not_clearable` (409, `reason`: `rule_is_on`, `not_turned_off_by_platform` or `changed`),
`joins_by_domain` (409), `not_signed_in_yet` (409) and `owner_changed` (409).

`reason` of `directory_not_available` is text whose set may grow: `not_open_yet`, `domain_not_held`,
`domain_not_checked`, `directory_not_found`, `directory_moved`, `locks_you_out`, `sign_in_again`. Treat an
unknown value as "not available".

### 18.4 Marks on the sign-in and `me` answers

- A tenant entry the session cannot open carries `directory_sign_in_required: true` and
  `directory: {provider?, domain}` (go `DirectorySignInRequired`, `Directory`; ts `directorySignInRequired`,
  `directory`; java `directorySignInRequired()`, `directory()`). `provider` is left out for any company
  account. An absent mark means the organization is not refused for this reason.
- The sign-in answer may carry `not_opened`: `{tenant_id, display_name, code, provider?, domain?}` (go
  `Session.NotOpened`, ts `notOpened`, java `notOpened()`). `code` is `directory_sign_in_required` or
  `contact_admin_required`, the latter without `provider` and `domain`. Absent means nothing was refused this way.
- The SDK middlewares pass both on to the browser.
- `@realm-id/web` never makes a marked organization the current one, whatever its place in the list or the
  stated default. When every one is marked, the person is signed in with `currentTenantId: null`, also after a
  reload, and the marks say why. Once an organization is open again the same session goes on. A switch endpoint
  is not asked for a marked organization until `GET /me` is read again (`restore()`), and another tab's switch to
  one is not followed.
- A `200` answer of `GET /me` is "signed in" only when its user object has a value in `id`, `email` or
  `displayName`.
- **What a BFF sends the browser**, one spelling, snake_case: `directory_sign_in_required` and
  `directory` on each entry of `tenants[]` and `memberships[]`, and `not_opened[]` with `tenant_id`, at the top
  level. `@realm-id/web` and `web-bff-realmid` read only that spelling; a field is absent when it does not apply,
  never `false`, `null` or an empty list.

### 18.5 The domain requests, and invitations (not released)

**Not released.** An issuer without this section ignores `requested_at` (the yes or no goes through even when
the request was renewed meanwhile) and sends no `answered`; no server sends `joins_by_domain` or
`proven_elsewhere` yet.

- **A yes or no names the request it answers** (web-admin `ssoDomains`): `approve(grantId, {requestedAt?})` and
  `reject(grantId, reason?, {requestedAt?})` send `requested_at` as the row showed it. When the request was
  answered or renewed meanwhile: `409 request_changed`, nothing written. The answer carries `answered`:
  `request`, `domain` or `nothing`, and `owner_notified` only as `false`.
- A domain grant carries `proven_elsewhere: true` when it is suspended because another organization proved the
  domain.
- **An own proof beside a platform approval.** `claim(tenantId, domain, "dns_txt")` on a domain that is active by
  `platform_approval` answers `{grant, instructions}`; the grant is unchanged, and the approval holds while the
  record is not there (`verify` answers `verified: false`). Once it is found, the grant has `method: "dns_txt"`,
  `verified: true`, `verified_at` and the earlier `approved_at`, and no other organization's DNS proof takes the
  domain, as long as the record stays in place: when it has been missing for seven days, the domain is held by
  the approval alone again. With `html_file` or `meta_tag` the server answers the bare grant, as before, and
  so does a claim on a domain that is already proven; web-admin `claim` hands it on as `{grant}`, without
  instructions.
- Removing a domain that has a choice answers `409 sign_in_choice_set` on the organization's side: take the
  choice away first. The platform's removal or rejection takes the choice with it.
- `self_asserted` is not a domain method of an issuer with this section. Released issuers still accept and
  send it: do not upgrade to an SDK without it before that issuer is released.
- **A role that waits.** For an address that can join by its domain, an invitation answers `joins_by_domain:
  true` and `domain`, as do the items of the list (go `JoinsByDomain`, `Domain`; ts `joins_by_domain`,
  `domain`; java `joinsByDomain()`, `domain()`). No mail is sent and `expires_at` is `0`, which means "no
  date". Resending it answers `409 joins_by_domain`. There is no member yet, so a status write on it answers
  `409 not_signed_in_yet`, and a bulk status change reports `refused_not_signed_in_yet` for it: revoke the
  invitation instead.
- **The owner changed meanwhile.** A transfer of ownership, and a change of a person's address from outside the
  organization, answer `409 owner_changed` when the owner or an address changed at the same moment. Nothing was
  written: read the organization again, then decide again.

### 18.6 Tests each SDK MUST carry (red first)

SPEC18_calls (paths, bodies, `-1`, the platform's side, bare answers, the preview, the owner-link call),
SPEC18_refusal (typed, with and without `provider`, also after a replayed refresh outcome), SPEC18_marks
(marks and `not_opened` decoded and relayed, with and without `provider`).

### 18.7 `@realm-id/web-react`: `<WhoCanOpen/>` (0.8.5, unreleased)

The card "Who can open <organization>", built on the calls of §18.1 and §18.2. It keeps no rule of its own:
the server decides, and the card shows what it answered.

```tsx
<RealmProvider realm={realm}>
  <WhoCanOpen
    signIn={admin.tenants.signIn}
    users={admin.tenants.users}
    tenantId={orgId}
    organizationName="Globex"
    platformName="Acme"
    joiningByDomain={true}
    domainsHref="/domains"
    searchPeople={findMembers}
  />
</RealmProvider>
```

| Prop | Meaning |
|---|---|
| `signIn`, `tenantId`, `organizationName`, `platformName` | required |
| `side` | `"platform"`: the choices and "Take away" only; no names, no numbers, no "Choose". With `ownerName`, and "Clear the owner's old sign-in" after the platform took a choice away |
| `canManage` | `false`: one sentence, and nothing is called |
| `joiningByDomain`, `domainsHref` | required on the organization's side |
| `provenElsewhere` | the domains marked `proven_elsewhere` |
| `approvalAllowed` | used in one sentence |
| `accessTokenMinutes` | the platform's access-token time. Give it only when the page knows it; without it the dialogs for a choice and for removing an exception say "within the time Acme has set, usually 15 minutes" |
| `users` | `delinkContact`; without it there is no "Clear old sign-in" |
| `searchPeople` | finds members; without it no exception can be added from the card |
| `currentUserId` | the person's user ID in this organization; default: the realm's current user |
| `enrollHref` | where a second factor is set up |

- **States:** loading, error with "Try again", no right, no domain, not available yet (`available` empty: no
  "Choose"), a checked domain without a choice (stays on top until it has one), a domain another organization
  has proven, a choice the platform took away, saving, and every refusal of §18.
- **`-1` is never shown as a number:** the card says it could not count, and offers no button to confirm.
- **Behind Firebase** (`firebase_sign_in`, organization's side): under "Any company account" in the dialog, and
  under each domain that has it, the card says that a private Google account linked to a Firebase account passes
  there. When `available` has a stricter choice, it says that Google only and Microsoft only do not.
- **Removing one's own exception** can be refused with `locks_you_out`: the card then says to sign in with a
  company account and remove it after that, not to add an exception.
- **The numbers and names after a choice come from the server:** the dialog shows the preview's `other_ways`
  and asks each list with the choice that is picked (the people without a fitting account, those with another way
  in, the old sign-ins to clear afterwards). A preview without `other_ways` is a count that failed.
- **"No fitting account yet"** (`show=not_ready`) is behind "Show" beside a domain's numbers, beside a waiting
  domain, and beside the preview's numbers.
- The card's own line names those at a domain with nothing chosen apart from those outside the domains.
- **Cancel** ends a write that still waits for its fresh code: nothing is sent afterwards.
- **Fresh second factor:** on `412 mfa_required` the card asks for the authenticator code, verifies it through
  the realm and sends the same request once more. A passkey is asked only when the realm has a
  `stepUpPrompt`; without one, an account that has no code is told that the page cannot ask for it.
- **Lists:** 4 to 10 rows as the window allows, "1–10 of 120", Previous and Next, and a search over every row.
- **Keyboard and screen reader:** dialogs are named, take the focus, keep Tab inside, close on Escape and give
  the focus back; errors are announced.
- **Styling:** optional `@realm-id/web-react/who-can-open.css`, driven by the same custom properties as
  `device-approval.css` and by `--realmid-danger-fill`, the fill of a button that takes something away or shuts people out; classes start with `realmid-signin`. The card and its dialogs have the background
  `--realmid-surface` and set their own text colours on labels, fields and messages, so a page's rules for bare
  elements do not reach in. The page behind a dialog is darkened with black under every theme. A dialog taller
  than the window scrolls, and its buttons stay in sight.
- **On the platform's side** the texts name the organization: "Only Google accounts of Globex", not "of your
  company"; "Take away" names every other domain that has a choice; without the right, the card names the right to manage domains at the platform.

