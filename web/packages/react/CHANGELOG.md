# Changelog — `@realm-id/web-react` (React bindings)

All notable changes to the React bindings. Published to npm from
`.github/workflows/publish-npm.yml`; the monorepo-level `../../../CHANGELOG.md`
records cross-cutting items affecting every SDK at once.

> **This file starts at `0.4.0` (created 2026-08-24).** The package had shipped
> four versions with no changelog of any kind — not a gap in this file, the
> absence of the file — so its history lives only in
> `git log -- web/packages/react`. Nothing before `0.4.0` is backfilled here
> rather than reconstructed from commit subjects and presented as a record.
>
> A release can no longer skip this file: `scripts/changelog-hygiene.sh npm`
> refuses to publish a version with no `## <version>` heading below.

## Unreleased (0.8.5) — `<WhoCanOpen/>`, the card "Who can open …" (SPEC §18.7)

Needs an issuer with the routes of SPEC §18; none is released yet.

- Fixed: in a dark theme labels, the search box and messages kept the page's colours on the card's background, and the page behind a dialog became lighter. The stylesheet now sets them all, and a disabled button stays readable.
- Fixed: `side="platform"` no longer says "your company": it names the organization.
- Changed: the buttons that take a choice away, clear an old sign-in or shut people out are filled in the danger colour; new custom property `--realmid-danger-fill` (default `#b91c1c`).
- Changed: removing an exception says from when it counts in minutes, not "from their next token on".
- Changed: without `accessTokenMinutes` the dialog says "within the time Acme has set, usually 15 minutes" and no longer claims 15 minutes.
- Fixed: `side="platform"`, "Take away": every other domain with a choice is named, not only the first.
- Fixed: the buttons of a dialog stay in sight when it is taller than the window; no empty gap under the card's first sentence.
- Added: where the state says `firebase_sign_in`, the card says under "Any company account" what that choice cannot tell apart there.
- Changed: a refused removal of one's own exception no longer advises to name oneself as an exception.
- Added: `<WhoCanOpen/>`: per domain, which company accounts open the organization, with the preview before a yes, the fresh second-factor code, exceptions, the lists of names and "Clear old sign-in"; `side="platform"` shows the choices and can only take one away. Optional stylesheet `@realm-id/web-react/who-can-open.css`.
- Changed: the `@realm-id/web` peer range accepts 0.17.

## 0.7.4 — `<DeviceApproval/>` names the account and no longer dead-ends (2026-12-13)

