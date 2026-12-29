# Changelog — `@realm-id/web-bff-realmid` (BFF transport adapter)

All notable changes to the BFF transport adapter. Published to npm from
`.github/workflows/publish-npm.yml`; the monorepo-level `../../../CHANGELOG.md`
records cross-cutting items affecting every SDK at once.

> **This file starts at `0.3.6` (created 2026-08-24).** The package had shipped
> with no changelog of any kind — not a gap in this file, the absence of the
> file. Unusually for the web packages, four of its releases DO have written
> entries, but they live in the monorepo `../../../CHANGELOG.md` under
> `## web-bff-realmid/v0.3.3`–`v0.3.6`; they are left there rather than copied
> here, because two copies of one changelog is the mechanism that lost
> `web-admin` `0.8.13`–`0.8.17`. Everything else is in
> `git log -- web/packages/bff-realmid`.
>
> A release can no longer skip this file: `scripts/changelog-hygiene.sh npm`
> refuses to publish a version with no `## <version>` heading below.

## Unreleased (0.12.0) — sign in with an organization code; a sign-in choice per domain (SPEC §18)

0.11.0 was never published; its changes are listed here.

- Added: `login` sends `tenantCode` as `tenant_code`. An empty or missing value sends no key.
- Changed: the `@realm-id/web` peer range accepts 0.17.
- Added, for an issuer with the routes of SPEC §18 (none is released yet): the sign-in and `me` adapters carry `directory_sign_in_required`, `directory` and `not_opened` through to `@realm-id/web`.

## 0.10.2 — peer range accepts `@realm-id/web` 0.16 (2026-12-04)

- Changed: the `@realm-id/web` peer range accepts 0.16. No source change.

## 0.10.1 — relay `methods` on the sign-in `mfa_required` 412 (2026-12-03)

**Fixed.** The `mfa_required` and `mfa_registration_required` gates now pass the 412 body's `methods` (e.g. `["totp","passkey"]`) through to the thrown error's body, so `@realm-id/web` and a console MFA prompt can offer the passkey. Only an array of strings is relayed; an absent or malformed `methods` leaves the key out, as before.

## 0.10.0 — passkey endpoints and adapters (SPEC §16.8) (2026-12-02)

**Added.** Passkey endpoints and adapters (SPEC §16.8). The peer range accepts `@realm-id/web` 0.15.

**Changed.** `mfaVerify` drops an empty `code`.

**Changed.** The `mfaEnrollPasskeyOptions` request adapter sends `{ tenant_id }` instead of `{}`: the issuer requires `tenant_id` on the enrol begin (owner ruling Q-W3c-1).

## 0.9.0 — recovery-code adapter and route (SPEC §4.3b) (2026-11-20)

**Added.** The preset sends `{ mfa_challenge_token, code }` for `realm.mfa.recover(code)` and sets `Endpoints.mfaRecovery` to the reference backend's typed route, `/api/auth/mfa/recovery`. The `@realm-id/web` peer range gains `^0.14.0`.

## 0.8.2 — peer range accepts @realm-id/web 0.13 (2026-11-03)

The `@realm-id/web` peer range gains `^0.13.0`. No source change.

## 0.8.1 — peer range accepts @realm-id/web 0.12 (2026-10-19)

Peer range only: `@realm-id/web` gains `|| ^0.12.0`. No code change.

## 0.8.0 — map `phone_channels` from discovery (ADR-115) (2026-10-17)

Additive. Maps the issuer's `phone_channels` to `phoneChannels`, keeping known names (`whatsapp`, `sms`) in order; an absent field stays absent so a login page can tell "none work" from "did not say". Peer range now also accepts `@realm-id/web` 0.11.x. Issuer ADR-115 (bring-your-own phone-code delivery); the issuer release that serves these routes is spec `0.60.0`. SPEC §3.1, §4.1.4a, §6.5, §6.16, §X.1.

## 0.7.0 — `newPassword` on login, `password_policy` on discovery (2026-10-09)

ADR-111 (SPEC §4.1.4, §4.1.8). Additive.

- The login request adapter forwards `LoginRequest.newPassword` as `new_password`.
  It builds the body field by field, so before this the key was silently dropped
  and the change-at-sign-in step looped on `403 password_must_change`.
- The providers adapter maps `password_policy.require_verified_email` to
  `ProvidersResponse.passwordPolicy.requireVerifiedEmail`, only when it is a
  boolean (absent stays absent).
- Peer range now accepts `@realm-id/web` `^0.9.0 || ^0.10.0`. Use core 0.10.0 for
  the `newPassword` / `passwordPolicy` types.

## 0.6.1 — accept `@realm-id/web` 0.8.x as a peer (2026-09-18)

No source change. `@realm-id/web` 0.8.0 ships the `completeSignIn` OIDC-error
throw, and this package's peer range stopped at `^0.7.0` — so installing the new
core alongside it is an `ERESOLVE` failure, not a warning. The range is widened;
nothing else here moves.

## 0.6.0 — peer range accepts `@realm-id/web@^0.7.0` (2026-09-04)

No source change. `@realm-id/web` 0.7.0 carries the ADR-107 `token_stale`
handling, and a published peer range bakes in at pack time — so the previous
tarball would refuse the core this package is meant to be used with.

## 0.5.0 — the BFF adapter carries the credential grant (ADR-103/104) (2026-09-01)

- Maps `credential_methods` off the discovery response into
  `ProvidersResponse.credentialMethods`, and **only when the server sent it**.
  Mapping absence to `[]` would tell a login page "credential login is off" when
  the truth is "the server did not say".
- Sends `identifier` and `presented` on the login request, verbatim — see
  `LoginRequest.identifier` in `@realm-id/web` 0.6.0 for why no layer here may
  reshape the handle.

## 0.4.0 — discovery maps `tenant_id` and `nickname` (2026-08-30)

Additive. The reference BFF's `GET /identity-providers` was already returning
both and the adapter was dropping them, so every console re-fetched the same
anonymous route by hand just to read `tenant_id` — the login page needs it to
carry the tenant into the subsequent `login`, and a realm-root origin
legitimately has none (absent means "the server did not say", never "no
tenant"). Now surfaced as `ProvidersResponse.tenantId` and
`IdentityProvider.nickname` (`@realm-id/web` `0.5.0`).

## 0.3.6 — revert: login sends `method` again (2026-07-05)

`0.3.5` migrated this package's `/login` body from `method` to `grant_type` and
broke login outright with `method and token are required`. **It targeted the
wrong hop:** this SDK talks to the **BFF**, whose `/login` contract is
`{method, token}` — the ADR-051-deprecated `method` field is on the
BFF → issuer hop (Go SDK `auth.go`), which is where that migration belongs. The
Microsoft bug `0.3.5` was chasing had already been fixed by issuer `v0.27.1`.

Full text for `0.3.4`–`0.3.6` is in the monorepo `../../../CHANGELOG.md`.
