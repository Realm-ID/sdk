# Plan draft: sdk-54 (java) + sdk-61 (go) integration-installation mint

Status: DRAFT, blocked on owner answers (2026-12-11). Nothing built. The two `TODO.md` items stay open.

Not a like-for-like swap. Removed grant: `grant_type=integration_installation` + `rk_live_` key at `/auth/login`
(issuer answers 400 integration_grant_requires_install_pass). Replacement is two calls in two realms:
1. `POST /integrations/installations/{install_id}/pass` with the SOURCE platform token, no actor, body
   `{source_org_id}` (required, uuid) -> `{install_pass, expires_in:300, integration_token_endpoint}`.
2. `POST /auth/token` (or `/auth/token/partial` on a split target) with `grant_type=integration_installation`,
   TARGET platform token as bearer, pass in `X-User-Token`.
Public signature of MintToken changes (needs source_org_id, source platform token, target platform token), so this
is a breaking wire/API change for partners: new release, `### Breaking` note, SPEC edit.

## Owner questions
1. Keep `MintToken` name with a new signature (breaking) or add `MintInstallPass` + `ExchangeInstallPass` and deprecate `MintToken`?
2. Who holds the target platform token in the caller: passed per call, or does the SDK get a second Realm handle?
3. Does a split target need `/auth/token/partial` handling in the SDK, or is that the target's SDK handler only (SPEC 14)?
4. Release: go and java ship together as one breaking release? (Versions are never bumped by this work.)

## Steps
doc: SPEC integrations section + partner guide + CHANGELOG `### Breaking`.
test: Go httptest + java FakeServer: pass mint sends platform bearer, no X-User-Token, body source_org_id;
exchange sends target bearer + X-User-Token; assert no `rk_live_` login request is made.
implement: go/integrations.go, IntegrationsClient.java; ts parity check.
