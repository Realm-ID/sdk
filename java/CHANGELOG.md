# Changelog — `dev.realmid:sdk` (Java)

All notable changes to the Java SDK. Ships with a language-prefixed tag
(`java-vX.Y.Z`). The monorepo-level `../CHANGELOG.md` records cross-cutting
items affecting every SDK at once.

## Unreleased (0.68.0): customer workload links and sign-in (SPEC §17; ADR-057 amendment 2026-12-23)

- Added: a sign-in choice per domain (SPEC §18; needs an issuer with these routes; none is released yet): `tenants().signIn()` (`domains`, `preview`, `setDomain`, `removeChoice`, exceptions, lists of names, `clearOwnerLink`), `DirectorySignInRequiredException` (`provider()` may be `null`) and the other §18.3 codes, marks and `notOpened()`. `Session`, `Session.TenantRef` and `Invitation` (`joinsByDomain`, `domain`) gain components; the earlier constructors still work.
- Added: `NOT_SIGNED_IN_YET` and `OWNER_CHANGED`; `BulkStatusOutcome` also has `REFUSED_NOT_SIGNED_IN_YET` and `REFUSED_PLATFORM_BOT`, which were `UNKNOWN` before.
- Added: `SignInDomains.firebaseSignIn()` (SPEC §18.1); the record has one more component.
- Added: `auth().workloadLogin`, `tenants().federationBindings().list` / `revoke`, `target` on the federation binding records (`FederationBinding` and `FederationBindingCreate` gain a last component), `updateUserRole(..., confirmLinks)`.
- Added: `BINDING_REFUSED`, `BINDING_OWNER_ONLY`, `BINDING_MANAGERS_ONLY` and `SERVICE_ACCOUNT_HAS_LINKS`.
- Changed, on EVERY call whose platform-token mint is refused: a registered code the issuer states now arrives on `getCode()`. Before, a suspended platform read as `BAD_REQUEST` (410) and a suspended account or organization as `UNAUTHORIZED` (403); they now read `REALM_SUSPENDED`, `USER_SUSPENDED`, `TENANT_DISABLED`, and a 429 reads `RATE_LIMITED`. An unregistered code still arrives as `details.server_code` with the code chosen from the status.

## 0.67.0 — platform-token retry rules 4a and 4b (SPEC §4.0 step 4) (2026-12-21)

- **Changed: `HttpTransport` re-mints and retries a platform-bearer call ONCE only on a `401` that states `invalid_bearer` or states no code at all (rule 4a).** `401 unauthorized` is never retried, whatever its message (the message is never read). Before, `unauthorized` was retried, which replayed a wrong MFA code.
- **Changed: the 18 routes of rule 4b (one-use secrets: login, token, refresh, MFA verify/recovery, OTP verify, password reset, invitation accept, passkey register finish, device approve/deny, `PUT /me/password`, contact proof confirm, `DELETE /auth/mfa`, MFA confirm, split handshake/downgrade) are sent exactly once whatever the `401` says.** A path check of its own: `Request.noRetry()` still gates only the EOF resend.

## 0.66.0 — a refused platform token is re-minted and the call retried once (SPEC §4.0 step 4); passkey offer typed; `Realm` clock wiring (2026-12-16)

- **Fixed: a refused platform token is re-minted for every platform-bearer call, not only `origins` (SPEC §4.0 step 4).** `HttpTransport` now discards the cached platform token, re-mints it (`PlatformTokenManager.remintAfterRefusal`, concurrent refusals collapse into one mint) and retries the call ONCE when a call that sent it as bearer gets `401 unauthorized`. Never on another code (`x_user_token_invalid`, `platform_bearer_required`, ...), never twice, never for a per-call bearer that is not the cached platform token, never when the refused token was minted under 5 s ago; a caller holding an already-discarded token retries with the current one without minting. Before, a revoked or issuer-expired token was reused for up to ~4.5 min of `401`s. `OriginsClient`'s own invalidate-and-retry is removed (the transport does it); its refusal of a token under 5 s old now surfaces instead of re-minting. The pre-expiry window already used the injected wall `Clock`, unchanged.

- `IdentityProvidersResponse` gains a 6th record component `passkey` (`PasskeyOffer`: `rp_id`, `sign_in`; issuer spec 0.71.0, ADR-126 D8, parity with go 0.81.0). `null` means the server did not say, never "off", and is omitted on re-serialisation. The 5-arg, 4-arg and 3-arg constructors still compile and mean `passkey = null`; **record deconstruction patterns over `IdentityProvidersResponse` no longer compile** (arity changed again).
- `Realm` now passes its injected clock to the discovery client, so the 30 s discovery retry window follows the injected clock.

## 0.65.0 — `tenant_mismatch` registered (SPEC §3.1; owner ruling A) (2026-12-04)

Combined release with go `0.82.0` and ts `0.68.0`; root `../CHANGELOG.md` carries the entry.