- Added: `selfLabel` prop. "Signs in as" and "Connected as" show it (e.g. the account's email) instead of the
  bare "You" / "you"; absent keeps the old copy (UX audit V2/F4).
- Added: the unknown-code and expired-code views offer "Enter another code" and, with the new `homeHref`
  prop, a "Go back" link. Before they were a single sentence and nothing to click.
- Pinned by a test: neither "other sessions" radio starts checked, so nothing destructive is preselected.
- `0.7.3` was committed but never published; its change (the React key warning fix) ships in this version.

## 0.7.3 — `<DeviceApproval/>` no longer logs a React key warning (2026-12-13)

- Fixed: every render of the component logged "Each child in a list should have a unique key prop" to the
  console, because the action-button row passed its buttons as an unkeyed array. The row now keys them
  (a `Fragment` per button). No visible change (UX audit B21).

## 0.7.2 — `<DeviceApproval/>` says so when a passkey prompt is cancelled (2026-12-06)

- Changed: after a cancelled or aborted passkey prompt the component shows "Cancelled. Try again or use a
  code." and keeps both "Use a passkey" and "Use a code instead"; a later successful attempt clears it.
  Before, a cancel changed nothing on screen (owner, 2026-12-06; SPEC §16.9).
- The passkey screen copy ("Use your passkey to approve this device.", "Use a passkey") is unchanged and now
  pinned by a test.

## 0.7.1 — peer range accepts `@realm-id/web` 0.16 (2026-12-04)

- Changed: the `@realm-id/web` peer range accepts 0.16. No source change.

## 0.7.0 — passkeys in `useDeviceApproval` / `<DeviceApproval/>`, and `usePasskeyAutofill` (SPEC §16) (2026-12-02)

- Added: `useDeviceApproval` `mfa.passkey`; `DeviceApproval` passkey action ("Use a passkey" / "Use a code instead"); `usePasskeyAutofill`.
- The `@realm-id/web` peer range accepts 0.15.

## 0.6.1 — peer range accepts `@realm-id/web` 0.14 (2026-11-23)

- The `@realm-id/web` peer range accepts 0.14. No source change.

## 0.6.0 — `useDeviceApproval` and `<DeviceApproval/>` (SPEC §15.9, §15.10) (2026-11-03)

- `useDeviceApproval(userCode)`, `<DeviceApproval/>` with a stable `realmid-device*` class per part and a `classNames` prop per part, and the optional `@realm-id/web-react/device-approval.css` (CSS custom properties only).
- `<DeviceApproval/>` optional props `workspaces` (ordered picker list; exactly one is a pinned approval) and `defaultTenantId`; Confirm in the in-card MFA step is disabled until a code is typed (R41, R-CLI1).
- Fix: a collected or failed request (the BFF sends no `subjectLabel` then) no longer renders "undefined"; the copy says "the account" (`DeviceRequestView.subjectType` / `subjectLabel` are now optional in `@realm-id/web`, matching BFF-SPEC).
- devDependencies `react-dom`, `jsdom`, `tsx` and a `test` script; the peer range accepts `@realm-id/web` 0.13.

## 0.5.5 — peer range accepts @realm-id/web 0.12 (2026-10-19)

Peer range only: `@realm-id/web` gains `|| ^0.12.0`. No code change.

## 0.5.4 — peer range accepts @realm-id/web 0.11 (2026-10-17)

No source change. The `@realm-id/web` peer range was capped at `^0.8.0`, so a partner on web 0.11 (the release that adds `offersPhoneLogin()`) hit npm ERESOLVE. It now also accepts `^0.9.0 || ^0.10.0 || ^0.11.0`; core 0.9-0.11 are additive and this package imports only `AuthState`, `LoginRequest`, `LoginResponse`, `Realm`, `TenantRef`, `UserSummary`.

## 0.5.3 — declare `repository`, `license` and `homepage` (2026-09-18)

No source change. This package.json carried none of them, alone among the five
published packages — so the npm page showed no repo link and no license.

It is also a PRECONDITION for npm trusted publishing (OIDC), which requires a
package's `repository.url` to match the GitHub repository exactly. Without this
the package could not move off a long-lived `NPM_TOKEN`, and the failure would
have arrived during the OIDC cutover looking like an OIDC problem rather than a
missing field.

Found by reading all five manifests rather than the one being changed: the gap
was invisible from inside this package, where nothing referenced the field.

## 0.5.2 — accept `@realm-id/web` 0.8.x as a peer (2026-09-18)

No source change. `@realm-id/web` 0.8.0 ships the `completeSignIn` OIDC-error
throw, and this package's peer range stopped at `^0.7.0` — so installing the new
core alongside it is an `ERESOLVE` failure, not a warning. The range is widened;
nothing else here moves.

## 0.5.1 — peer range accepts `@realm-id/web@^0.7.0` (2026-09-04)

No source change. This package has no error-code or 401 logic of its own; the
ADR-107 `token_stale` behaviour reaches consumers entirely through
`@realm-id/web` 0.7.0. The peer range is widened so it can.

## 0.5.0 — peer range accepts `@realm-id/web@^0.6.0` (2026-09-01)

Metadata only; no code change. `@realm-id/web` 0.6.0 adds the ADR-103/104
credential-grant fields and is additive, but the previous peer range refused it
outright. The range is now `^0.4.0 || ^0.5.0 || ^0.6.0`.

## 0.4.1 — peer range accepts `@realm-id/web@^0.5.0` (2026-08-30)

Metadata only; no code change. `@realm-id/web` 0.5.0 is additive, but the
`^0.4.0` peer range refused it outright, so `npm install @realm-id/web@0.5.0`
alongside these bindings failed with `ERESOLVE` for every consumer — the
RealmID console included, which is how it was found. The range is now
`^0.4.0 || ^0.5.0`.

## 0.4.0 — peer-dep bump to `@realm-id/web@^0.4.0` (2026-05-15)

Released as part of the `web-v0.4.0` roll (pluggable storage adapters +
synchronous `autoRestore` in the core package). The React bindings themselves
carry no behaviour change in this version — the major-line bump exists so the
peer range tracks the core it binds to, alongside `web-bff-realmid@0.3.0`.