**Added.**
- `ErrorCode.TENANT_MISMATCH`: `tenant_mismatch` is now a REGISTERED code (SPEC §3.1 amendment 2026-12-03, owner ruling A; BFF-only: the RealmID BFF answers 400 on `POST /auth/mfa/enroll/passkey/options` when `tenant_id` is not the session's org; the issuer never sends it). BEHAVIOURAL CHANGE: it now arrives on `code` instead of `details.server_code` (an older SDK saw `bad_request` + `details.server_code: "tenant_mismatch"`), so any caller reading `details.server_code` for it must read `code` instead. `missing_tenant_id` stays unregistered.

## 0.64.0 — passkeys (SPEC §16) and delink / update-contact reasons (SPEC §16.1; issuer ADR-126) (2026-12-02)

Combined release with go `0.80.0` and ts `0.67.0`; the root `../CHANGELOG.md` carries the cross-language entry.

**Added.**
- Passkeys (SPEC 16): auth().passkeyLoginOptions/passkeyLogin/mfaPasskeyOptions/mfaEnrollPasskeyOptions; MFAVerifyRequest ceremonyId/credential/emailRecoveryCodes; me().passkeys(); tenants().users().revokePasskeys; Session.recoveryCodes/recoveryCodesEmailed/passkeyReenrolSuggested; TenantRef.passkeySecondFactorOnly; Authenticator passkey fields + AuthenticatorList.passkeys(); typed Passkey{SecondFactorOnly,SignInDisabled,AlreadyRegistered,WrongOrg}Exception; 18 passkey ErrorCodes; middleware passkeyLoginOptionsPath/mfaPasskeyOptionsPath opt-in; login/MFA-verify routes forward passkey fields.
- `MFAEnrollPasskeyRequest` gains `onBehalfOfIp` / `withOnBehalfOfIp(ip)`, sent as `X-On-Behalf-Of-IP` like `MFAPasskeyOptionsRequest`; the 3-arg constructor still compiles (additive).
- `AuthFlow.PASSKEY` (`"passkey"`, owner ruling 2026-12-02): a passkey sign-in reports its own flow to the `onIdentityResolved` hook and the product-roles resolver.
- Registered codes `passkey_origins_unset`, `passkey_not_offered`, `reason_required`, `invalid_reason`, `delink_method_required`, `delink_method_not_linkable` (`ErrorCode`).
- `DelinkReason`, `DisownedLogin(method, providerUid)`, `UpdateContactResult`, `UpdateContactInput.withReason`; `DelinkContactResult` gains `reason`, `passkeysRevoked`, `sessionsRevoked`, `disowned` (null on the issuer's no-op); `DriftRejectResult` gains `passkeysRevoked` and `sessionsRevoked` (hard reject).

**Changed.** `mfaVerify` refuses locally (`bad_request`) a credential sent with a method other than `passkey`.

**Breaking.**
- `UsersClient.delinkContact(tenantId, userId, contactId, DelinkReason reason, String method)`: `reason` and `method` are required, no defaults, sent as `{"reason","method"}`.
- `UsersClient.updateContact` returns `UpdateContactResult` (read the user at `.user()`), and `disowned()` is an empty list, never null, when no reason was sent.
- `MFAEnrollPasskeyRequest.of(refreshToken, tenantId)` requires the tenant id (sent as `tenant_id`); an empty value is refused locally as `bad_request` with `details.server_code` `missing_tenant_id`, no HTTP call (SPEC 16.3, owner ruling Q-W3c-1).

## 0.63.0 — ingress routes match the context-relative servlet path only (SPEC §11.4.1) (2026-11-23)

**Changed (breaking).** `loginPath`, `logoutPath`, `refreshPath`, `mfaVerifyPath` and `recoveryPath` are compared with the context-relative servlet path only. Under context path `/app`, configure `/auth/login`; a value written as the full request URI (`/app/auth/login`) no longer matches.

## 0.62.0 — browsers can no longer supply custom claims, one canonical path matcher on the servlet path, every post-rotation failure carries the rotated token (SPEC §4.2, §10.1, §10.2, §11.4.1) (2026-11-14)

Combined release with go `0.78.0` and ts `0.65.0` and issuer `v0.151.0`. The full entry, with the **Breaking** list, is in the root `../CHANGELOG.md`; the java-specific points:
- **Breaking:** `RealmFilter`'s refresh, login, MFA-verify and recovery routes answer `400 custom_claims_not_accepted` to a body carrying `custom_claims` / `customClaims`; supply claims through the server-side `customClaims` handler (`SPEC10_2_custom_claims`). `Verifier` refuses a token with a non-ASCII or fold-colliding claim key (`malformed`). Exempt, MFA-protected and scope paths match on `getServletPath() + getPathInfo()`, ASCII case-insensitively, ignoring one trailing slash; a raw `%2F %5C %25 %2E` or dot segment answers `400 invalid_path`. A failure of the `OnIdentityResolved` hook, `productRoles`, `scopes` or a refused second mint after the first mint rotated the refresh token carries the rotated token and answers `503` (or the issuer's own non-401 status and code), never `401`; the carried `503` body includes `retry: true`; a carried `escort_suspended` answers `503`.
- **Deprecated (`SPEC11_4_1_ingress`):** `loginPath`, `logoutPath`, `refreshPath`, `mfaVerifyPath` and `recoveryPath` are compared on the context-relative servlet path. The full request-URI form (`/app/auth/login` under context path `/app`) keeps working in this release with a once-per-route deprecation warning and is removed in `0.63.0`, so configure the context-relative value.

## 0.61.0 — `RealmException.getMfaChallenge()` and a stale-MFA 412 for an unenrolled user is `mfa_registration_required` (SPEC §3.2, §10.4 step 4) (2026-11-13)

New `RealmException.getMfaChallenge()` returns an `AuthClient.MfaChallengeMint` (`challengeToken()`, `methods()`) from a 412's details; never null (`""` / empty list when absent or mistyped). `RealmFilter` reads through it. Additive. The relay below (formerly 0.60.1) was never published and ships here.

`RealmFilter` relays the issuer's `412 mfa_registration_required` from `POST /auth/mfa/challenge` with its enroll-scoped `mfa_challenge_token` and `methods`, instead of `mfa_required` with an empty token. Other mint errors keep the fallback; the warning reads "mfa challenge mint failed". See the root CHANGELOG.

## 0.60.0 — emailed sign-in codes and lockout-guard codes (SPEC §3.1, §X.4a) (2026-11-04)

`ErrorCode` registers `ACKNOWLEDGEMENT_REQUIRED`, `EMAIL_OTP_REQUIRES_IDENTIFYING_EMAIL`, `EMAIL_OTP_RATE_LIMITED`, `LAST_BROWSER_SIGN_IN` and `LAST_MACHINE_CREDENTIAL`. `SendLoginCodeRequest.deliveryMode` may be `"email"` (it was always passed through as a string; the Javadoc now says so). Pinned by `EmailSignInCodesTest`. See the root CHANGELOG. Additive.

## 0.59.0 — an error after a hand-over carries the newest token (SPEC §4.2, §4.2.1) (2026-11-04)

Once `AuthClient.token` has followed a hand-over (the token it holds differs from the one the caller sent), every error it throws carries the newest token it held, as the new public `RefreshHandedOverException`: lock/store failure, interrupt/cancel, wait timeout, shape-specific 4xx, 5xx, timeout. A token-level error (`refresh_invalid`, any 401) carries nothing. Hop-0 errors and same-token retries are unchanged; the 3-hop give-up stays `RefreshSupersededException`. The exception wraps the original as `getCause()` and copies its code, message, status, details and retry-after (a non-SDK original becomes `server_error`, status 0); the token is in `refreshToken()` only, never in `getMessage()`, `toString()` or serialization.

`TokenManager` now adopts and persists the token from BOTH `RefreshSupersededException` and `RefreshHandedOverException`. A refresh-sink failure is no longer swallowed: the original exception (code and status unchanged, still carrying the token) is rethrown with the save failure attached via `addSuppressed`; an `InterruptedException` from the sink re-sets the thread's interrupt status. Pinned by `V0510FixesTest` (`SPEC4_2_handover`, `SPEC4_2_1_adopt`).

### Breaking

A post-hand-over error is now a `RefreshHandedOverException`, and the original moves one level down, into `getCause()`; `getCode()`, `getHttpStatus()`, `getDetails()` and `getRetryAfter()` are copied onto the wrapper. (Corrected after release: a `catch` on a specific SDK subclass did not change here. Under a session store, `AuthClient.token` already rebuilt an in-lock error as a plain `RealmException` before 0.59.0. What is new is the `getCause()` level, and that a non-SDK original becomes `server_error`, status 0.)

## 0.58.0 — `Realm.Builder.issuerUrl` (SPEC §1, §5, §14.4) (2026-11-03)

Optional `issuerUrl`: the host the issuer stamps into `iss` (default `baseUrl`; trailing slash trimmed; blank is unset). `Verifier` gains a constructor overload taking `issuerUrl` and `realmId` (old constructors kept); `CoSigner`'s expected iss is `issuerUrl/realmId`. Every fetch stays on `baseUrl`. The iss check now runs before key resolution and requires the realm segment to equal the configured realm (`wrong_issuer` otherwise). Pinned by `IssuerUrlTest`. See the root CHANGELOG.

### Breaking

The public `Verifier` constructors with 9, 10 and 11 arguments (no `issuerUrl`/`realmId`) are REMOVED, a compile-time break (owner ruling 2026-11-03: a verifier without a realm id must not exist). The remaining 13-argument constructor throws `IllegalArgumentException("realmid: realmId required")` on a null, empty or whitespace `realmId`; before, the legacy constructors skipped the same-realm check. `Realm.builder()` is unchanged (it already requires `realmId`).

## 0.57.0 — the twelve device-authorization codes, typed `device_approval_not_allowed` (SPEC §3.1) (2026-11-03)

`ErrorCode` registers the twelve ADR-122 device codes; `device_approval_not_allowed` (R86) surfaces as the typed `DeviceApprovalNotAllowedException`. Pinned by `DeviceCodesTest`. See the root CHANGELOG.

## 0.56.0 — split dealer draws `d_ri` uniformly in `[1, lambda)` (SPEC §14.14) (2026-11-01)

`rotateSplit` no longer draws `d_ri` from `[0, 2^(bitLength(lambda)-1))`; it is uniform in `[1, lambda)` and redrawn when either half is zero. Pure split `SigningKeysClient.splitWithDRi` (package-private) is pinned by the shared `dealer` vector (`DealerTest`).

## 0.55.0 — `realm_suspended` and `tenant_suspended` (410) registered (2026-11-01)

Added `ErrorCode.REALM_SUSPENDED` / `TENANT_SUSPENDED` and `RealmException.isRealmSuspended` / `isTenantSuspended`. Before, a 410 carrying either code resolved to the status fallback. Not the 403 `TENANT_DISABLED`. Version bumped to 0.55.0 in `build.gradle.kts`; not tagged. See the root CHANGELOG.

## 0.54.0 — split signing, platform token always, login mints at /auth/token (SPEC §3.1, §14.1-§14.11; R44-R95)

Fix: The handshake route is GoFr-wrapped; lease, upload and complete are bare. Fakes now answer the issuer wire shape. See the root CHANGELOG and DECISIONS.md.

Version bumped to 0.54.0 in `build.gradle.kts`; not tagged.

R27 constant-time half-signing: the partner's `d_partner` exponentiation is a hand-written fixed-window (4-bit) Montgomery ladder over 32-bit limbs (`split/CtExp.java`, ported from `go/ctexp.go`); `BigInteger.modPow` is no longer applied to the secret (only the public `s^e` verify). Guarded by `CtExpTest` (source scan, CtExp vs modPow on 2..2048-bit moduli) and the dudect timing test (`./gradlew dudect`, tag `dudect`, excluded from `test`).

Rotation-lease ticket (issuer owner ruling C5#1, SPEC §14.5): `rotateSplit` sends the `lease_id` from the `rotation-lease` answer on the upload of the same rotation or recovery; a `409 rotation_lease_held` on the upload surfaces as the usual error and is not retried.

### Breaking
- **A user token is never the bearer (R60).** Removed: `applyBearerTrio`, the `userBearer` / `withBearer` request fields and factories (`DisableMfaRequest`, `ListAuthenticatorsRequest`, `RegenerateRecoveryCodesRequest`, `RevokeAllSessionsRequest`, `OtpVerifyRequest`, `OtpIssueRequest`, `OtpViewOptions`), `MeAuth.bearer`, and the bearer form of `listSessions` / `revokeSession`. Use `userToken` / `withUserToken(...)`, `MeAuth.onBehalfOf(jwt)` (`MeAuth` is now `MeAuth(String userToken)`), `listSessions(userToken)` or `realm.withUserToken(jwt)`. The token rides in `X-User-Token`; the platform token is always `Authorization`.
- **`ActorRequiredException extends RealmException` (R61, R86).** An actor route called with no actor is refused locally before anything is sent, and the issuer's `403 actor_required` decodes to the same type. Test with `RealmException.isActorRequired(t)`. `ErrorCode.ACTOR_REQUIRED`. A call that used to be rejected as `BAD_REQUEST` for a missing token now throws this.
- **The platform mint is `POST /auth/token` on every realm (R49, R71).** No fallback to `/auth/login`.
- **Login never surfaces an access token (R44).** `login`, `otpLogin`, `passwordLogin`, `mfaVerify`, `redeemRecoveryCode` and `acceptInvitation` drop the answer's `access_token`; a settled tenant always mints at `/auth/token` (no "token already in hand" shortcut), an unsettled one returns `accessToken() == null` until `completeLogin`.
- `FileShareOptions(kek, localDev, realm)` takes the realm id the sealed file is bound to (required with a KEK).

### Added
- Split signing (SPEC §14): `Realm.builder().split(true).shareSource(src)` (both or neither, else `build()` throws); user mints go to `/auth/token/partial` and are finished by `CoSigner` (verify-before-release); `verify` trusts only the bundle's keys, never RI's JWKS (`UNPINNED_KID` 401, `SHARE_LOAD_FAILED`); `Verifier.setKeyResolver` is the hook. `ShareSources.env(...)` (read-only) and `ShareSources.file(...)` (atomic, 0600, AES-256-GCM envelope v1). `SigningKeysClient.rotateSplit(source, RotateSplitOptions)` for rotation and recovery (no actor; read-only source throws `SHARE_SOURCE_READ_ONLY` and sends nothing). `IntegrationTokenHandler` (SPEC §14.8; `Response(status, headers, body)`). `Tenant.owner()`.

### Workload login retries a replayed assertion (SPEC §4.0.1, 2026-10-26)

`PlatformTokenManager` retries a platform login whose WORKLOAD (token-exchange) credential the issuer answers `409 assertion_replayed`: wait 1 s then 2 s, re-fetch the credential from the source each time, three attempts in all; exhausted retries throw the last `RealmException` unchanged. A static API key, any other status and any other code are never retried. Thread interruption during a backoff restores the flag and throws `RealmException(NETWORK)` promptly. New registered `ErrorCode.ASSERTION_REPLAYED`. Additive: a new constructor takes a `PlatformTokenManager.Sleeper` (injectable backoff); the existing constructors are unchanged. Why: two instances starting in the same second get the byte-identical GCP ID token and the second was rejected, crash-looping a BFF. `build.gradle.kts` version is not bumped here; the release does that.

## 0.53.0 — unique contact kinds, contact proof, invitation sign-up links (ADR-116 third amendment, ADR-117, issuer spec 0.62.0); send the sign-in code (ADR-116, issuer spec 0.61.0) (2026-10-19)

R7 + R9. The issuer routes are on `main`, not released yet. Version unchanged (the unreleased block below already covers the pending release).

### Added
- `RealmConfigResponse.uniqueKinds()` (`Optional<List<String>>`, from `config.contacts.unique_kinds`; empty Optional = key not sent, present-empty list = explicit `[]`) and the read-only `uniqueKindsReport()` (`Map<String, UniqueKindReport(valuesOnMultipleMemberships)>`; empty map = unknown, never zero).
- `realm.config().update(patch, confirmLockout)`: `true` sends the QUERY parameter `?confirm_lockout=true`. The one-argument `update` is unchanged.
- `realm.me().sendContactProof(contactId, deliveryMode, auth)` → `ContactProofSent(delivered)` and `confirmContactProof(contactId, code, auth)` → `ContactProofConfirmed`. Neither is retried. `realm.me().listContacts(auth)` → `Paginated<MeContact(id, kind, value, verified, tenantId)>` (`GET /me/contacts`, issuer spec 0.63.0): the caller's own active contacts, each id one `sendContactProof` takes.
- `realm.auth().inspectInvitation(token)` → `InvitationInspection`; `realm.auth().acceptInvitation(AcceptInvitationRequest)` → the same `Session` as `passwordLogin` (an MFA challenge arrives as the same `mfa_required` error; never retried); `realm.tenants().invitations().resend(tenantId, inviteId)`.
- 17 newly REGISTERED `ErrorCode`s (`UNIQUE_KIND_LOCKOUT`, `UNIQUE_KIND_DUPLICATES`, `INVALID_INVITATION_TOKEN`, `CONTACT_NOT_FOUND`, `CONTACT_CHANGED` and the rest of SPEC section 3.2's new set). `invalid_config_value` and `identifier_collision` already ship and stay unregistered (they arrive as `details.server_code`).

**Send the sign-in code (ADR-116, issuer spec 0.61.0).**

SPEC §X.4a, §3.1, §6.5. The issuer route is not released yet.

### Added
- `RealmException.getRetryAfter()` → `Optional<Duration>`: the server's `Retry-After` (delta-seconds or HTTP-date) on any non-2xx; empty when absent, unparseable or non-positive. SPEC §3.
- `realm.auth().sendLoginCode(SendLoginCodeRequest)` → `SendLoginCodeResponse(sentIfRegistered)`: `POST /auth/otp/send-login` with the platform token; `onBehalfOfIp` rides as `X-On-Behalf-Of-IP`. Decodes the BARE 202 body.
- `ErrorCode.SIGN_IN_IP_RATE_LIMITED`, `INVALID_ON_BEHALF_OF_IP`, `METHOD_NOT_ENABLED`; helpers `RealmException.isSignInIpRateLimited`, `isDeliveryUnavailable` (reads `details.server_code`; `delivery_unavailable` stays unregistered).
- `RealmConfigResponse.PhoneOtpConfig.signInPerIpPerHour` (0 when the issuer did not send it); the two-argument constructor is kept.

### Changed — BEHAVIOUR CHANGE
- `method_not_enabled` is now REGISTERED (owner ruling 2026-10-18). It already ships as a `400` on the ADR-094 domain-SSO routes, where it used to arrive with `details.server_code == "method_not_enabled"`. It now lands on `getCode()` (`METHOD_NOT_ENABLED`) and is no longer copied into `details.server_code`. A caller branching on `details.server_code` must switch to the code.

## 0.52.0 — bring-your-own phone-code delivery (ADR-115, issuer spec 0.60.0) (2026-10-17)

At Go `0.68.0` parity; `build.gradle.kts` carries `0.52.0`. Issuer ADR-115 (bring-your-own phone-code delivery); the issuer release that serves these routes is spec `0.60.0`. SPEC §3.1, §4.1.4a, §6.5, §6.16, §X.1.

### Added
- `IdentityProvidersResponse.phoneChannels()` (`phone_channels`; null = absent, empty = none working) and `offersPhoneLogin()`.
- `OtpIssueRequest.DELIVERY_MODE_WHATSAPP`.
- `realm.messaging()` (`MessagingClient`, `TwilioChannel`, `WhatsAppChannel`, `MessagingChannel`, `MessagingDeleteResult`) for `/platforms/{id}/messaging/{channel}`. Secrets are write-only and redacted in `toString`.
- `RealmConfigResponse.phoneOtp()` / `PhoneOtpConfig` for the `phone_otp` config group.
- Four newly REGISTERED `ErrorCode`s with `RealmException` predicates: `INVALID_CHANNEL_CONFIG`, `CHANNEL_VALIDATION_FAILED`, `CHANNEL_NOT_CONFIGURED`, `PHONE_OTP_RATE_LIMITED`. `delivery_unavailable` stays unregistered and carries `channel` in details.

### Changed — source-compatibility note
- The records `OtpIssueResponse` and `IdentityProvidersResponse` gained a component. The previous constructors are kept, so `new` call sites compile, but **record deconstruction patterns over either record no longer compile** (arity changed).

## 0.51.0 — Go parity: session surface, `USER_SUSPENDED` / `ESCORT_SUSPENDED` (2026-10-16)

Taxonomy parity with go `0.66.0` and the go `0.63`-`0.64.2` session surface. `build.gradle.kts` carries
`0.51.0` (spec `0.59.0` parity, owner ruling OP-3). The ts/java publish hold was lifted by the owner on
2026-10-16 ("all SDKs at par"), and this version was published that day.

### Added
- `tenant_disabled` (403: the org the token is for is suspended or deactivated; the session is NOT ended) is a registered `ErrorCode.TENANT_DISABLED`, with the predicate `RealmException.isTenantDisabled(Throwable)`. Java's `RealmFilter` never ends a session on `user_suspended` / `tenant_disabled` and relays them with the issuer's status; the one relay that rewrites a status is `escort_suspended` (see below).
- `User.joinedVia()` / `joinedViaDomain()` (wire `joined_via` / `joined_via_domain`) plus `JoinedVia` enum via `User.joinedViaKind()`; an unrecognised wire value resolves to `JoinedVia.UNKNOWN` and the raw string is kept.
- `UserListOpts.joinedVia` / `emailDomain` filters (query `joined_via`, `email_domain`, sent only when set).
- `UsersClient.bulkUpdateStatus(tenantId, userIds, BulkStatus)` -> `POST /tenants/{id}/users/bulk-status`, returning `BulkStatusResult` with per-id `BulkStatusOutcome` (unknown outcome -> `UNKNOWN`).

- `TenantsClient.detachDomain(platformId, tenantId, domain[, DetachOptions])` -> `DELETE /platforms/{pid}/tenants/{tid}/domains/{domain}` and `OriginsClient.delete(realmId, originId[, DetachOptions])` -> `DELETE /platforms/{id}/origins/{originId}`. `?sign_out=true` is sent only when `DetachOptions.signOut()` is set; `OriginsClient.delete` also drops that realm's cached allowlist.

- The old 7-arg `User` and 3-arg `UserListOpts` constructors remain.

- `RealmException.isUserSuspended(Throwable)` / `isEscortSuspended(Throwable)`, matching `isTenantDisabled` and go `IsUserSuspended` / `IsEscortSuspended`.
- `RealmFilter`: `escort_suspended` (403 upstream, the BFF's own escort account) is shown to the SPA as 503, mirroring go `relayStatus`; `user_suspended` / `tenant_disabled` are relayed with the issuer's status and code and never end the session.
### Added — ADR-111 credential reset + ADR-104 R-e `revoked_sids` (go 0.65.0 / 0.66.0 parity; owner ruling 2026-10-16: close before publishing)
- `AuthClient.inspectPasswordReset(token)` -> `PasswordResetInspection(expiresAt)` and `AuthClient.consumePasswordReset(token, newPassword)` -> `PasswordResetConsumed(revokedSids)` (SPEC §4.10). The consume is sent exactly once (new `HttpTransport.Request.noRetry()` skips the EOF re-send): a replay answers `reset_token_used` though the password WAS set. It mints no session.
- `UsersClient.sendPasswordReset(tenantId, userId)` -> `PasswordResetSent(status, to, expiresAt)` (`to` is masked by the issuer) and `UsersClient.setCredentials(tenantId, userId, SetCredentialsRequest)` (SPEC §6.3; an empty field is not sent).
- `PasswordLoginRequest.newPassword` / `withNewPassword(...)`: change at sign-in after `403 password_must_change` (SPEC §4.1.8); sent as `new_password` only when non-empty. The old 4-arg constructor remains. `toString()` of the password-bearing request records prints no secret.
- `realm.me().setPassword(SetPasswordRequest, MeAuth)` -> `PasswordSet(status, revokedSids)` (`PUT /me/password`, both /me lanes).
- `IdentityProvidersResponse.passwordPolicy()` (`password_policy`, new `PasswordPolicy(requireVerifiedEmail)`): `null` = absent, never `false`, and omitted on re-serialisation. The old 3-arg constructor remains.
- Ten registered `ErrorCode`s: `password_unchanged`, `password_change_not_required`, `reset_link_required`, `no_verified_email`, `verified_email_required`, `reset_throttled`, `reset_token_invalid`, `reset_token_expired`, `reset_token_used`, `reset_token_superseded`. `password_must_change`, `password_too_short` and `password_too_long` are deliberately NOT registered (SPEC §3.1): they stay on `details.server_code`. `scripts/taxonomy-parity.py` no longer carries exceptions for them.
- ADR-104 R-e: `passwordLogin` (with `newPassword`), `consumePasswordReset` and `me().setPassword` read `revoked_sids` and write each sid into the session store exactly as `logout` does (store writes detached and bounded at 2s, an error is logged and never thrown), so the next request carrying one of those sessions is refused. Exposed as `Session.revokedSids()` / `PasswordResetConsumed.revokedSids()` / `PasswordSet.revokedSids()`; empty for an absent, empty or malformed field. The wrapped routes (`/me/password`, the reset routes) are decoded from `{"data":{...}}` only; `/auth/login` is bare.
- `Session` gains a `revokedSids` component (never serialised); the old 20-arg and 19-arg constructors remain, so POSITIONAL construction still compiles, but adding a record component is NOT fully compatible: record deconstruction patterns on `Session` stop compiling, `equals`/`hashCode` now include the new component, and the canonical constructor's binary signature changes (see Breaking).
- Every write (POST/PUT/PATCH/DELETE) is now sent exactly once, as in go (`go/http.go` has no retry loop); only GETs keep the EOF re-send. Before, `passwordLogin` with `newPassword` and `me().setPassword` could be replayed after a dropped connection (a replay presents the now-dead password and loses the first reply's `revoked_sids`), and `sendPasswordReset` could mail twice. `Request.noRetry()` stays for explicitness. A dropped connection on a write now surfaces as `NETWORK` instead of being masked.
- A malformed `expires_at` in a `sendPasswordReset` / `inspectPasswordReset` reply is a `RealmException` (`SERVER_ERROR`), not a `DateTimeParseException`.
- `toString()` of the credential-bearing records (`Session`, `TokenRequest`, `TokenResponse`, `LoginRequest`, `LogoutRequest`, the MFA/OTP request and response records, `MeAuth`, `Credential`, `UserAPIKey`, `APIKey`, `RefreshOutcome`, ...) prints no token, password, code or secret; a test discovers every such record and fails on a leak.
- INTERNAL, no stability promise: `AuthClient.sessionIds` is `public` only because `MeClient` (another package) shares it; `gofrData` and `revokeLocally(List)` are now package-private.

### Added — Go parity for the v0.63 session surface (go 0.64.0 – 0.64.2, owner ruling 2026-10-16: "all SDKs at par")
- `AuthClient.redeemRecoveryCode(RedeemRecoveryCodeRequest)` (SPEC §4.3a, `POST /auth/mfa/recovery`), `Session.reenrollRequired()` (wire `reenroll_required`), and a distinct `AuthFlow.MFA_RECOVERY` (`"mfa_recovery"`, never `MFA_VERIFY`) for the identity-resolved hook.
- Middleware recovery route: `MiddlewareConfig.Builder.recoveryPath(...)` (SPEC §10.1 step 5a). OPT-IN with NO default; an unset path serves nothing. Takes the same per-session refresh lock as the MFA-verify route and stores the same `mfa-verify` outcome; the response is the MFA-verify body plus `reenroll_required`.
- Optional `refreshToken` on `MFAVerifyRequest`, `MfaVerifyOtpRequest` and `RedeemRecoveryCodeRequest` (go 0.64.2, SPEC §4.3/§4.3a): when set, the direct call takes the per-session lock, waits for it, and stores the `mfa-verify` outcome under that key, also when the post-verify mint failed after the issuer rotated. Never sent on the wire. The middleware handlers do NOT set it (the lock is not re-entrant; pinned by a test).
- `AuthClient.token(...)` and therefore `TokenManager` serialise on the same lock when given a refresh token (go 0.64.2): a concurrent identical request adopts the winner's result; a different request retries on the winner's ROTATED token (never the spent one); only token-level outcomes (`refresh_invalid`, any 401) are shared across request shapes. The give-up after three hand-overs is a typed `RefreshSupersededException` (503 `server_error`) whose `refreshToken()` is redacted from `getMessage()`, details and `toString()`. `TokenManager` adopts that token. `AuthClient.tokenUnlocked(...)` is the unlocked mint for a caller that already holds the lock.
- `MemorySessionStore` sweeps expired locks, outcomes and marks on its write paths instead of leaking keys nothing reads again (go 0.64.2).

### Fixed
- An outcome-store READ error on the middleware refresh route, and in `AuthClient.token`, now answers `503 server_error` ("session store unavailable") and NEVER re-mints: minting could re-present a spent refresh token, which the issuer treats as reuse and revokes the session (go 0.64.2). A waiting loser still keeps polling, because it never mints.
- Cancellation shape (SPEC §6.7.2, go 0.63.1 parity; owner ruling 2026-10-16). `TokensClient.isRevoked` no longer fails OPEN when the client hangs up: an interrupted request thread made a driver that honours interruption throw, and the throw was read as "store down". Every `TokensClient` store call (`isRevoked`, `revokeSession`, `recordRefresh`, `evict`, and the org-session-mode read) now runs on a thread detached from the request, bounded at 2 s, and the caller's interrupt status is restored afterwards. A hung store still fails open after 2 s, as before.
- The MFA routes now store the rotated token and hand it to the client when the issuer rotated but the derived-claims mint failed (`LoginMintException`), as Go does.

### Fixed (security) — `exemptPaths` glob
- A mid-pattern `**` kept no segment boundary, so `/a/**/b` also matched `/ab` and `/a/xb`: an `exemptPaths` entry exempted paths it never named (fail-open). It now matches `/a/b`, `/a/x/b`, `/a/x/y/b` and none of `/ab`, `/a/xb`, `/axb`; `/x/**` matches `/x`, `/x/`, `/x/y` but not `/xy`; `/**` matches everything. Same table in go and ts.

### Fixed — review of the session surface before publishing
- Partner hooks (`ProductRolesHandler`, `ScopesHandler`, `IdentityResolvedHandler`) run on the CALLING thread again, as in 0.50.0, on the refresh route, the MFA routes and direct MFA calls given a `refreshToken`; only the issuer HTTP call and the session-store I/O are detached (a hook reading `SecurityContextHolder`, MDC or a request-scoped bean broke on the pool thread). A hook cannot be cancelled: the 10 s budget is checked before each issuer call, not inside the hook.
- The middleware MFA verify and recovery routes call the issuer detached under the 10 s budget, as Go does, so a hang-up mid-verify no longer leaves a rotation with no stored outcome (the next refresh would present the spent token and revoke the session).
- The lock acquire, release and outcome writes run detached and bounded (2 s), on a thread that does not carry the caller's interrupt.
- The detached pool is bounded (default 256 threads, `Realm.Builder.maxDetachedThreads(int)`) and its threads are named `realmid-detached-N`. A full pool behaves as a timeout: fail open on the revocation read, 503 `session store unavailable` on lock and outcome paths.
- One bearer check shares ONE 2 s budget across the session-state read and the org-session-mode fetch (it could take 7 s).

### Internal, no stability promise
`AuthClient.tokenUnlocked`, `AuthClient.setSessionStore`, `session.Detached`, `session.SessionLocks` and `session.RefreshOutcome` are `public` only because the middleware, tokens and auth packages share them. They are not part of the SDK's API and may change in any release. Partners call `AuthClient.token`.

### Breaking (when this releases) — the SPEC front matter's list, for java
- **Records gained components** (constructor arity, record patterns and `equals` change; the old constructors of `User`, `UserListOpts` and `LogoutRequest` remain): `User` (`joinedVia`, `joinedViaDomain`), `UserListOpts` (`joinedVia`, `emailDomain`), `LogoutRequest` (`all`), `MFAVerifyRequest` and `MfaVerifyOtpRequest` (`refreshToken`), `Session` (`reenrollRequired`, `revokedSids`). Code that deconstructs these with record patterns or constructs them positionally must be updated.
- **§5.1** `verify()` refuses an absent or blank `sub` as `malformed` (401).
- **§5.1.1** `verify()` refuses a token whose header `typ` is absent or not `JWT`/`at+jwt`/`application/at+jwt`, and any token carrying an `events` claim. Partner test fixtures that build a header without `typ` start failing.
- **§6.7 / §6.7.5** Session state is keyed on the session (`sid`, else `jti`) behind a `SessionStateStore` the partner MUST pass: `Realm.Builder.build()` FAILS without one. `markRevoked` / `revokeOnLogout` revoke every access token of the session.
- **§6.7.6** The ADR-041 `RevocationCache` keys `revoke`/`isRevoked` on the session key too.
- **§10.1 step 3** The logout route (and `auth.logout`) revokes the session named by the issuer's response `sid`, else a verified UNEXPIRED bearer; `revoked_sids` for `all`.
- **§10.1 steps 4a/4b** The refresh route is single-flight per presented refresh token; a rotating refresh refuses older access tokens (`iat < T`) per org (`concurrent`) or per session (`exclusive`); responses gain `org_session_mode`. BREAKING for a client that holds one access token per tab.
- **§10.1 step 6a** The middleware runs the logout check on every bearer request (`401 unauthorized` + `revoked: true`).
- **§10.2 path syntax** `/x/**` matches the bare `/x`: an `exemptPaths` entry `/x/**` now ALSO exempts `/x`. `{name}` works in `mfaProtectedPaths`; `exemptPaths` stays literal.
- **§11.4 / §11.4.1 / §11.5.1** `ScopeDecision.missing` lists the full scope set on an `anyOf` denial; `{name}` in a `ScopeRule` path matches one non-empty segment; optional `writeDenied` hook.
- **This pass** `AuthClient.token(...)` with a refresh token now takes the per-session lock (behaviour change for a direct caller: a concurrent request is deduplicated or retried on the rotated token, and a store outage answers 503 instead of minting). The `Session` record gained a component (`reenrollRequired`); the old 19-argument constructor remains.
- `user_suspended` becomes a registered `ErrorCode`. Before, it arrived as `FORBIDDEN` with `server_code = "user_suspended"`; a registered code lands on the code and leaves `server_code`. Branch on both during migration.

## 0.50.0 — lockstep release with issuer `v0.126.0` / spec `0.48.0`, no code change (2026-09-21)

No behaviour change and no API change. Released in lockstep with the issuer's
2026-09-21 audit batch and ADR-108, which altered no wire value; spec `0.48.0` is
carried by the issuer's `password_login_enabled` knob, and this SDK does not type
`RealmConfig`. See the monorepo `CHANGELOG.md` for the full reasoning.

## 0.49.0 — `membership_not_found` enters the taxonomy (2026-09-18)

### Added — `membership_not_found`

The issuer emits `membership_not_found` (404) at three sites in
`internal/httpapi/me_memberships.go` — the ADR-092 D5 self-service membership
routes — and no language's taxonomy declared it, so `mapErrorResponse` fell back
to the HTTP status and every caller received a generic `not_found`.

Worse, the TypeScript SDK's `MembershipActionCode` union had listed the code by
NAME for releases. A partner is told to branch on a code the SDK then flattens:
they write the branch, test it against a mock, and it never fires in production.
That is the same shape `last_owner` had.

Like `platform_not_found`, it NEVER distinguishes "not yours" from "never
existed" — both answer identically on purpose, and that is a security property.

`scripts/taxonomy-parity.py` holds the three languages equal.

## 0.48.0 — `onIdentityResolved`, the pre-derived-claims identity hook (2026-09-05)

### Added

`Realm.Builder.onIdentityResolved(IdentityResolvedHandler)` — a new,
side-effecting hook that fires once identity and tenant are settled,
immediately before `ProductRolesHandler` and `ScopesHandler` resolve. It
closes the gap `docs/design/pre-mint-hook.md` documents: a partner who seeds
their own local user row inside a post-auth reconciler had no seam before the
resolver ran, so a brand-new user's first login minted a scope-less token.

- **Fires on every lane that resolves the derived claims, refresh included**
  (design doc §4/§11a OQ-1): `login`, `otpLogin`, `passwordLogin`, `mfaVerify`
  (`mfaVerifyOtp` delegates and fires once, not twice), `completeLogin` (once
  per settled tenant — a later tenant switch fires again, for the new
  tenant), and `AuthClient.enrichRefreshMint`. It does NOT fire on a
  multi-tenant login that has not yet been settled, on `Auth.token` called
  directly, or on any credential-bootstrapped (API-key / platform-key /
  ADR-057) lane, where there is no user identity to resolve at all.
- **The handler's error refuses the mint, unconditionally — no fail-open
  configuration knob.** A partner who wants best-effort behaviour catches
  their own error and returns normally. On the login lanes the error rides
  the existing `LoginMintException` anchor exactly as a
  `ProductRolesException`/`ScopesException` would; it can only fail the
  DELIVERY of a session, never the authentication itself — the issuer has
  already created the session by the time this runs.
- **NOT retried** (unlike `ProductRolesHandler`/`ScopesHandler`'s 3-attempt
  policy) — exactly one invocation per derived-claims resolution. The handler
  must therefore be idempotent: a retried login, or a tenant switch, re-fires
  it.
- **No synthetic timeout or deadline race.** The SDK cannot bound
  `ScopesHandler`'s execution today either, so bounding only the new hook
  would be theatre; the hook runs on the caller's own context/thread with no
  interruption.
- **One behaviour change, reaching zero current consumers**: on the refresh
  lane, an unreadable JWT subject now REFUSES the refresh instead of
  degrading silently — but only when `onIdentityResolved` is configured.
  Nobody could have configured a handler that did not exist before this
  release, so no existing integration is affected.
- `IdentityResolvedEvent` carries `flow`, `realmId`, `tenantId`, `userId`
  (the JWT `sub` — a per-membership `users` row id, not a person),
  best-effort `role`/`email`/`displayName`. It carries NO access token, NO
  refresh token, and no request object — see the Javadoc for why. Being a
  Java record, it is immutable by construction (no Go-style mutation hazard
  to guard against).
- **`Realm.withUserToken`'s copy constructor carries the new handler**,
  exactly as it already does for `productRoles`/`scopes` — a dedicated test
  (`IdentityResolvedWithUserTokenTest`) pins this, since a dropped field here
  produces no compile error and no exception, only a hook that silently never
  fires on the BFF lane.
- Purely additive: `Realm.Builder` gains one method, `AuthClient` gains a
  backward-compatible constructor overload. No middleware file changed —
  `MiddlewareConfig`/`RealmFilter` are untouched, per the design doc's ruling
  that this seam belongs on the realm, not the middleware.

## 0.47.1 — issuer v0.121.0's two role-template seat-check codes, plus `overrideSeated` overloads (2026-09-05)

### Documented — `role_template_seated` / `role_template_seat_check_failed`

Issuer v0.121.0 added two refusals on `PATCH`/`DELETE
/platforms/{id}/role-templates/{templateId}`, and they are NOT interchangeable:

- `role_template_seated` (409) — principals are currently seated at this
  template; the write was refused. RECOVERABLE — retry with
  `?override_seated=true` (audited).
- `role_template_seat_check_failed` (503) — the seat count could not be TAKEN
  at all ("could not tell" must not read as "none"). ⚠️ UNCONDITIONAL: unlike
  `role_template_seated`, `override_seated=true` does NOT rescue it — there is
  no count to override, only an inability to compute one.

Neither code joins the general `ErrorCode` union — matching the existing
`role_template_exists` / `role_template_not_found` / `role_authoring_retired`
family, none of which is registered there either, in any of the three SDKs. A
caller reads the raw code from `exception.getDetails().get("server_code")`,
the same seam `ErrorEnvelopeTest` already exercises for `role_owner_only`.
`RoleTemplatesClient.update`/`.delete` document both codes and the override
distinction in Javadoc; two new tests in `RoleTemplatesClientTest` assert the
codes arrive via that existing fallback. No functional change — the generic
unknown-code handling already carried them.

### Added (same-day follow-up, owner ruling) — `overrideSeated` overloads

An SDK must not report an error whose stated remedy is unreachable through
it: `role_template_seated` names `?override_seated=true` as its remedy, and
until this addition nothing in the Java SDK could send it.
`update(String, RoleTemplatePatch, boolean)` and `delete(String, boolean)`
overloads were added, mirroring `RolesClient.delete(String, String
migrateTo)`'s existing convention of a delegating short overload. The
existing `update(String, RoleTemplatePatch)` and `delete(String)` signatures
are unchanged and now delegate to the new overloads with `false` — no
existing call site breaks. Sent ONLY as `override_seated=true`; the issuer
accepts no other value as meaningful, so `overrideSeated=false` and the
delegating short overload both produce the identical wire request (parameter
absent). Does **not** rescue `role_template_seat_check_failed` (503) — that
refusal stays unconditional, and the Javadoc says so beside the flag.
`updateSendsOverrideSeatedOnlyWhenRequested` and
`deleteSendsOverrideSeatedOnlyWhenRequested` confirmed red first (compile
failure against the pre-change signatures), full `./gradlew build` green.

## 0.47.0 — ADR-041's revocation cache finally lands in Java, plus ADR-107 (2026-09-04)

### Added — `RevocationCache`, which Java never had

go and ts shipped ADR-041's jti denylist with that ADR. **Java shipped
nothing**, so a Java partner had no stop-the-bleed between "the user clicked
logout" and the access token's stateless natural expiry — up to
`access_ttl_seconds`, 900s by default — and nothing in the API said so.

It stayed invisible because nothing failed, the interface was absent from every
place rather than one, and `TokensClient.isRevoked` sits one package away doing a
different job. It surfaced only because ADR-107's rationale asserted that
widening this interface would break Java silently — an argument about a thing
that was not there.

`dev.realmid.sdk.revocation.{RevocationCache, MemRevocationCache}`, consulted by
the verifier after signature and claim checks and BEFORE the ADR-107 authority
check. Fails closed. `Realm.builder().revocation(...)`; `logout` pushes the jti
when `LogoutRequest.accessToken` is set, best-effort by design.

The tests assert the CONSULTATION, not the cache, verified by mutation: stubbing
the verifier's branch fails them. A published interface the verifier never reads
would be worse than the honest absence.

### Added — `AuthorityCache` + `token_stale` (ADR-107)

Subject-keyed staleness marker storing a `notBefore` timestamp, beside the jti
denylist rather than replacing it. `Realm.builder().authority(...)`,
`realm.notifyAuthorityChanged(new AuthorityChange(sub, Intent.DEMOTED))`, and
`ErrorCode.TOKEN_STALE`. `TokenManager.handleStale` caps the forced refresh at
once per token — the loop-breaker.

### Fixed — `ErrorCode.LAST_OWNER`

The issuer's `409 last_owner` was named by doc comments and declared by no
taxonomy, so it reached callers as a generic `conflict`.

## 0.45.0 — the pagination envelope, and the two new input-validation codes (2026-09-03)

### Added — the pagination envelope is no longer discarded, and two new error codes

- **Four list methods returned a bare array and threw the envelope away**:
  `sources.list`, `serviceAccounts.list`, `userApiKeys.list` and
  `apiKeys.list`. They now return the pager, so a caller can page AND detect
  truncation. Every field the issuer's S4/S5/S6 releases added was previously
  discarded before any caller could see it.
- `has_more` is the terminator, **ahead of** `next_cursor`. **Absent is NOT
  false** — it is derived from `next_cursor`, which is correct for every
  endpoint predating the field. Re-encoding pins `has_more: false` as an
  explicit `false`, not a dropped key.
- **New error codes `invalid_cursor` and `invalid_limit`** (issuer `v0.118.x`
  rejects malformed `?cursor=`/`?limit=` with a `400` instead of absorbing it).
  Registered in the taxonomy AND covered by a test asserting the code ARRIVES
  on a decoded error — a registry proves the constant exists, only that proves
  a caller can branch on it.
- Guarded by a **decode → RE-ENCODE round-trip test**. A decode-only assertion
  passes whether or not a field is carried onward, which is exactly how
  `go/v0.53.0` silently deleted `credential_methods`.
- An unset `limit` is OMITTED from the query string rather than sent as
  `limit=0`, which the issuer now rejects. Pinned by a test on the serialised
  URL, not on the intent of the code.

## 0.44.0 — derived claims are resolved at EVERY mint, refresh included (2026-09-01)

### Added — `Realm.Builder.scopes(ScopesHandler)`

The `scope` twin of `productRoles(ProductRolesHandler)`. It resolves the
PARTNER's own ADR-097 scope strings for a principal in one org and the SDK mints
them onto the access token's `scope` claim, SPACE-DELIMITED on the wire.

Same contract as `ProductRolesHandler`, deliberately: side-effect freedom is
required (the SDK retries, so the handler must be a pure read), the retry budget
is the SHARED one — 3 attempts, ~50ms then ~150ms — and an empty or null result
mints NO claim rather than an empty one. A handler failure REFUSES the mint as a
`ScopesException`, which is deliberately NOT a `RealmException`: "your scope
handler failed 3 times" and "RealmID refused your mint" are different incidents
and must not look alike in your logs.

⚠️ **The empty rule is NOT uniform and must not be harmonised.** `productRoles`
and `scope` key on EMPTINESS; `rolePermissions` keys on NULL, because an empty
non-null list is a real instruction ("this role confers nothing here") that the
issuer answers with a 403.

⚠️ **Use the handler, not `TokenRequest.scope`, for anything that must reach
human sessions.** The per-call field only covers mints you write by hand; in a
BFF deployment `RealmFilter` builds the request itself, so the per-call field
never reaches the lane humans actually use.

### Fixed — `product_roles` and `scope` were dropped one access-TTL into every session

`AuthClient.mintProductRoles` had two call sites, `login` and `completeLogin`,
and BOTH are login lanes. Nothing resolved on refresh: `RealmFilter.handleRefresh`
minted with `new TokenRequest(candidate, tenantId, custom, null)` alone. So a
BFF-fronted session carried `product_roles` for one access-TTL and then lost it
for the rest of its life — while `ProductRolesHandler` promised in writing that
it "runs on EVERY mint, refresh included, and nothing caches".

`scope` had the same hole with a sharper edge. The issuer NEVER stores `scope`
on a session (deliberately, so it cannot go stale), so an unrequested claim is an
ABSENT one and `Scopes.scopesFrom` reads absence as no granted authority — a
`ScopePolicy` gate therefore starts denying EVERYTHING about one access-TTL into
every session.

`RealmFilter`'s refresh lane now resolves both. The order is mint → read the
`sub` from the returned access token LOCALLY (no network, no verification round
trip) → resolve → re-mint against the ROTATED refresh token, because the refresh
lane has no user id until a token comes back.

**The second round trip is OPT-IN with the feature**: with no handler registered
the refresh mints exactly ONCE, and a test asserts the mint COUNT rather than
just the body. It is also skipped when both handlers return nothing, since the
re-mint could only reproduce the token already in hand.

### Added — `AuthClient.enrichRefreshMint(TokenResponse, String)`

The seam `RealmFilter` calls. Public because Java has no cross-package internal
visibility, and useful directly if you run your own refresh lane.

⚠️ **`TokenManager` is deliberately NOT enriched**, matching the Go SDK. It is
the single-identity daemon lane, where the caller holds one refresh token
out-of-band; the derived claims belong to the human-session lane the middleware
fronts. If you want them there, call `enrichRefreshMint` yourself.

### Compatibility

Source- and binary-compatible. `AuthClient` gains a 5-argument constructor and
keeps the 3- and 4-argument ones; `Realm.Builder` gains `scopes(...)`; no record
component and no canonical constructor changed.

## 0.43.1 — the discovery response carries `credential_methods` (2026-09-01)

### Fixed — the discovery response no longer DELETES `credential_methods`

`IdentityProvidersResponse` had no field for it, in all three SDKs. The
reference BFF does not read discovery — it DECODES the issuer's response into
that type and RE-SERIALISES it to the browser — so the field was dropped in
transit, silently, with no error at any layer.

⚠️ **The effect was that ADR-103/104 credential sign-in was unreachable from
any BFF-fronted console**, which is precisely the failure `credential_methods`
was designed to prevent. The issuer advertised it correctly, `@realm-id/web`
mapped it, `LoginPage` rendered from it — and the SDK in the middle deleted it.

Proven end-to-end against a live stack before and after: straight from the
issuer the response carries `credential_methods: ["password"]`; through the BFF
it was ABSENT.

Every layer's own tests passed over this. The issuer's integration suite
asserts the issuer EMITS it; the console's unit tests assert the screen renders
GIVEN it; nothing asserted it SURVIVES the hop between them. The new guard is a
decode → re-encode round trip rather than a decode-only assertion, because
reading a field back off a struct you just populated passes whether or not the
field is carried onward. Mutation-verified: tagging the field `json:"-"` turns
it red.

Absent still means "the server did not say", never "none" — a second test
asserts an omitted field is not re-emitted as an empty list.

⚠️ `IdentityProvidersResponse` is a record, so its canonical constructor
gains a component. Deserialisation is unaffected; code CONSTRUCTING one
directly (test doubles, fakes) must pass the new argument.

## 0.43.0 — BREAKING: `login` mints, and user API keys lose their org scope

### BREAKING — `login` MINTS now (ADR-102 D10)

Once the tenant is settled, `login` follows `/auth/login` with a `/auth/token`
mint, and the new `productRoles` handler runs there.

- **Single tenant** → mints immediately; one call, as today.
- **Several tenants** → does NOT mint. The tenant list and the refresh token come
  back; your app presents the choice and calls `completeLogin` on selection.
- ⚠️ **Do NOT settle the multi-tenant branch with `selectTenant`.** Its
  `tenants[0]` fallback would mint for an ARBITRARY tenant and resolve THAT
  tenant's roles — a silent wrong answer, not an error.
- **The `412 mfa_required` gate now surfaces from `login`**, where it previously
  surfaced from your own `token()` call. That is the visible half of the change.
- A CHANGED entry point rather than a new one, deliberately: a `loginAndMint`
  would have been non-breaking and would have left the default wrong — every
  consumer who never knew to re-mint keeps the role-blind token.
- **The session `login` created is NOT discarded when the mint fails.** It is the
  recovery anchor: a handler failure is often tenant-specific, so the user can
  choose a different org and mint without re-authenticating.
- **No handler + an access token already in hand costs NO extra round trip**, so
  consumers who never adopt the claim pay nothing.

### Added — `product_roles`, the partner's role NAME on the token (ADR-102)

- A `productRoles` handler `(tenantId, userId) -> string[]`, wired where each
  language wires a realm-level hook (Go a `Config` field, TS a config property,
  Java a `Realm.Builder` method).
- ⚠️ **SIDE-EFFECT FREEDOM IS A CONTRACT.** The SDK calls it an unspecified
  number of times per mint (it retries), so it MUST NOT write, bill, audit or
  emit. A partner logging "role resolved" inside it will see triple entries.
- **No handler → claim omitted, no error.** **Empty or nil → claim omitted, not
  `[]`**: absent and empty must mean the same thing, since every token issued
  before ADR-102 has no claim at all.
- **An error RETRIES (3 attempts, ~50ms then ~150ms) then REFUSES the mint.**
  Minting anyway would say "this principal has no product roles", which is
  indistinguishable from the truth for a principal who genuinely has none — a
  silent under-grant that surfaces as a 403 storm in YOUR product with a 200 in
  our logs. The failure is a distinct SDK error wrapping yours, never a
  `RealmError`: your outage and ours are different incidents.
- It runs on EVERY mint, refresh included. Nothing caches — that freshness is the
  whole advantage over `customClaims`.
- ⚠️ `scope` carries AUTHORITY; this carries a NAME. Do not branch authorization
  on it, and do not confuse it with the `role` claim, which is RealmID's OWN
  vocabulary and a trusted authorization lookup key on the direct-bearer lane.

### Added — cross-language parity that D10 depends on

`needsTenantChoice`, `selectTenant` and `TenantRef.mfaRequired` existed **only in
Go**. A hand-mirrored surface with a hole in it is how the hole survived; D10's
multi-tenant branch depends on all three, so closing the gap was a prerequisite
rather than a tidy-up.

### BREAKING — user API keys are bound to ONE org (ADR-105)

- `orgScope` / `org_scope` and `orgIDs` / `org_ids` are **removed** from the
  write payload, the row shape and the exported types. The row carries `orgId`:
  the minting principal's own tenant, never client-supplied.
- `org_scope: "all"` (every org in the realm the holder belongs to, forward
  inclusive) is deleted along with the realm knobs that gated it.
- A caller needing N orgs mints N keys — strictly better, because revoking one
  then revokes one.
- Measured before deciding: **prod held 0 `user_api_keys` rows**. Zero rows is
  not zero surface, though — the types break.
- ⚠️ The empty-intersection refusal is now **unconditional**: the narrowing used
  to be per-org and the error named which, but a key has one org now and there
  is no "try another org" recovery to point at.

### Added — phone login parity (ADR-103)

- `deliveryMode` accepts `"email"` and `"sms"` alongside `"view_bff"`, with
  constants in all three languages.
- ⚠️ For `purpose=login` the mode decides **who may be authenticated**, not
  merely how the code travels: `view_bff` is read by the PARTNER, so it
  authenticates `kind=service` subjects only; `sms` is read by the SUBJECT, so it
  authenticates any kind; `email` is refused.
- No fallback between the RI-delivered modes.

### Added — native username/password login (ADR-104)

- `passwordLogin` / `PasswordLogin`, taking `identifier` + `presented` +
  optional `tenantId`.
- `identifier` may be an email, an E.164 phone, or a **username**, classified
  ONCE by the issuer.
- ⚠️ **`tenantId` is load-bearing for a username.** Usernames are unique per
  TENANT, not per realm. Explicit wins over the host-derived tenant; neither
  yielding one is `400 tenant_required`, a NAMED code rather than a credential
  failure.
- `403 password_must_change` is NOT collapsed into `invalid_credentials`: the
  password was correct, but an admin set it, so it is an assertion rather than a
  proof.

Spec `0.37.0` → `0.38.0`.

## java-v0.42.0 — BREAKING: `integrations.install()` sent a field the issuer retired (2026-08-31)

**This call has been returning `400 permissions_required` in production.** The
issuer replaced the install's `role_id` with a STATED `permissions` list: the
install says what the brokered principal may do, rather than naming a role and
inheriting whatever that role grants today.

- **`InstallRequest`: `permissions` (`List<String>`) replaces `roleId`.**
  Required and non-empty — an install granting nothing can authorise no call.
- **`InstallResult` / `Installation` carry `permissions`; `roleId` and
  `roleName` are gone from the response too.**
- ⚠️ All three are **records**, so the positional constructor arity changes —
  a caller using the canonical constructor will not compile until updated.
- Error sentinels registered — `permissions_required` (400),
  `unknown_permission` (400), `permissions_exceed_grantor` (403) and
  `install_grants_nothing` (403). Registration is load-bearing: an unregistered
  code collapses to `bad_request`/`forbidden`, so a sentinel without it exists
  and never fires. ⚠️ `install_grants_nothing` is raised at **MINT**, not
  install.
- `role_not_service_typed` / `role_not_installable` are **retained but DEAD** —
  the issuer emits neither since ADR-101 D7. Kept so existing matches compile.

## java-v0.41.0 — the role vocabulary (ADR-101 D1 write side) (2026-08-30)

- **`realm.roleTemplates()`** — RealmID's role VOCABULARY: `list`, `create`,
  `update`, `delete`. Distinct from `realm.roles()`: a ROLE belongs to one realm
  and has holders, a TEMPLATE is the recipe a role is stamped from.
  Base-realm-gated — a partner realm gets `role_authoring_retired` on every verb.
- `RoleTemplateCreated.realmsStamped()` (a floor template FANS OUT to realms
  that already exist) and `RoleTemplatePatched.driftedRealms()` (an edit does
  NOT propagate, so it creates drift by design).
  **`driftUnknown()` / `orphanCountUnknown()`** exist so that `-1` — "the count
  could not be taken" — survives as a boolean instead of being re-derived, and
  is never read as "none".
- A null field in `RoleTemplatePatch` is OMITTED from the request body, never
  sent as null: absent preserves the stored value.

## java-v0.40.0 — the two role predicates every console re-derives (2026-08-30)

Unreleased — no `java-v*` tag is cut by this work.

- **New `dev.realmid.sdk.scope.RoleScopes`** (ADR-101, commit `a92cdac`) — the
  partner's role→scope map as a plain type, at parity with go and ts. Product
  RBAC is ADR-097 opaque scopes; RealmID stores no partner catalog.
- **Breaking: `RoleObject` loses `requiredMfaMethods()` / `canInviteRoles()`**
  (and their setters), and **`RoleCreate` / `RolePatch` lose the same two
  fields** (ADR-101 removed `required_mfa_methods` and `can_invite_roles` and
  their columns). `RoleCreate` is now
  `(name, displayName, permissions, assignableTo)` and `RolePatch` is now
  `(displayName, permissions, assignableTo)`. **Silent rebinding:** the old
  4-arg `RoleCreate(name, displayName, permissions, requiredMfaMethods)` and
  3-arg `RolePatch(displayName, permissions, requiredMfaMethods)` have the SAME
  signatures as the new canonical constructors, so an existing call compiles
  with no error and now sends its last list as `assignable_to` (the server
  answers 400). Audit every such call site by hand. An unknown key on a
  served role is still ignored on read.
- **Role authoring is base-realm only** (ADR-101 D4): `RolesClient` create/patch
  answer `403 role_authoring_retired` for every realm but RealmID's own.
- **New `dev.realmid.sdk.roles.RolePredicates`** — `confersAuthority(RoleObject)`
  / `confersAuthority(List<String>)` (ADR-101 D6) and
  `isRoleAssignableTo(RoleObject, String kind)` (ADR-081), plus the
  `KIND_HUMAN` / `KIND_SERVICE` constants and the `SYSTEM_UNASSIGNABLE` /
  `HUMAN_ONLY_PERMISSIONS` sets they read. Predicate parity with go and ts —
  the same tier `RoleScopes` shipped at.
- **`confersAuthority(List<String>, Collection<Permission>)`** — pass the realm's
  SERVED ADR-074 catalog (`roles().listPermissions()`) and the answer matches
  the issuer exactly, including its fail-closed verdict on a grant string the
  catalog does not name. Without a catalog the `resource:action` split decides,
  which agrees for every catalog entry. No catalog is embedded in the SDK: a
  static copy would be the drift-by-copy failure one level down.
- **Nothing here is a security control.** The issuer enforces both rules and
  answers `403 role_owner_only` / `400 role_not_assignable_to_kind`; these exist
  so a console never OFFERS a choice whose every save 403s.
- **Authority is derived from the GRANTS, never from the name** — any grant
  whose action is not `read`. An unparseable entry (no colon, or null) FAILS
  CLOSED and counts as conferring.
- **No per-role MFA floor.** ADR-101 removed `required_mfa_methods` from the
  wire, so there is nothing role-level left to evaluate; the realm and tenant
  MFA policies are untouched and are not this class's business.
- **`RolePredicatesDriftTest` reads the issuer's own Go source** and fails when
  the copy drifts. It needs a `Realm-ID/issuer` checkout (`../../issuer`, or
  `-Drealmid.issuerDir` / `REALMID_ISSUER_DIR`) and cannot run in this repo's CI
  yet — filed in `../TODO.md`.

## java-v0.39.0 — ADR-097 mint half: `scope` on the token request (2026-08-28)

**The enforcement half of ADR-097 shipped here in `java-v0.37.0`. The mint half
did not ship at all** — `Scopes` / `ScopePolicy` / `ScopeFilter` have been
evaluating a `scope` claim that this SDK had no way to put on the wire. The
issuer accepted `scope` on `POST /auth/token` the whole time, so the feature was
reachable only by hand-rolling the mint call. Reported by an integrator.

- **`TokenRequest.withScope(List<String>)`** — a sixth record component, joined
  into the wire's space-delimited string (RFC 6749 §3.3) and sent as `scope` on
  `POST /auth/token`. The previous 5-arg constructor is retained, so existing
  callers compile unchanged.
- **A list, not the wire string, on purpose.** A space inside one entry is not a
  parse error on the wire — it SPLITS one scope into two and mints authority you
  did not ask for. An entry outside the RFC 6749 §3.3 scope-token charset is
  refused with `RealmException(BAD_REQUEST)` **before the request leaves**, so a
  bad entry never spends and rotates the refresh token.
- **The per-realm bounds are not checked here.** `max_permission_strings` /
  `max_permission_string_len` are realm configuration; a client-side copy would
  drift into refusing what the server accepts. The charset is fixed by RFC and
  cannot.
- **Empty and absent are the same request** — the inverse of `rolePermissions`,
  because the issuer trims and treats `""` as absent, while an empty
  `rolePermissions` is a real instruction answered with a `403`.
- New API: `Scopes.wireValue(List<String>)`.
- `TokenRequest.withRolePermissions` now calls the canonical 6-arg constructor.
  The 5-arg compat form compiles there just as well and would have silently
  dropped `scope`.

Accepted on `/auth/token` only, never `/auth/login`, and it cannot ride in
`customClaims` (`scope` is a reserved claim key). Refused on a service-class
refresh (`400 scope_not_supported`).

## java-v0.38.0 — ADR-100: a key's authority is stated, never inferred (2026-08-27)

**BREAKING.** Unreleased — no `java-v*` tag is cut by this work.

- **`UserAPIKeyWrite` replaces `UserAPIKeyCreate`, which is DELETED**, and with
  it `UserAPIKeyCreate.of(label)`. That factory passed four nulls and produced
  `{"label": "…"}` — the exact wire shape ADR-100 makes illegal, because it used
  to mint a key carrying the holder's FULL authority. The compile error is the
  point. Two named factories replace it: `UserAPIKeyWrite.capped(label, perms)`
  and `UserAPIKeyWrite.uncapped(label)`.
- `uncapped` is put on the body UNCONDITIONALLY, unlike every neighbouring
  field — a null travels as JSON null and earns a loud `400`.
- **`userApiKeys().update(tenantId, userId, id, write)`** — `PUT`, sharing the
  one write schema. **It resets what it omits.**
- **`LoginRequest` / `TokenRequest` gain `rolePermissions`** (wire
  `role_permissions`), with `withRolePermissions(...)`; the pre-ADR-100
  constructors are kept so existing arities still compile.
- `UserAPIKey.uncapped()` on the response record — a positional widening, so
  direct `new UserAPIKey(...)` calls need the extra component.

## java-v0.37.0 — ADR-097: SDK-enforced route authorization (2026-08-24)

New package `dev.realmid.sdk.scope`. Three layers:

- `Scopes.scopeAllows` / `scopeAllowsAny` / `scopesFrom` — a pure predicate over
  the `scope` claim (RFC 9068 §2.2.3: a space-delimited STRING, not an array).
- `ScopePolicy` + `ScopeRule` — a route map that **denies by default**, with
  `validate()` for startup.
- `ScopeFilter` — a servlet `Filter`.

**Why a servlet Filter and not a Spring component.** This SDK's only web
dependency is `jakarta.servlet-api`, declared `compileOnly`. Spring MVC and Boot
both run on servlets, so a Filter works there with no new dependency — whereas a
Spring-native `HandlerInterceptor` would put Spring into the dependency graph of
every partner using this SDK, including those who do not use it.

**Java makes one mistake unrepresentable that Go and TypeScript only validate.**
`ScopeRule`'s factories mean a public rule cannot carry scopes at all — a
compile error here, a startup diagnostic there. Pinned by
`publicRuleCannotAlsoCarryScopes`.

Seven codes added to the §3.1 taxonomy: `INVALID_SCOPE`, `TOO_MANY_SCOPES`,
`SCOPE_TOO_LONG`, `SCOPE_NOT_SUPPORTED`, `RESERVED_CLAIM_KEY`,
`REALMID_AUDIENCE_IMMUTABLE`, `INVALID_RENAME`.

See SPEC §11, and §11.6 for token scope vs `capAllows`.

## java-v0.36.0 — BREAKING: `platform_not_found` and `mfa_registration_required` resolve (2026-08-24)

**BREAKING for anyone matching `NOT_FOUND` on a platform route.** Both are now
`ErrorCode` constants, so `fromWire` resolves them and `mapErrorResponse` keeps
the specific code instead of falling back to `fromHttpStatus`.

- **`PLATFORM_NOT_FOUND`** — answered by the issuer on every by-id platform
  route. **Migration:** match both `PLATFORM_NOT_FOUND` and `NOT_FOUND`. It
  still never distinguishes "not yours" from "never existed" (issuer `v0.78.0`
  oracle rule) — a security property, not a taxonomy one.
- **`MFA_REGISTRATION_REQUIRED`** (412) — the first-factor-ENROLLMENT variant of
  the MFA gate; the remedy is an enrollment screen, not a code prompt. Go has
  had it since ADR-061.

See `../CHANGELOG.md` for why the taxonomy was eight codes out of sync across
the three languages, and `../scripts/taxonomy-parity.py`, which now measures it
on every CI run.

## java-v0.35.0 — the ADR-041 realm pin, and the ADR-062 device label (2026-08-21)

Two cross-language parity gaps, both closed against the Go and TS
implementations rather than re-derived.

**`PlatformTokenManager` performs the ADR-041 client-side realm pin.** It
decodes the platform access token it has just minted — no signature check; it
arrived from RI over TLS and verifying it is `Verifier`'s job — and refuses a
token whose `iss` does not reference the configured realm, with
`ErrorCode.REALM_MISMATCH`. Java had carried that constant since the taxonomy
parity pass and never performed the check, so the confused-deputy case (SDK
built for realm A, API key belonging to realm B) surfaced as a cryptic 4xx on
whichever management call happened to run first, or not at all.

A token whose payload cannot be decoded is deliberately **not** a mismatch —
the pin answers "which realm is this token for", and an unreadable answer is
left to the verifier. Mirrors Go (`checkIssuer` returns nil on a malformed
payload) and TS (peek returns `""` → skip).

New constructor overload takes the realm id; the 7-arg constructor is kept and
**skips** the pin, exactly as TS skips it when no `realmId` is configured.
`Realm.builder()` passes the realm id, so the pin is on by default for every
partner-built client.

**`LoginRequest.deviceName` → the `X-Device-Name` header (ADR-062).** Sent on
the user grant only, never on the platform bootstrap, and never in the body.
The issuer caps it at 120 chars and strips control characters, so nothing is
sanitized client-side. `Session` gains the matching `deviceName()` accessor for
the `listSessions` row — the field the session list has been serving since
ADR-062 while `@JsonIgnoreProperties(ignoreUnknown = true)` silently swallowed
it.

The SDK strips what an HTTP header field value cannot carry (C0 controls and
DEL) before sending — the JDK's `HttpRequest.Builder.header` refuses such a
value, so a label containing a newline failed the whole login rather than
arriving sanitized. The 120-char cap stays server-side; the stripped value is
byte-identical to what the server would have stored. An all-control label sends
no header at all.

**Verified against a real issuer**, not only a fake server: `tests/sdk-e2e/java`
compiles against this source tree and drives a live stack (label round-trip,
header-not-body placement, the split sanitizing, and the realm pin firing
against the issuer's actual `iss`).

**Source-compatible.** `LoginRequest` gains a fourth record component with a
3-arg constructor kept for existing callers; `Session` gains a component, which
is source-incompatible only for code calling its canonical constructor
positionally (no first-party caller does).

## java-v0.34.0 — `me().acceptInvitation`, the mirror of reject (ADR-095 D5) (2026-08-03)

Backfilled 2026-08-25 from commit `1b5e1c0` — see `../CHANGELOG.md`'s matching
entry (go `0.44.0` · ts `0.35.0` · java `0.34.0`) for the full cross-language
writeup; this entry states the Java-specific surface.

`realm.me().acceptInvitation(tenantId, auth)` wraps `POST
/me/invitations/{tenantId}/accept`, alongside the existing `rejectInvitation`.
Accepts a **pending** invitation: the lifecycle row is stamped `accepted` and
the membership becomes `active`; returns the same `{tenantId, status}`
envelope as `rejectInvitation`/`leave`, no request body.

Exists because a realm on `invitation_acceptance: "explicit"` (ADR-095 D2,
issuer `v0.82.0`) no longer activates an invitation implicitly at login, so a
decline path with no matching accept path left an invitee able to say no and
unable to say yes.

Errors keep specific codes rather than collapsing into a generic 409:
`not_invited` (already an active member) vs. `not_pending` (already answered,
revoked or expired). `404` deliberately does not distinguish "no such tenant"
from "not yours".

Additive — no existing signature changed. Spec `0.20.0` → `0.21.0`. 185 tests
pass.

## java-v0.33.0 — BREAKING: `TenantCreate.allowedDomains` removed (ADR-094 R3) (2026-08-02)

`tenants.allowed_domains` no longer exists server-side (issuer `v0.77.0`). The
record component is deleted, and with it the
`of(String displayName, List<String> allowedDomains, TenantOwner owner)`
overload. **Source-incompatible** for callers of that overload or of the 6-arg
canonical constructor — the constructor is now 5-arg
`(id, displayName, signupMode, createdAt, owner)`.

Domain SSO is a proven `tenant_domains` grant claimed through the domains API,
not a field on create; a settable allowlist needed no proof of control.

## java-v0.29.1 — docs: `invalidate()` no longer describes the withdrawn refresh step (2026-07-27)

**No behaviour change.** `PlatformTokenManager.invalidate()`'s javadoc still said
"the refresh token is preserved so the next `getToken()` can try `/auth/token`
before a full re-login" — describing a mechanism ADR-089 removed in `0.29.0`, and
contradicting the ADR-089 note 40 lines above it in the same class. There is no
refresh field in `PlatformTokenManager`; `invalidate()` forces a re-mint from the
bootstrap credential, which is the only acquisition path.

Published as a patch release rather than folded into the next feature release so
the javadoc on Maven Central stops describing a call the SDK cannot make. The
class's runtime behaviour in `0.29.0` was already correct — a `0.29.0` user needs
no upgrade for correctness, only for accurate documentation.

Monorepo `../SPEC.md` carried three instances of the same staleness (§6's
"refreshes via `POST /auth/token`", the auth-header section listing a platform
refresh token as a legal bearer, and a §4 contrast against "a dead platform
refresh"); all four are corrected together. See `../DECISIONS.md` (2026-07-27).

## java-v0.27.0 — owner-required tenant create + BYO id/created_at (2026-07-24)

`realm.tenants().create(...)` now provisions the org and its owner in one call
(ADR-073 Amendment C, SPEC §6.1). `TenantCreate` is re-shaped to
`(id, displayName, allowedDomains, signupMode, createdAt, owner)` with new
`of(displayName, owner)` / `withId(...)` / `withCreatedAt(...)` factories; the
new `TenantOwner` record (`ofEmail`/`ofPhone`/`ofUserId`) seats the owner and
is **required on a genuine create** (server returns `owner_required`
otherwise). `ImportUserRow` gains a trailing `createdAt` ("member since").
Breaking for direct `new TenantCreate(...)` callers (arity change) and for the
create-empty-then-invite flow. See `../CHANGELOG.md`.

## java-v0.25.0 — role principal typing + invitation scope (2026-07-22)

Types `assignable_to` (ADR-081) and `can_invite_roles` (ADR-076 WP4) on
`RoleObject`, `RoleCreate` and `RolePatch`, plus the read-only
`migratedHolders` (boxed `Integer`, so absent stays null) / `migratedHoldersTo`
returned by a narrowing PATCH. Both records grew their canonical constructors;
the previous arities are retained as delegating constructors, so existing
positional callers still compile. New `RolePatch.onlyAssignableTo` /
`.onlyCanInviteRoles`. Additive; no SPEC change. See `../CHANGELOG.md`.

## java-v0.23.0 — ADR-080 Phase B + session-revoke + MFA-self parity (2026-07-20)

Additive parity port of the 8 backend surfaces shipped in issuer v0.50.0
(already reachable via the BFF `/api/*` passthrough). Mirrors the Go reference
SDK (`sdk/go/{drift_reviews,sessions,user_binding,mfa_recovery}.go`).

- **New error code** `CONTACT_ADMIN_REQUIRED` (`contact_admin_required`, login
  409) — the ADR-080 Phase B new-provider approval gate. The flat error
  envelope `{ "error": "<msg>", "code": "<code>" }` now surfaces the `error`
  string as the exception message (previously left as a stray detail); the
  top-level `code` was already decoded.
- **`tenants().users().delinkContact(tenantId, userId, contactId)`** (ADR-080
  Part 2) → `DelinkContactResult{status, contactId, revokedBindings}`.
- **`tenants().users().handBack(tenantId, userId, fromUserId)`** (ADR-080
  Part 3) → `HandBackResult{status, userId, email}`.
- **`tenants().driftReviews().rejectHard(tenantId, reviewId)`** — hard reject
  (parks the account). `reject(...)` (soft) is unchanged. `DriftRejectResult`
  reshaped to `{id, status, mode, parked, revokedBindings}` — the pre-ADR-080
  `newUserId`/`originalValue` fields are **removed** (compile-break for any
  caller that read them; the old wire fields no longer exist).
- **New `sessions()` client** — `revokeUser(tenantId, userId)` (member force
  logout) and `revokeAll()` (realm-wide mass logout, targets the SDK's own
  realm) → `SessionRevokeResult{status, revoked}`. Owner/admin
  (`sessions:revoke`).
- **`auth().listAuthenticators(req)`** → `AuthenticatorList{authenticators[],
  backupCodesRemaining}` and **`auth().regenerateRecoveryCodes(req)`** →
  `RecoveryCodes{status, recoveryCodes[]}` (409 `not_enrolled`, 412
  `mfa_required` step-up). Dual-mode bearer trio like `disableMfa`.

Backend-only backing; no SPEC change. See `../CHANGELOG.md` + `../DECISIONS.md`.

## java-v0.22.0 — fix: tenants().create route + body alignment (2026-07-16)

Source-breaking fix. `tenants().create` posted to `POST /tenants` with
`{display_name, owner_user_id?, config?}` — no such route exists (404 against
the live issuer), and neither `owner_user_id` nor `config` is accepted on
create. Now issues the contract call `POST /platforms/{realmId}/tenants` with
`{display_name, allowed_domains?, signup_mode?}`, matching SPEC §6.1 / swagger
and the Go + TS SDKs. `TenantCreate` is now `(displayName, allowedDomains,
signupMode)` — the removed `ownerUserId`/`config` accessors are a compile-break
for any caller that set them (the old call could never have succeeded).
Ownership is set via the seat/invite path + `PUT …/owner`; per-tenant config via
`PATCH …/config`. Two pinning tests guard the route/body + the retired keys.
See `../DECISIONS.md`.

## java-v0.21.0 — parity batch: S-03/04/05/06/07 + WP6 (2026-07-15)

Additive parity port (changelog backfill — the tag shipped without an entry).
`users.importUsers` (S-03, ADR-073), `tenants.updateUserRole` (S-04), IdP
discovery surface (S-05), federation-bindings client (S-06, ADR-057), list
filters `role`/`status`/`q` + invitation status (S-07), owner-transfer optional
params (WP6, ADR-076). See git log + `../CHANGELOG.md`.

## java-v0.20.1 — fix: AuthClient.login wire body mismatch (2026-07-15)

Bug fix, no SPEC change. `login()` was putting `method`, `token`, AND a
redundant `provider_token` — the issuer's `/auth/login` handler reads
`grant_type`/`provider`/`token`, never `provider_token`, and `method` rode
the deprecated `legacyMethodToGrant` shim (Sunset 2026-08-01). Now puts
`{ grant_type: "provider_token", provider, token }` only, mirroring the Go
reference SDK (`sdk/go/auth.go`). See `sdk/DECISIONS.md`.

## java-v0.20.0 — roles: required_mfa_methods write surface (ADR-075) (2026-07-15)

Additive port of the go/ts surface. See `../CHANGELOG.md`.

- **`RoleObject.requiredMfaMethods()`** decodes the role's ADR-075 MFA method set
  (`required_mfa_methods`, subset of `{"totp","otp"}`).
- **`RoleCreate` / `RolePatch` gain a `requiredMfaMethods` component**, forwarded
  as `required_mfa_methods` on create/patch. Back-compat constructors preserved
  (the 3-arg `RoleCreate` and 2-arg `RolePatch` still compile);
  `RolePatch.onlyRequiredMfaMethods(...)` added.
- No breaking change; the platform `mfa_policy` config key rides the generic
  realm-config PATCH (no new typed method).

## java-v0.19.0 — roles: listPermissions + delete migrate_to (ADR-074) (2026-07-14)

Additive port of the go/ts surface. See `../CHANGELOG.md`.

- **`roles().listPermissions()`** returns the live ADR-074 catalog
  (`GET /platforms/{id}/permissions`) as `List<Permission>`
  (`Permission{key, resource, action, label}`).
- **`roles().delete(roleId, migrateTo)`** overload forwards `?migrate_to=<name>`
  to reassign an in-use role's holders server-side instead of a 409.
- No breaking change; `RoleObject.permissions()` already existed.

## java-v0.18.0 — service accounts + OTP-login cutover + sources (ADR-071/072) (2026-07-14)

Additive parity port of the go reference SDK (WP6). See `../CHANGELOG.md`.

- **OTP login grant cutover** — `auth().otpLogin(...)` now sends
  `grant_type=otp` on `POST /auth/login` (was `method=otp_internal`; ADR-071 §4
  direct cutover, no dual-accept). `auth().mfaVerifyOtp(...)` sends `method=otp`.
- **`otp().issue(...)` gains delivery mode** — `OtpIssueRequest` gains a
  `deliveryMode` component (+ `withDeliveryMode(...)` and
  `DELIVERY_MODE_VIEW_BFF`), threaded onto the body as `delivery_mode`. The
  back-compat 5-arg constructor is preserved.
- **`Session.initiatedByUserId()`** — decodes the issuer's
  `initiated_by_user_id` provenance (ADR-071 §8).
- **`realm.serviceAccounts()`** (new `ServiceAccountsClient`) — `create` /
  `list` / `get` / `resetHandle` / `suspend` / `unsuspend` / `deactivate` /
  `revoke` over `/tenants/{id}/service-accounts`.
- **`realm.sources()`** (new `SourcesClient`, ADR-072) — `list` / `create` /
  `update` / `delete` over `/sources`.
- **New `ErrorCode` constants**: `HANDLE_TAKEN`, `INVALID_ROLE`,
  `SERVICE_ACCOUNT_NOT_FOUND`, `NOT_SERVICE`, `METHOD_VIOLATES_KIND`,
  `SOURCE_NOT_FOUND`, `USER_NOT_FOUND`.

## java-v0.17.0 — roles disable/enable + owner signing-keys client (2026-07-13)

Additive. Parity for the issuer v0.32.0 roles/signing-keys overhaul.

- **`RolesClient`** gains `disable(roleId)` / `enable(roleId)`; `RoleObject`
  gains `disabled()` / `disabledAt()`; `RoleListOpts` gains `includeSystem`
  (`RoleListOpts.includingSystem()`, → `?include_system=true`).
- **`SigningKeysClient`** (new, `realm.signingKeys()`) in package
  `dev.realmid.sdk.signingkeys` — `list()` returns `SigningKeysResponse`
  (`keys` + `rotation`); `rotate()` returns `RotateSigningKeyResult`
  (`kid` + `retiredKids`). Owner-scoped (`/platforms/{id}/signing-keys`).
- Per-tenant `updateConfig` already accepts an arbitrary config map — no
  change needed for `role_overrides` / `default_invitation_role`.

## java-v0.16.0 — `idle_ttl` on login + token responses (ADR-070, 2026-07-10)

Additive. `Session` and `TokenResponse` gain `idleTtl` (wire `idle_ttl`,
seconds, `long`) — the sliding-window idle-timeout **duration** for the session
(ADR-070). `0` means no idle timeout; the BFF reads it to enforce a per-realm
idle window. Cut in lockstep with the go + ts SDKs (`../CHANGELOG.md` /
`../DECISIONS.md` 2026-07-10). Version/tag picked centrally.

## 0.15.0 — `refresh_exp` on login + token responses

Additive. `Session` and `TokenResponse` gain `refreshExp` (wire `refresh_exp`,
unix seconds, `long`) — the refresh token's absolute expiry (SPEC §4.1). `0`
against a pre-refresh_exp issuer. Cut in lockstep with go/v0.26.0 + ts-v0.17.0
(`../CHANGELOG.md` / `../DECISIONS.md` 2026-07-09).

## 0.12.0 — workload identity federation (2026-06-02)

Additive (non-breaking). Implements SPEC v0.10.0 §4.0.1 (ADR-057).

### Added
- `CredentialSource` + `Credential` and the `CredentialSources` factory
  (`staticApiKey`, `googleWorkloadIdentity`, `githubActionsOidc`,
  `autoDetect`) for the platform-session bootstrap.
- `Realm.Builder.credential(...)` to pin a source explicitly.
  `Builder.apiKey(...)` is now sugar for `staticApiKey` and **optional** —
  when neither is set the SDK auto-detects an ambient workload identity
  (GCP / GitHub Actions) and exchanges its OIDC token via
  `grant_type=urn:ietf:params:oauth:grant-type:token-exchange`.

## 0.11.0 — OTP surface parity + MFA-verify wire fix (2026-05-29)

Closes the two cross-language drifts where Java trailed Go (`go-v0.15.0`)
and TS (`ts-v0.13.0`): the entire OTP surface was missing, and MFA verify
sent the wrong wire field.

### Fixed

- **MFA verify wire field (breaking against a live issuer).** `mfaVerify`
  sent `challenge_token`; the issuer requires `mfa_challenge_token`
  (`MFAVerifyRequest required: [mfa_challenge_token, code]`). Go/TS were
  already correct. Every Java `mfaVerify` call previously 400'd. A new
  `AuthClientTest` body-assertion locks the field name.

### Added

- **OTP surface (SPEC §X)** — new `dev.realmid.sdk.otp` package: `OtpClient`
  (`issue` → `POST /auth/otp/issue`, `view` → `GET /auth/otp/{id}`,
  `verify` → `POST /auth/otp/verify`), wired as `realm.otp()`. Supports the
  dual-mode bearer trio (`userBearer` legacy / `userId` BFF +
  `X-On-Behalf-Of-User`), matching Go's `OTPClient`.
- `AuthClient.otpLogin(...)` (`POST /auth/login` with `method=otp_internal`)
  and `mfaVerifyOtp(...)`.
- Six OTP `ErrorCode`s: `INVALID_OTP`, `OTP_EXPIRED`, `OTP_LOCKED`,
  `OTP_NOT_FOUND`, `INVALID_PURPOSE`, `INVALID_SUBJECT_REF` (wire strings
  match Go/TS; decoded from nested `error.code`).
- Tests: `OtpClientTest` (8) + OTP cases in `AuthClientTest`. Full suite 100/100.

## 0.10.0 — token manager + refresh_invalid + api-key DTO + ADR-051 (2026-05-28)

Brings the Java SDK to parity with Go (`go-v0.15.0`) and TS (`ts-v0.13.0`)
for SPEC v0.8.0. Additive on the public auth surface, with one wire-shape
correction on `apiKeys` and the ADR-051 platform-auth migration (the latter
fixes a hard break against issuer ≥ v0.7.0).

### Added

- **Token manager** (SPEC §4.2.1): `realm.auth().newTokenManager(refreshToken)`
  / `newTokenManager(refreshToken, new TokenManagerOptions().tenantId(…)
  .refreshSink(…).clock(…))` returns a `TokenManager` for long-lived,
  single-identity clients (desktop apps, sync agents, daemons) that hold one
  refresh token. `accessToken()` returns a cached token while it has ≥60s of
  life, otherwise mints a new one via `POST /auth/token`. Concurrent
  `accessToken()` calls single-flight onto one shared in-flight refresh
  (one-time-use refresh tokens must never be presented twice in parallel —
  reuse-detection). The optional `RefreshSink` is invoked with
  persist-before-return semantics: the rotated refresh token is committed to
  memory first, then handed to the sink; only if the sink returns normally is
  the new access token cached and returned (a sink that throws fails the
  acquisition). A `refresh_invalid` response is terminal — surfaced verbatim,
  never retried or fallen back on. Thread-safe.
- **`REFRESH_INVALID` error code** (SPEC §3.1): added to the `ErrorCode` enum.
  The HTTP error decoder already reads the issuer's nested
  `{"error":{"code":…}}` envelope, so a server `refresh_invalid` (returned by
  `POST /auth/token` when the refresh token is expired, revoked, or
  reuse-detected) now surfaces as `RealmException` with
  `getCode() == ErrorCode.REFRESH_INVALID` rather than the generic
  `UNAUTHORIZED`.

### Changed

- **api-key DTO aligned to the issuer (code wins)** (SPEC §6.5): `APIKey` now
  mirrors the issuer `APIKey` / `APIKeyListItem` wire shapes. List rows are
  `{ id, prefix, role, createdAt, lastUsedAt?, revokedAt? }` — `role` is a
  singular string (**not** a `scopes` array), and the `*At` fields are
  unix-seconds `Long`s (`lastUsedAt` / `revokedAt` nullable). Create returns
  the row plus a one-time `value` secret (**not** `secret`). `APIKeyCreate`
  is now `{ scope (required), label? }` (**not** `displayName` / `scopes`).
  Added `APIKey.revoked()` helper (mirrors Go's `APIKey.Revoked()`).
  **Breaking** for any caller that read the prior `displayName` / `scopes` /
  `secret` / string-timestamp fields.
- **ADR-051 platform-auth migration**: `PlatformTokenManager` no longer calls
  the removed `POST /auth/platform-token` (hard-cut server-side in v0.7.0).
  It now bootstraps the SDK's platform session via the two-endpoint flow —
  `POST /auth/login {grant_type:"platform_api_key", api_key}` for the initial
  mint, `POST /auth/token` (refresh token as bearer) to refresh, falling back
  to a fresh login on a 401. The public surface (`getToken()`, `invalidate()`)
  is unchanged; `invalidate()` now preserves the refresh token so the next
  acquire prefers `/auth/token` before a full re-login. `auth().login()` now
  also sends the `token` field (alongside the legacy `provider_token`) to
  match the issuer's `loginReq.Token`. The raw API key only ever travels on
  the first `/auth/login` call.
