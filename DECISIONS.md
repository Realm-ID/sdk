# Decision Log — Realm ID SDK monorepo

The **why** behind changes to `Realm-ID/sdk` — problem, options weighed,
decision, tradeoffs. Terse "what shipped" lives in `CHANGELOG.md`; the locked
behavioural contract lives in `SPEC.md`. This file is the running index of "why
did this change happen."

Newest first.


## Index

241 entries total — 186 here, 55 in [`DECISIONS-ARCHIVE.md`](DECISIONS-ARCHIVE.md). Newest first; archived entries link across to that file.

- [2026-12-29 — Public samples that start, and a login proxy that keeps the refresh token in its cookie](#2026-12-29--public-samples-that-start-and-a-login-proxy-that-keeps-the-refresh-token-in-its-cookie)
- [2026-12-29 — Company code at sign-in, and the end user's address (go, web-bff-realmid 0.12.0)](#2026-12-29--company-code-at-sign-in-and-the-end-users-address-go-web-bff-realmid-0120)
- [2026-12-25 — Who can open: no invented token time, and every other domain named (RCA)](#2026-12-25--who-can-open-no-invented-token-time-and-every-other-domain-named-rca)
- [2026-12-25 — Who can open: the card in a dark page, the platform's words, buttons in sight (RCA)](#2026-12-25--who-can-open-the-card-in-a-dark-page-the-platforms-words-buttons-in-sight-rca)
- [2026-12-25 — A role that waits and an owner who changed: the names the SDKs did not know (RCA)](#2026-12-25--a-role-that-waits-and-an-owner-who-changed-the-names-the-sdks-did-not-know-rca)
- [2026-12-25 — Who can open: the numbers and names after a choice come from the server; claim always answers a grant (RCA)](#2026-12-25--who-can-open-the-numbers-and-names-after-a-choice-come-from-the-server-claim-always-answers-a-grant-rca)
- [2026-12-25 — Firebase sentence in the sign-in card; own exception refusal; GET /me without a user stays signed out](#2026-12-25--firebase-sentence-in-the-sign-in-card-own-exception-refusal-get-me-without-a-user-stays-signed-out)
- [2026-12-25 — Who can open: cancel really cancels, and the numbers before a yes are the ones after it (RCA)](#2026-12-25--who-can-open-cancel-really-cancels-and-the-numbers-before-a-yes-are-the-ones-after-it-rca)
- [2026-12-24 — Who can open an organization: the React card (SPEC §18.7) and the web versions](#2026-12-24--who-can-open-an-organization-the-react-card-spec-187-and-the-web-versions)
- [2026-12-24 — A sign-in choice per domain: SDK calls (SPEC §18)](#2026-12-24--a-sign-in-choice-per-domain-sdk-calls-spec-18)
- [2026-12-24 — An organization names its directory: SDK calls, strict bare answers, snake_case marks; Firebase app per project (RCA)](#2026-12-24--an-organization-names-its-directory-sdk-calls-strict-bare-answers-snake_case-marks-firebase-app-per-project-rca)
- [2026-12-24 — web 0.16.1: the one session bearer follows the tenant across tabs](#2026-12-24--web-0161-the-one-session-bearer-follows-the-tenant-across-tabs)
- [2026-12-23 — Error reference: rows for the four workload-link codes](#2026-12-23--error-reference-rows-for-the-four-workload-link-codes)
- [2026-12-23 — Customer workload links built: mint codes, actor, Origin and send-once tests (SPEC 17)](#2026-12-23--customer-workload-links-built-mint-codes-actor-origin-and-send-once-tests-spec-17)
- [2026-12-23 — Customer workload links and sign-in: SPEC 17, guide 6.11, two guide corrections (ADR-057 amendment, NOT BUILT)](#2026-12-23--customer-workload-links-and-sign-in-spec-17-guide-611-two-guide-corrections-adr-057-amendment-not-built)
- [2026-12-22 — Error reference: invalid_bearer replaces bff_bearer_invalid/expired; invalid_role retired; unauthorized row amended (issuer v0.161.0)](#2026-12-22--error-reference-invalid_bearer-replaces-bff_bearer_invalidexpired-invalid_role-retired-unauthorized-row-amended-issuer-v01610)
- [2026-12-21 — CI run 50815959610 red: java quickstart pinned 0.66.0 after the bump to 0.67.0](#2026-12-21--ci-run-50815959610-red-java-quickstart-pinned-0660-after-the-bump-to-0670)
- [2026-12-21 — SDK 4a/4b retry rules, permission words, me.search built (go 0.84.0, ts 0.71.0, java 0.67.0, web-admin 0.32.0)](#2026-12-21--sdk-4a4b-retry-rules-permission-words-mesearch-built-go-0840-ts-0710-java-0670-web-admin-0320)
- [2026-12-21 — Platform-token retry never resends a one-use secret; permission keys in plain words (plan items 5, 12; SPEC ahead of code)](#2026-12-21--platform-token-retry-never-resends-a-one-use-secret-permission-keys-in-plain-words-plan-items-5-12-spec-ahead-of-code)
- [2026-12-16 — Java dudect gate: vary the base in both classes + A-vs-B subject, print the runner CPU (RCA)](#2026-12-16--java-dudect-gate-vary-the-base-in-both-classes--a-vs-b-subject-print-the-runner-cpu-rca)
- [2026-12-16 — The quickstart's code is compiled by CI; its samples fixed (RCA); partner guide 9.1 second platform](#2026-12-16--the-quickstarts-code-is-compiled-by-ci-its-samples-fixed-rca-partner-guide-91-second-platform)
- [2026-12-16 — CI builds and vets the two Go example modules](#2026-12-16--ci-builds-and-vets-the-two-go-example-modules)
- [2026-12-16 — A release tag counts only CI runs on main (owner ruling)](#2026-12-16--a-release-tag-counts-only-ci-runs-on-main-owner-ruling)
- [2026-12-16 — GitHub refuses a go/ tag without green CI; java 0.66.0 released alone (owner rulings)](#2026-12-16--github-refuses-a-go-tag-without-green-ci-java-0660-released-alone-owner-rulings)
- [2026-12-15 — Public repo: suites run in GitHub CI, the pre-push hook keeps the lint checks, a release tag needs a green run](#2026-12-15--public-repo-suites-run-in-github-ci-the-pre-push-hook-keeps-the-lint-checks-a-release-tag-needs-a-green-run)
- [2026-12-15 — workflow-preflight re-vendored; its other two vendored suites join make check](#2026-12-15--workflow-preflight-re-vendored-its-other-two-vendored-suites-join-make-check)
- [2026-12-14 — platform token: re-mint on a generic 401 and retry once, wall-clock expiry window (all three SDKs, RCA)](#2026-12-14--platform-token-re-mint-on-a-generic-401-and-retry-once-wall-clock-expiry-window-all-three-sdks-rca)
- [2026-12-14 — ts dudect gate: vary the base in both classes + A-vs-B subject; publish-npm dudect failures (RCA)](#2026-12-14--ts-dudect-gate-vary-the-base-in-both-classes--a-vs-b-subject-publish-npm-dudect-failures-rca)
- [2026-12-13 — UX audit W6 round 3: web-react 0.7.4 DeviceApproval names the account, no destructive preselect, a way forward from an unknown code (F4)](#2026-12-13--ux-audit-w6-round-3-web-react-074-deviceapproval-names-the-account-no-destructive-preselect-a-way-forward-from-an-unknown-code-f4)
- [2026-12-13 — UX audit W6 round 2: web-react DeviceApproval keys its action row (B21) (RCA)](#2026-12-13--ux-audit-w6-round-2-web-react-deviceapproval-keys-its-action-row-b21-rca)
- [2026-12-12 — CI runners pinned to ubuntu-24.04 (owner ruling)](#2026-12-12--ci-runners-pinned-to-ubuntu-2404-owner-ruling)
- [2026-12-12 — taxonomy-parity learns may-arrive literals (make check red since 67e552b)](#2026-12-12--taxonomy-parity-learns-may-arrive-literals-make-check-red-since-67e552b)
- [2026-12-12 — S3: jwksTimeoutMs validation test, sdk-21 closure](#2026-12-12--s3-jwkstimeoutms-validation-test-sdk-21-closure)
- [2026-12-12 — mfa_too_many_fails typed as a may-arrive literal in web core](#2026-12-12--mfa_too_many_fails-typed-as-a-may-arrive-literal-in-web-core)
- [2026-12-11 — TS dudect retry budget could never fit a second attempt (flaky test fix, ts-v0.69.0 publish)](#2026-12-11--ts-dudect-retry-budget-could-never-fit-a-second-attempt-flaky-test-fix-ts-v0690-publish)
- [2026-12-11 — ts/web/docs TODO batch: JWKS timeout, onAuthFailure stage, mfaVerifyOtp IP, sibling lock, doc fixes](#2026-12-11--tswebdocs-todo-batch-jwks-timeout-onauthfailure-stage-mfaverifyotp-ip-sibling-lock-doc-fixes)
- [2026-12-11 — do-now batch sdk-goj: hook-message change reversed, Realm clock wiring, java dudect, pre-push self-test clone, passkey typing, doc fixes](#2026-12-11--do-now-batch-sdk-goj-hook-message-change-reversed-realm-clock-wiring-java-dudect-pre-push-self-test-clone-passkey-typing-doc-fixes)
- [2026-12-10 — Adopt reusable-workflows v6.9.0 (F-052..F-055): re-vendor preflight, enforce the caches check](#2026-12-10--adopt-reusable-workflows-v690-f-052f-055-re-vendor-preflight-enforce-the-caches-check)
- [2026-12-09 — TS dudect timing test: fail only when every independent attempt leaks (flaky test fix)](#2026-12-09--ts-dudect-timing-test-fail-only-when-every-independent-attempt-leaks-flaky-test-fix)
- [2026-12-06 — `<DeviceApproval/>` shows a cancelled-passkey note (owner ruling, web-react 0.7.2)](#2026-12-06--deviceapproval-shows-a-cancelled-passkey-note-owner-ruling-web-react-072)
- [2026-12-04 — `@realm-id/web` fills `RealmError.details` on every non-2xx answer (bug fix, web 0.16.0)](#2026-12-04--realm-idweb-fills-realmerrordetails-on-every-non-2xx-answer-bug-fix-web-0160)
- [2026-12-03 — Register `tenant_mismatch` in all four SDK taxonomies (owner ruling, not yet built)](#2026-12-03--register-tenant_mismatch-in-all-four-sdk-taxonomies-owner-ruling-not-yet-built)
- [2026-12-03 — web-bff-realmid 0.10.1 relays methods on the sign-in mfa_required 412](#2026-12-03--web-bff-realmid-0101-relays-methods-on-the-sign-in-mfa_required-412)
- [2026-12-02 — Go passkeys client: choices the SPEC left open (SPEC §16, ADR-126)](#2026-12-02--go-passkeys-client-choices-the-spec-left-open-spec-16-adr-126)
- [2026-12-01 — Self-tests scrub inherited GIT_DIR (hook leaked tags and config into the real repo)](#2026-12-01--self-tests-scrub-inherited-git_dir-hook-leaked-tags-and-config-into-the-real-repo)
- [2026-11-30 — `updateContact` returns `UpdateContactResult`, not `User` (ADR-126 OQ-i)](#2026-11-30--updatecontact-returns-updatecontactresult-not-user-adr-126-oq-i)
- [2026-11-28 — Passkeys spec ahead of code (ADR-126)](#2026-11-28--passkeys-spec-ahead-of-code-adr-126)
- [2026-11-23 — Token exchange sends platform_id; masked ContactVerification fields; web 0.14.0 mfa.recover](#2026-11-23--token-exchange-sends-platform_id-masked-contactverification-fields-web-0140-mfarecover)
- [2026-11-20 — Middlewares relay the issuer's Retry-After](#2026-11-20--middlewares-relay-the-issuers-retry-after)
- [2026-11-20 — Verifier: concurrent callers share one in-flight JWKS fetch](#2026-11-20--verifier-concurrent-callers-share-one-in-flight-jwks-fetch)
- [2026-11-20 — JWKS response shape: what is parsed, skipped and refused](#2026-11-20--jwks-response-shape-what-is-parsed-skipped-and-refused)
- [2026-11-20 — JWKS fetch or parse failure is `jwks_fetch_failed`](#2026-11-20--jwks-fetch-or-parse-failure-is-jwks_fetch_failed)
- [2026-11-19 — JWKS refetch window gates only a missing kid in a fresh set](#2026-11-19--jwks-refetch-window-gates-only-a-missing-kid-in-a-fresh-set)
- [2026-11-19 — Every `malformed` verifier error carries 401](#2026-11-19--every-malformed-verifier-error-carries-401)
- [2026-11-19 — `User` list items carry `kind` and `verified_email_state`](#2026-11-19--user-list-items-carry-kind-and-verified_email_state)
- [2026-11-19 — Role predicates take the permission string as given; web `completeSignIn` nonce check](#2026-11-19--role-predicates-take-the-permission-string-as-given-web-completesignin-nonce-check)
- [2026-11-19 — Verifier: at most one JWKS fetch attempt per realm per 5 seconds](#2026-11-19--verifier-at-most-one-jwks-fetch-attempt-per-realm-per-5-seconds)
- [2026-11-19 — Glob patterns: a leading `**/` keeps the segment boundary](#2026-11-19--glob-patterns-a-leading--keeps-the-segment-boundary)
- [2026-11-19 — Realm discovery: failed results are not cached](#2026-11-19--realm-discovery-failed-results-are-not-cached)
- [2026-11-17 — a failed realm discovery is not cached; auto origin enforcement retries (ts, go; RCA)](#2026-11-17--a-failed-realm-discovery-is-not-cached-auto-origin-enforcement-retries-ts-go-rca)
- [2026-11-17 — sdk unit tier runs Go on the host (owner ruling Q2)](#2026-11-17--sdk-unit-tier-runs-go-on-the-host-owner-ruling-q2)
- [2026-11-16 — Web SDK keeps a refresh token carried by any error reply; device poll RFC 8628 codes (rulings 37/43, 33)](#2026-11-16--web-sdk-keeps-a-refresh-token-carried-by-any-error-reply-device-poll-rfc-8628-codes-rulings-3743-33)
- [2026-11-16 — Custom-claims rule stated without the history](#2026-11-16--custom-claims-rule-stated-without-the-history)
- [2026-11-14 — MFA verify and recovery forward the end user's IP (partner-notice HIGH 1; RCA)](#2026-11-14--mfa-verify-and-recovery-forward-the-end-users-ip-partner-notice-high-1-rca)
- [2026-11-14 — S13: SDK carry parity (go 401 carried, retry:true, ts code, java escort and changelog)](#2026-11-14--s13-sdk-carry-parity-go-401-carried-retrytrue-ts-code-java-escort-and-changelog)
- [2026-11-14 — java carry-all, refresh status 503, ingress full-URI compat (S12)](#2026-11-14--java-carry-all-refresh-status-503-ingress-full-uri-compat-s12)
- [2026-11-14 — go (S10): hook refusal carried, carried refresh failure answers 503 or the issuer's status, asRealmError unwraps the hand-over (SPEC4_2_carry_all; RCA)](#2026-11-14--go-s10-hook-refusal-carried-carried-refresh-failure-answers-503-or-the-issuers-status-asrealmerror-unwraps-the-hand-over-spec4_2_carry_all-rca)
- [2026-11-14 — S11 (ts): carried refresh failure answers 503, mismatched waiter gets the retry hand-over, canonicalMatch exported (SPEC4_2_carry_all; critic rows 2, 5, 7)](#2026-11-14--s11-ts-carried-refresh-failure-answers-503-mismatched-waiter-gets-the-retry-hand-over-canonicalmatch-exported-spec4_2_carry_all-critic-rows-2-5-7)
- [2026-11-14 — Carry every post-rotation failure, 503 not 401, java ingress context-path compat (dispatcher decisions)](#2026-11-14--carry-every-post-rotation-failure-503-not-401-java-ingress-context-path-compat-dispatcher-decisions)
- [2026-11-14 — ts: the custom-claims fill carries the rotated session on failure (SPEC4_2_rotate_handover, S6)](#2026-11-14--ts-the-custom-claims-fill-carries-the-rotated-session-on-failure-spec4_2_rotate_handover-s6)
- [2026-11-14 — e-01 (ts) leftovers: login, MFA verify and recovery refuse browser custom_claims; handler types exported (S6)](#2026-11-14--e-01-ts-leftovers-login-mfa-verify-and-recovery-refuse-browser-custom_claims-handler-types-exported-s6)
- [2026-11-14 — e-04 (ts): one canonical path matcher for exemptPaths, mfaProtectedPaths and ScopeRule (S6)](#2026-11-14--e-04-ts-one-canonical-path-matcher-for-exemptpaths-mfaprotectedpaths-and-scoperule-s6)
- [2026-11-14 — e-01 (java) leftovers: ingress routes refuse custom_claims, SPEC4_2_fill, SPEC4_2_rotate_handover](#2026-11-14--e-01-java-leftovers-ingress-routes-refuse-custom_claims-spec4_2_fill-spec4_2_rotate_handover)
- [2026-11-14 — go: customClaims fill on Token/TokenManager, rotated session carried on failure, peek readers fold-checked (S9, audit rows 1-3; RCA)](#2026-11-14--go-customclaims-fill-on-tokentokenmanager-rotated-session-carried-on-failure-peek-readers-fold-checked-s9-audit-rows-1-3-rca)
- [2026-11-14 — e-03/e-04 (java): one canonical path matcher on the servlet path, 400 invalid_path](#2026-11-14--e-03e-04-java-one-canonical-path-matcher-on-the-servlet-path-400-invalid_path)
- [2026-11-14 — Custom-claims fill: a handler outage never loses the rotated refresh token (SPEC4_2_rotate_handover)](#2026-11-14--custom-claims-fill-a-handler-outage-never-loses-the-rotated-refresh-token-spec4_2_rotate_handover)
- [2026-11-14 — e-01/e-02 (java): custom claims only from a server handler, claim-key fold in verify](#2026-11-14--e-01e-02-java-custom-claims-only-from-a-server-handler-claim-key-fold-in-verify)
- [2026-11-14 — e-03/e-04 (go): one canonical path matcher, 400 invalid_path on non-canonical paths](#2026-11-14--e-03e-04-go-one-canonical-path-matcher-400-invalid_path-on-non-canonical-paths)
- [2026-11-14 — e-01 (go): browser custom_claims refused, server-side customClaims handler](#2026-11-14--e-01-go-browser-custom_claims-refused-server-side-customclaims-handler)
- [2026-11-14 — e-02: go SDK claim-fold refusal in verify() and ParseClaimsUnverified](#2026-11-14--e-02-go-sdk-claim-fold-refusal-in-verify-and-parseclaimsunverified)
- [2026-11-14 — Audit fixes e-01..e-04: server-only custom claims, ASCII claim fold, one canonical path matcher (SPEC first)](#2026-11-14--audit-fixes-e-01e-04-server-only-custom-claims-ascii-claim-fold-one-canonical-path-matcher-spec-first)
- [2026-11-14 — e-01 (ts): browser custom_claims refused, server-side customClaims handler](#2026-11-14--e-01-ts-browser-custom_claims-refused-server-side-customclaims-handler)
- [2026-11-14 — e-02 (ts): claim-fold refusal in verify() and the unverified reader](#2026-11-14--e-02-ts-claim-fold-refusal-in-verify-and-the-unverified-reader)
- [2026-11-13 — go 0.77.0 / ts 0.64.0 / java 0.61.0: public accessor for the 412 challenge token (supersedes the 0.76.1 note)](#2026-11-13--go-0770--ts-0640--java-0610-public-accessor-for-the-412-challenge-token-supersedes-the-0761-note)
- [2026-11-13 — Middleware: a stale-MFA 412 for an unenrolled user relays mfa_registration_required (go 0.76.1, ts/java unreleased; RCA)](#2026-11-13--middleware-a-stale-mfa-412-for-an-unenrolled-user-relays-mfa_registration_required-go-0761-tsjava-unreleased-rca)
- [2026-11-04 — ts-v0.62.0: raise the TS job cap, then delete and re-cut the tag on the fix commit (owner)](#2026-11-04--ts-v0620-raise-the-ts-job-cap-then-delete-and-re-cut-the-tag-on-the-fix-commit-owner)
- [2026-11-04 — Token: an error after a hand-over carries the newest refresh token (RefreshHandedOverError; RCA)](#2026-11-04--token-an-error-after-a-hand-over-carries-the-newest-refresh-token-refreshhandedovererror-rca)
- [2026-11-03 — SDK: separate expected issuer (issuerUrl), default baseUrl; iss must start with issuerUrl/realmId](#2026-11-03--sdk-separate-expected-issuer-issuerurl-default-baseurl-iss-must-start-with-issuerurlrealmid)
- [2026-11-03 — web CI builds core before typecheck (RCA: stale nested lock copy hid it)](#2026-11-03--web-ci-builds-core-before-typecheck-rca-stale-nested-lock-copy-hid-it)
- [2026-11-03 — Device approval: optional subject fields, strict poll subject_type](#2026-11-03--device-approval-optional-subject-fields-strict-poll-subject_type)
- [2026-11-03 — web-react: <DeviceApproval/> host-controlled workspaces (R41, R-CLI1); Confirm waits for a code](#2026-11-03--web-react-deviceapproval-host-controlled-workspaces-r41-r-cli1-confirm-waits-for-a-code)
- [2026-11-03 — go: device login handler set and deviceclient (SPEC §15, go 0.73.0)](#2026-11-03--go-device-login-handler-set-and-deviceclient-spec-15-go-0730)
- [2026-11-03 — W3-sdk-web: realm.device.*, useDeviceApproval, <DeviceApproval/>, device codes (SPEC 15), local only](#2026-11-03--w3-sdk-web-realmdevice-usedeviceapproval-deviceapproval-device-codes-spec-15-local-only)
- [2026-11-03 — W2-sdk: red tests for device login (SPEC 15), local only](#2026-11-03--w2-sdk-red-tests-for-device-login-spec-15-local-only)
- [2026-11-03 — Device login (ADR-122): SDK contract for the handler set, poll client, browser calls, hook and component](#2026-11-03--device-login-adr-122-sdk-contract-for-the-handler-set-poll-client-browser-calls-hook-and-component)
- [2026-11-02 — 2026-11-02: ts unit tests failed on a wrong-platform esbuild in node_modules (RCA)](#2026-11-02--2026-11-02-ts-unit-tests-failed-on-a-wrong-platform-esbuild-in-node_modules-rca)
- [2026-11-02 — CLI keeps its own dealer, held to the shared split vectors (ruling 9 reversed)](#2026-11-02--cli-keeps-its-own-dealer-held-to-the-shared-split-vectors-ruling-9-reversed)
- [2026-11-01 — realm_suspended and tenant_suspended (410) registered in go/ts/java](#2026-11-01--realm_suspended-and-tenant_suspended-410-registered-in-gotsjava)
- [2026-10-29 — Split modulus is λ(n), canonical (Q3); browser dealer in web-admin; base-trust withdrawn from SPEC (D3/D4)](#2026-10-29--split-modulus-is-λn-canonical-q3-browser-dealer-in-web-admin-base-trust-withdrawn-from-spec-d3d4)
- [2026-10-29 — RCA: split self-rotation misread the GoFr-wrapped handshake answer (go/ts/java)](#2026-10-29--rca-split-self-rotation-misread-the-gofr-wrapped-handshake-answer-gotsjava)
- [2026-10-29 — R27 constant-time half-signing in sdk/ts (ctExp, Uint32Array limbs)](#2026-10-29--r27-constant-time-half-signing-in-sdkts-ctexp-uint32array-limbs)
- [2026-10-29 — R27 constant-time half-signing in sdk/java (CtExp)](#2026-10-29--r27-constant-time-half-signing-in-sdkjava-ctexp)
- [2026-10-29 — go: constant-time partner half-signature, ported from the issuer ladder (R27)](#2026-10-29--go-constant-time-partner-half-signature-ported-from-the-issuer-ladder-r27)
- [2026-10-29 — Service-account OTP pairing is one call to /auth/token: dedicated method, required tenant_id (owner ruling Q3)](#2026-10-29--service-account-otp-pairing-is-one-call-to-authtoken-dedicated-method-required-tenant_id-owner-ruling-q3)
- [2026-10-29 — Go share-source add-ons (GSM, Redis) as separate modules; tag-hygiene add-on forms](#2026-10-29--go-share-source-add-ons-gsm-redis-as-separate-modules-tag-hygiene-add-on-forms)
- [2026-10-29 — Base-trust secret is JWKS-only with per-key trust_until; error reference gains split_realm_rotation_is_a_ceremony](#2026-10-29--base-trust-secret-is-jwks-only-with-per-key-trust_until-error-reference-gains-split_realm_rotation_is_a_ceremony)
- [2026-10-28 — CI policy P3/P6: tests before publish, no lint skip](#2026-10-28--ci-policy-p3p6-tests-before-publish-no-lint-skip)
- [2026-10-27 — W0b D7: SDK docs aligned to R60-R76 (escort form, one release, actor model, CI rotation via RI BFF)](#2026-10-27--w0b-d7-sdk-docs-aligned-to-r60-r76-escort-form-one-release-actor-model-ci-rotation-via-ri-bff)
- [2026-10-27 — Split-signing docs: R53-R58 applied to SPEC 14, partner guide and error reference](#2026-10-27--split-signing-docs-r53-r58-applied-to-spec-14-partner-guide-and-error-reference)
- [2026-10-27 — Split signing and login to token: spec section 14 and partner guide 6.8/6.9 (R44-R52)](#2026-10-27--split-signing-and-login-to-token-spec-section-14-and-partner-guide-6869-r44-r52)
- [2026-10-26 — 2026-10-26 (workload login) — a replayed assertion (409 assertion_replayed) is retried with a fresh credential, in go/ts/java](#2026-10-26--2026-10-26-workload-login--a-replayed-assertion-409-assertion_replayed-is-retried-with-a-fresh-credential-in-gotsjava)
- [2026-10-21 — `toolchain.node` is set to 20; the two Node 22 jobs are declared overrides](#2026-10-21--toolchainnode-is-set-to-20-the-two-node-22-jobs-are-declared-overrides)
- [2026-10-20 — Fleet par: todo-hygiene + workflow-preflight vendored and wired](#2026-10-20--fleet-par-todo-hygiene--workflow-preflight-vendored-and-wired)
- [2026-10-18 — Vendor the CLAUDE.md hygiene checker into CI (CM1-CM3)](#2026-10-18--vendor-the-claudemd-hygiene-checker-into-ci-cm1-cm3)
- [2026-10-18 — RealmError carries Retry-After (go RetryAfter, ts retryAfterSeconds, java getRetryAfter; ADR-116 A8)](#2026-10-18--realmerror-carries-retry-after-go-retryafter-ts-retryafterseconds-java-getretryafter-adr-116-a8)
- [2026-10-18 — 2026-10-18 — sendLoginCode in go/ts/java; method_not_enabled registered (ADR-116)](#2026-10-18--2026-10-18--sendlogincode-in-gotsjava-method_not_enabled-registered-adr-116)
- [2026-10-14 — unreleased-go: a clone with no go/ tags fails loudly instead of passing](#2026-10-14--unreleased-go-a-clone-with-no-go-tags-fails-loudly-instead-of-passing)
- [2026-10-14 — mcp deploy workflow aligned to the website pattern; Node 22 Docker tooling](#2026-10-14--mcp-deploy-workflow-aligned-to-the-website-pattern-node-22-docker-tooling)
- [2026-10-14 — ts flaky SPEC10_1_4a test: the winner of a concurrent refresh is not the first caller](#2026-10-14--ts-flaky-spec10_1_4a-test-the-winner-of-a-concurrent-refresh-is-not-the-first-caller)
- [2026-10-14 — FAQ: custom claims re-sent, refresh token on backend, authorize on scopes (F2-F4)](#2026-10-14--faq-custom-claims-re-sent-refresh-token-on-backend-authorize-on-scopes-f2-f4)
- [2026-10-14 — MFA enroll/confirm are self-only: SDK docs corrected, Go comment deferred](#2026-10-14--mfa-enrollconfirm-are-self-only-sdk-docs-corrected-go-comment-deferred)
- [2026-10-14 — Partner guide: ADR-111 banner said NOT YET RELEASED after release](#2026-10-14--partner-guide-adr-111-banner-said-not-yet-released-after-release)
- [2026-10-14 — Error reference: 185 rows added for previously undocumented codes](#2026-10-14--error-reference-185-rows-added-for-previously-undocumented-codes)
- [2026-10-14 — Docs MCP server: hosted Worker, stateless, docs-only](#2026-10-14--docs-mcp-server-hosted-worker-stateless-docs-only)
- [2026-10-14 — error-reference: sign-in/token/escort codes, coverage test, login tenant_id rule](#2026-10-14--error-reference-sign-intokenescort-codes-coverage-test-login-tenant_id-rule)
- [2026-10-14 — Claude Code plugin for partners (claude-plugin/)](#2026-10-14--claude-code-plugin-for-partners-claude-plugin)
- [2026-10-14 — RCA (2026-10-14) — guide section 3 and 9 contradicted the issuer; doc-claims check added](#2026-10-14--rca-2026-10-14--guide-section-3-and-9-contradicted-the-issuer-doc-claims-check-added)
- [2026-10-14 — 2026-10-14 (docs) — Migrating to RealmID FAQ: public-only sources, claim ids per hard rule](#2026-10-14--2026-10-14-docs--migrating-to-realmid-faq-public-only-sources-claim-ids-per-hard-rule)
- [2026-10-12 (Go v0.66.0, ADR-104 R-d) — typed user_suspended / escort_suspended, relayed without session teardown](#2026-10-12-go-v0660-adr-104-r-d--typed-user_suspended--escort_suspended-relayed-without-session-teardown)
- [2026-10-12 (Go v0.65.0, ADR-104 R-e) — whole-identity revokes feed the SessionStore through Logout's helper](#2026-10-12-go-v0650-adr-104-r-e--whole-identity-revokes-feed-the-sessionstore-through-logouts-helper)
- [2026-10-06 (test hygiene) — release-check.test.sh keeps its fixtures in .scratch and scrubs hook-inherited git env](#2026-10-06-test-hygiene--release-checktestsh-keeps-its-fixtures-in-scratch-and-scrubs-hook-inherited-git-env)
- [2026-10-03 (Go v0.64.2, OQ-7) — a direct MFA verify / recovery redeem opts into the refresh lock by taking the refresh token](#2026-10-03-go-v0642-oq-7--a-direct-mfa-verify--recovery-redeem-opts-into-the-refresh-lock-by-taking-the-refresh-token)
- [2026-10-02 (Go v0.64.1) — the middleware recovery route is opt-in](#2026-10-02-go-v0641--the-middleware-recovery-route-is-opt-in)
- [2026-10-02 (Go v0.64.0) — recovery-code redeem: its own flow value, and a locked middleware route](#2026-10-02-go-v0640--recovery-code-redeem-its-own-flow-value-and-a-locked-middleware-route)
- [2026-10-02 (Go v0.63.1) — cancellation is not a store error: detach the revocation store calls](#2026-10-02-go-v0631--cancellation-is-not-a-store-error-detach-the-revocation-store-calls)
- [2026-10-02 (Go v0.63.0, final critic M1) — `Config.Revocation` is checked under the session key AND the jti](#2026-10-02-go-v0630-final-critic-m1--configrevocation-is-checked-under-the-session-key-and-the-jti)
- [2026-10-01 (SPEC v0.63.0) — sessions, not tokens: logout and refresh revoke by `sid`, refresh is serialized, and only an access token verifies](#2026-10-01-spec-v0630--sessions-not-tokens-logout-and-refresh-revoke-by-sid-refresh-is-serialized-and-only-an-access-token-verifies)
- [2026-10-01 (SPEC, owner rulings Q1-Q4) — the SDK owns the auth decisions a partner kept re-implementing, and two of them were holes](#2026-10-01-spec-owner-rulings-q1-q4--the-sdk-owns-the-auth-decisions-a-partner-kept-re-implementing-and-two-of-them-were-holes)
- [2026-09-22 (local gates) — RCA: the tag gate could never pass, and nothing noticed for four days](#2026-09-22-local-gates--rca-the-tag-gate-could-never-pass-and-nothing-noticed-for-four-days)
- [2026-09-18 (publish auth) — the npm token did not fail, it EXPIRED, and it will keep doing that](#2026-09-18-publish-auth--the-npm-token-did-not-fail-it-expired-and-it-will-keep-doing-that)
- [2026-09-18 (local gates) — the hook only ever saw branch pushes, and the releases are cut with tags](#2026-09-18-local-gates--the-hook-only-ever-saw-branch-pushes-and-the-releases-are-cut-with-tags)
- [2026-09-18 (partner-facing bug batch) — five bugs a partner could hit, and five filed bugs that no longer existed](#2026-09-18-partner-facing-bug-batch--five-bugs-a-partner-could-hit-and-five-filed-bugs-that-no-longer-existed)
- [2026-09-14 (`web-admin` transport) — a `content-type` on a bodyless GET cost a second CORS preflight](#2026-09-14-web-admin-transport--a-content-type-on-a-bodyless-get-cost-a-second-cors-preflight)
- [2026-09-07 (changelog) — `go 0.58.1` was documented as a release and never tagged](#2026-09-07-changelog--go-0581-was-documented-as-a-release-and-never-tagged)
- [2026-09-06 (CI, `web`) — RCA: a gate that was red from the day it was written, and a local check that said otherwise](#2026-09-06-ci-web--rca-a-gate-that-was-red-from-the-day-it-was-written-and-a-local-check-that-said-otherwise)
- [2026-09-06 (go, later) — the page size ts and Java always had, and the E2E half Go never had](#2026-09-06-go-later--the-page-size-ts-and-java-always-had-and-the-e2e-half-go-never-had)
- [2026-09-06 (preflight) — a `Makefile`, so 61% of this repo's CI failures stop being a push-time surprise](#2026-09-06-preflight--a-makefile-so-61-of-this-repos-ci-failures-stop-being-a-push-time-surprise)
- [2026-09-05 (docs, branch cleanup) — a collision that cannot happen, a seam narrower than documented, and a stale UNRELEASED banner](#2026-09-05-docs-branch-cleanup--a-collision-that-cannot-happen-a-seam-narrower-than-documented-and-a-stale-unreleased-banner)
- [2026-09-05 (`OnIdentityResolved`) — the hook a partner could not build for themselves, and the two things everyone called it that were false](#2026-09-05-onidentityresolved--the-hook-a-partner-could-not-build-for-themselves-and-the-two-things-everyone-called-it-that-were-false)
- [2026-09-05 (role-template seat checks, override_seated) — owner ruling: an SDK must not report an error whose stated remedy is unreachable through it](#2026-09-05-role-template-seat-checks-override_seated--owner-ruling-an-sdk-must-not-report-an-error-whose-stated-remedy-is-unreachable-through-it)
- [2026-09-04 (changelog gate) — `has_entry` matched a version anywhere in a heading's prose, not as its own subject](#2026-09-04-changelog-gate--has_entry-matched-a-version-anywhere-in-a-headings-prose-not-as-its-own-subject)
- [2026-09-04 (gaps) — three things were missing in the one way nothing detects: the code was correct and the description was not](#2026-09-04-gaps--three-things-were-missing-in-the-one-way-nothing-detects-the-code-was-correct-and-the-description-was-not)
- [2026-09-04 (ADR-107) — the cache could only say "this TOKEN is dead", and the question was "this PERSON changed"](#2026-09-04-adr-107--the-cache-could-only-say-this-token-is-dead-and-the-question-was-this-person-changed)
- [2026-09-03 (derived claims, lanes) — the guard that was a COMMENT found three call sites; the guard that is a PARSER found five](#2026-09-03-derived-claims-lanes--the-guard-that-was-a-comment-found-three-call-sites-the-guard-that-is-a-parser-found-five)
- [2026-09-03 (pagination, later) — the two input codes, and proof that a re-packed tarball does not propagate](#2026-09-03-pagination-later--the-two-input-codes-and-proof-that-a-re-packed-tarball-does-not-propagate)
- [2026-09-03 (pagination) — four list methods threw the envelope away, and the doc comments promised otherwise](#2026-09-03-pagination--four-list-methods-threw-the-envelope-away-and-the-doc-comments-promised-otherwise)
- [2026-09-01 (derived claims) — the handler ran on three lanes and all three were logins](#2026-09-01-derived-claims--the-handler-ran-on-three-lanes-and-all-three-were-logins)
- [2026-08-31 (ADR-102/105) — `login` mints now, and the parity hole that made it possible to get wrong](#2026-08-31-adr-102105--login-mints-now-and-the-parity-hole-that-made-it-possible-to-get-wrong)
- [2026-08-31 (publish, later) — the tags were re-cut after all, and the reason I predicted a red run was wrong](#2026-08-31-publish-later--the-tags-were-re-cut-after-all-and-the-reason-i-predicted-a-red-run-was-wrong)
- [2026-08-31 (publish) — the changelog gate fired before any registry saw an artifact, and the tags stayed put](#2026-08-31-publish--the-changelog-gate-fired-before-any-registry-saw-an-artifact-and-the-tags-stayed-put)
- [2026-08-31 (integrations) — the test asserted the wire shape, so the wire shape could rot](#2026-08-31-integrations--the-test-asserted-the-wire-shape-so-the-wire-shape-could-rot)
- [2026-08-31 (docs, still later) — the partner guide's siblings had never been audited at all; one had never once been true](#2026-08-31-docs-still-later--the-partner-guides-siblings-had-never-been-audited-at-all-one-had-never-once-been-true)
- [2026-08-31 (docs, later) — the full audit: the partner guide had drifted from the code wherever the code had moved](#2026-08-31-docs-later--the-full-audit-the-partner-guide-had-drifted-from-the-code-wherever-the-code-had-moved)
- [2026-08-31 (docs) — the guide told partners to send `scope` on a route that never read it](#2026-08-31-docs--the-guide-told-partners-to-send-scope-on-a-route-that-never-read-it)
- [2026-08-30 (docs) — the two things the SDK can only hand a partner as prose](#2026-08-30-docs--the-two-things-the-sdk-can-only-hand-a-partner-as-prose)
- [2026-08-30 (contract) — one key, two levels: settling the SDK error contract before publish](#2026-08-30-contract--one-key-two-levels-settling-the-sdk-error-contract-before-publish)
- [2026-08-30 (envelope) — a code the union does not name is still contract](#2026-08-30-envelope--a-code-the-union-does-not-name-is-still-contract)
- [2026-08-30 (web) — the console's step-up wrapper was always partner code, and the notes client never was](#2026-08-30-web--the-consoles-step-up-wrapper-was-always-partner-code-and-the-notes-client-never-was)
- [2026-08-30 (go) — a proxy is not a client, and the four things it re-implemented were all subtle](#2026-08-30-go--a-proxy-is-not-a-client-and-the-four-things-it-re-implemented-were-all-subtle)
- [2026-08-30 (ts, later) — a drift gate that is green while the set it guards is wrong](#2026-08-30-ts-later--a-drift-gate-that-is-green-while-the-set-it-guards-is-wrong)
- [2026-08-30 (ts) — the picker predicate and the server predicate are not the same predicate](#2026-08-30-ts--the-picker-predicate-and-the-server-predicate-are-not-the-same-predicate)
- [2026-08-30 (later) — the predicates were written in the console; the issuer is where they are true](#2026-08-30-later--the-predicates-were-written-in-the-console-the-issuer-is-where-they-are-true)
- [2026-08-30 (ADR-101) — the role→scope map is the half that makes the other half worth having](#2026-08-30-adr-101--the-rolescope-map-is-the-half-that-makes-the-other-half-worth-having)
- [2026-08-28 (`realm_id`) — a type-only field, and the pin for it was checked by nothing until it was](#2026-08-28-realm_id--a-type-only-field-and-the-pin-for-it-was-checked-by-nothing-until-it-was)
- [2026-08-28 (latest) — the enforcement half shipped in three languages and the mint half in none](#2026-08-28-latest--the-enforcement-half-shipped-in-three-languages-and-the-mint-half-in-none)
- [2026-08-27 (latest) — ADR-100 in four SDKs: making the illegal state unrepresentable in four different type systems](#2026-08-27-latest--adr-100-in-four-sdks-making-the-illegal-state-unrepresentable-in-four-different-type-systems)
- [2026-08-25 (latest) — a changelog can be present and unreachable: the order gate, and the entry that never got its number](#2026-08-25-latest--a-changelog-can-be-present-and-unreachable-the-order-gate-and-the-entry-that-never-got-its-number)
- [2026-08-25 — changelog backfill + the DECISIONS.md index/archive split, re-pointed at the real problem file](#2026-08-25--changelog-backfill--the-decisionsmd-indexarchive-split-re-pointed-at-the-real-problem-file)
- [2026-08-25 (later) — the web-admin suite tested a build artifact, and three mutations proved it](#2026-08-25-later--the-web-admin-suite-tested-a-build-artifact-and-three-mutations-proved-it)
- [2026-08-25 — the host `npm test` was broken by the workaround written to work around it](#2026-08-25--the-host-npm-test-was-broken-by-the-workaround-written-to-work-around-it)
- [2026-08-24 (later) — the taxonomy claim was measured, and it was eight codes wrong](#2026-08-24-later--the-taxonomy-claim-was-measured-and-it-was-eight-codes-wrong)
- [2026-08-24 — the changelog gate derives its subjects, and refuses to check nothing](#2026-08-24--the-changelog-gate-derives-its-subjects-and-refuses-to-check-nothing)
- [2026-08-23 (later still) — SPEC §10.4's "backstop" claim is WITHDRAWN (ADR-096 D3)](#2026-08-23-later-still--spec-104s-backstop-claim-is-withdrawn-adr-096-d3)
- [2026-08-23 (later) — tag hygiene extended to ts/java, and the one check that can actually prevent](#2026-08-23-later--tag-hygiene-extended-to-tsjava-and-the-one-check-that-can-actually-prevent)
- [2026-09-06 — `sdk/web/packages/*` gain a CI runner (W1-A)](#2026-09-06--sdkwebpackages-gain-a-ci-runner-w1-a)
- [2026-09-06 — a swagger.yaml contract-parity gate, and why the taxonomy gate could never be one (W1-B)](#2026-09-06--a-swaggeryaml-contract-parity-gate-and-why-the-taxonomy-gate-could-never-be-one-w1-b)
- [2026-08-23 — the annotated/immutable tag rule was documented for seven weeks and followed by a coin flip](DECISIONS-ARCHIVE.md#2026-08-23--the-annotatedimmutable-tag-rule-was-documented-for-seven-weeks-and-followed-by-a-coin-flip)
- [2026-08-21 (last) — the SDK monorepo had no CI, which is why "add a gofmt gate" was never ten minutes](DECISIONS-ARCHIVE.md#2026-08-21-last--the-sdk-monorepo-had-no-ci-which-is-why-add-a-gofmt-gate-was-never-ten-minutes)
- [2026-08-21 (latest) — TS `listSessions` pages, and the break is deliberate](DECISIONS-ARCHIVE.md#2026-08-21-latest--ts-listsessions-pages-and-the-break-is-deliberate)
- [2026-08-21 (later still) — the last parity gap was a mode the issuer refuses](DECISIONS-ARCHIVE.md#2026-08-21-later-still--the-last-parity-gap-was-a-mode-the-issuer-refuses)
- [2026-08-21 (later) — an SDK E2E suite, and the two defects it found on its first run](DECISIONS-ARCHIVE.md#2026-08-21-later--an-sdk-e2e-suite-and-the-two-defects-it-found-on-its-first-run)
- [2026-08-21 — the Java realm pin, and the device label TS never sent](DECISIONS-ARCHIVE.md#2026-08-21--the-java-realm-pin-and-the-device-label-ts-never-sent)
- [2026-08-06 — wrap both by-id platform reads; two "blocked on a repack" items were already shipped](DECISIONS-ARCHIVE.md#2026-08-06--wrap-both-by-id-platform-reads-two-blocked-on-a-repack-items-were-already-shipped)
- [2026-08-05 — the Go `Version` const drifted a third time; the fix is the check, not the bump](DECISIONS-ARCHIVE.md#2026-08-05--the-go-version-const-drifted-a-third-time-the-fix-is-the-check-not-the-bump)
- [2026-08-03 — the browser SDK's `MeMembership` catches up to `/me`, and the changelog catches up to the versions (web-admin `0.8.18`)](DECISIONS-ARCHIVE.md#2026-08-03--the-browser-sdks-memembership-catches-up-to-me-and-the-changelog-catches-up-to-the-versions-web-admin-0818)
- [2026-08-03 — `acceptInvitation` ships with the tests the feature commit skipped (go `0.44.0`, ts `0.35.0`, java `0.34.0`)](DECISIONS-ARCHIVE.md#2026-08-03--acceptinvitation-ships-with-the-tests-the-feature-commit-skipped-go-0440-ts-0350-java-0340)
- [2026-08-02 — dropping `allowedDomains`: a removed field is safer than a stale one (go `0.43.0`, ts `0.34.0`, java `0.33.0`, web-admin `0.8.17`)](DECISIONS-ARCHIVE.md#2026-08-02--dropping-alloweddomains-a-removed-field-is-safer-than-a-stale-one-go-0430-ts-0340-java-0330-web-admin-0817)
- [2026-08-02 — on-behalf-of reaches the typed surface by DERIVING a client (ts `0.33.0`, java `0.32.0`)](DECISIONS-ARCHIVE.md#2026-08-02--on-behalf-of-reaches-the-typed-surface-by-deriving-a-client-ts-0330-java-0320)
- [2026-07-30 — ADR-092 surface: a `me` namespace, and the picker is not an error](DECISIONS-ARCHIVE.md#2026-07-30--adr-092-surface-a-me-namespace-and-the-picker-is-not-an-error)
- [2026-07-28 — cookie shadowing: read every candidate, and evict the twin](DECISIONS-ARCHIVE.md#2026-07-28--cookie-shadowing-read-every-candidate-and-evict-the-twin)
- [2026-07-28 — web-admin 0.8.16: publish permissions, not a marker to expand](DECISIONS-ARCHIVE.md#2026-07-28--web-admin-0816-publish-permissions-not-a-marker-to-expand)
- [2026-07-27 — ADR-089's doc debt: the spec still described the refresh step it deleted](DECISIONS-ARCHIVE.md#2026-07-27--adr-089s-doc-debt-the-spec-still-described-the-refresh-step-it-deleted)
- [2026-07-26 — the missing `/internal` export: why the UI reimplemented a client we shipped](DECISIONS-ARCHIVE.md#2026-07-26--the-missing-internal-export-why-the-ui-reimplemented-a-client-we-shipped)
- [2026-07-26 — the api-key `label` asymmetry: a known quirk is not the same as a decision](DECISIONS-ARCHIVE.md#2026-07-26--the-api-key-label-asymmetry-a-known-quirk-is-not-the-same-as-a-decision)
- [2026-07-24 — web-admin transport must not relabel client-side auth errors as `network` (0.8.11)](DECISIONS-ARCHIVE.md#2026-07-24--web-admin-transport-must-not-relabel-client-side-auth-errors-as-network-0811)
- [2026-07-23 — cross-realm integrations surface; the mint returns an access token only](DECISIONS-ARCHIVE.md#2026-07-23--cross-realm-integrations-surface-the-mint-returns-an-access-token-only)
- [2026-07-22 — role `assignable_to` + `can_invite_roles` typed into go/ts/java](DECISIONS-ARCHIVE.md#2026-07-22--role-assignable_to--can_invite_roles-typed-into-gotsjava)
- [2026-07-22 — `web-admin` 0.8.9: starter roles (issuer v0.54.0)](DECISIONS-ARCHIVE.md#2026-07-22--web-admin-089-starter-roles-issuer-v0540)
- [2026-07-21 — GET config + GET platform stats typed into go/ts/java](DECISIONS-ARCHIVE.md#2026-07-21--get-config--get-platform-stats-typed-into-gotsjava)
- [2026-07-20 — ADR-080 Phase B + session-revoke + MFA-self typed parity (all 4 SDKs)](DECISIONS-ARCHIVE.md#2026-07-20--adr-080-phase-b--session-revoke--mfa-self-typed-parity-all-4-sdks)
- [2026-07-16 — fix: Java `tenants().create` diverged from the contract (route + body)](DECISIONS-ARCHIVE.md#2026-07-16--fix-java-tenantscreate-diverged-from-the-contract-route--body)
- [2026-07-16 — feat: federation-bindings client in all three SDKs (S-06, ADR-057)](DECISIONS-ARCHIVE.md#2026-07-16--feat-federation-bindings-client-in-all-three-sdks-s-06-adr-057)
- [2026-07-16 — feat: IdP discovery surface ported to TS + Java (S-05, SPEC §6.10)](DECISIONS-ARCHIVE.md#2026-07-16--feat-idp-discovery-surface-ported-to-ts--java-s-05-spec-610)
- [2026-07-16 — feat: list filters (role/status/q on users, status on invitations) across all SDKs (S-07)](DECISIONS-ARCHIVE.md#2026-07-16--feat-list-filters-rolestatusq-on-users-status-on-invitations-across-all-sdks-s-07)
- [2026-07-16 — feat: `users.importUsers` ported to Go + Java (S-03, ADR-073 Release B)](DECISIONS-ARCHIVE.md#2026-07-16--feat-usersimportusers-ported-to-go--java-s-03-adr-073-release-b)
- [2026-07-16 — feat: owner-transfer optional params across all three SDKs (WP6, ADR-076)](DECISIONS-ARCHIVE.md#2026-07-16--feat-owner-transfer-optional-params-across-all-three-sdks-wp6-adr-076)
- [2026-07-16 — feat: Java `tenants.updateUserRole` parity (S-04)](DECISIONS-ARCHIVE.md#2026-07-16--feat-java-tenantsupdateuserrole-parity-s-04)
- [2026-07-15 — fix: TS + Java `auth.login` wire body diverged from the issuer contract (S-01/S-02)](DECISIONS-ARCHIVE.md#2026-07-15--fix-ts--java-authlogin-wire-body-diverged-from-the-issuer-contract-s-01s-02)
- [2026-07-15 — SPEC.md rewritten to current surface (doc sweep)](DECISIONS-ARCHIVE.md#2026-07-15--specmd-rewritten-to-current-surface-doc-sweep)
- [2026-07-15 — ADR-075: role `required_mfa_methods` write surface](DECISIONS-ARCHIVE.md#2026-07-15--adr-075-role-required_mfa_methods-write-surface)
- [2026-07-14 — ADR-074: `roles.listPermissions()` + delete `migrate_to`](DECISIONS-ARCHIVE.md#2026-07-14--adr-074-roleslistpermissions--delete-migrate_to)
- [2026-07-14 — Realign Go `const Version` to the module tag (`go/v0.30.0`)](DECISIONS-ARCHIVE.md#2026-07-14--realign-go-const-version-to-the-module-tag-gov0300)
- [2026-07-14 — ADR-073 Release B: `users.importUsers` (`@realm-id/web-admin` 0.8.3)](DECISIONS-ARCHIVE.md#2026-07-14--adr-073-release-b-usersimportusers-realm-idweb-admin-083)
- [2026-07-14 — ADR-073 Release A: `PlatformCreate.domain` optional (`@realm-id/web-admin` 0.8.2)](DECISIONS-ARCHIVE.md#2026-07-14--adr-073-release-a-platformcreatedomain-optional-realm-idweb-admin-082)
- [2026-07-14 — ADR-071/072 WP8: web-admin service-accounts + sources surface (`@realm-id/web-admin` 0.8.0)](DECISIONS-ARCHIVE.md#2026-07-14--adr-071072-wp8-web-admin-service-accounts--sources-surface-realm-idweb-admin-080)
- [2026-07-14 — ADR-071/072 WP6: ts + java parity port (ts 0.20.0 · java 0.18.0)](DECISIONS-ARCHIVE.md#2026-07-14--adr-071072-wp6-ts--java-parity-port-ts-0200--java-0180)
- [2026-07-14 — ADR-071/072 WP5: service accounts + OTP-login cutover + sources (go reference)](DECISIONS-ARCHIVE.md#2026-07-14--adr-071072-wp5-service-accounts--otp-login-cutover--sources-go-reference)
- [2026-07-13 — roles enable/disable + owner signing-keys client (go/v0.28.0 · ts 0.19.0 · java 0.17.0 · web-admin 0.7.1)](DECISIONS-ARCHIVE.md#2026-07-13--roles-enabledisable--owner-signing-keys-client-gov0280--ts-0190--java-0170--web-admin-071)
- [2026-07-11 — `is_base` on `MeMembership` (`@realm-id/web-admin@0.6.1`)](DECISIONS-ARCHIVE.md#2026-07-11--is_base-on-memembership-realm-idweb-admin061)
- [2026-07-10 — surface `idle_ttl` from login/token/refresh (ADR-070 idle session timeout)](DECISIONS-ARCHIVE.md#2026-07-10--surface-idle_ttl-from-logintokenrefresh-adr-070-idle-session-timeout)
- [2026-07-10 — SPEC §3: document the uniform-200 success/envelope contract (issuer ADR-069)](DECISIONS-ARCHIVE.md#2026-07-10--spec-3-document-the-uniform-200-successenvelope-contract-issuer-adr-069)
- [2026-07-09 — `refresh_exp` on the wire (SPEC §4.1) + drop the dead `Origin.DetachedAt`](DECISIONS-ARCHIVE.md#2026-07-09--refresh_exp-on-the-wire-spec-41--drop-the-dead-origindetachedat)
- [2026-07-08 — `SessionInfo` last-used timestamp reconciled to the issuer's `last_seen_at` field (Go / TS / Java)](DECISIONS-ARCHIVE.md#2026-07-08--sessioninfo-last-used-timestamp-reconciled-to-the-issuers-last_seen_at-field-go--ts--java)
- [2026-07-05 — `@realm-id/web@0.4.5`: `resolveTenant()` — complete a tenant-picker gate without re-running the provider redirect](DECISIONS-ARCHIVE.md#2026-07-05--realm-idweb045-resolvetenant--complete-a-tenant-picker-gate-without-re-running-the-provider-redirect)
- [2026-07-05 — `go/v0.25.0`: retire the deprecated `method` login field on the RIGHT hop (ADR-051)](DECISIONS-ARCHIVE.md#2026-07-05--gov0250-retire-the-deprecated-method-login-field-on-the-right-hop-adr-051)
- [2026-07-05 — `web-bff-realmid@0.3.6`: revert 0.3.5 — the web SDK migration targeted the wrong hop](DECISIONS-ARCHIVE.md#2026-07-05--web-bff-realmid036-revert-035--the-web-sdk-migration-targeted-the-wrong-hop)
- [2026-07-05 — `web-bff-realmid@0.3.5`: migrate login off the deprecated `method` field to `grant_type`](DECISIONS-ARCHIVE.md#2026-07-05--web-bff-realmid035-migrate-login-off-the-deprecated-method-field-to-grant_type)
- [2026-07-05 — `web-bff-realmid@0.3.4`: bump forced by a fix that shipped without a version bump](DECISIONS-ARCHIVE.md#2026-07-05--web-bff-realmid034-bump-forced-by-a-fix-that-shipped-without-a-version-bump)
- [2026-07-04 — Purge partner identifiers + private-repo references from the public SDK repo (working tree + history)](DECISIONS-ARCHIVE.md#2026-07-04--purge-partner-identifiers--private-repo-references-from-the-public-sdk-repo-working-tree--history)
- [2026-07-01 — `restore()` must send the session bearer; tokenless sessions outlive the access-TTL (web/v0.4.4)](DECISIONS-ARCHIVE.md#2026-07-01--restore-must-send-the-session-bearer-tokenless-sessions-outlive-the-access-ttl-webv044)
- [2026-06 — session-limit 412 gate: collect the issuer's nested-error siblings](DECISIONS-ARCHIVE.md#2026-06--session-limit-412-gate-collect-the-issuers-nested-error-siblings)

## 2026-12-29 — Public samples that start, and a login proxy that keeps the refresh token in its cookie

**What.** Documentation only. Samples that build a realm handle pass the required session store; two called constructors that do not exist. The hand-written BFF login proxy keeps the refresh token in the middleware's cookie instead of returning it. The company code and end-user address fields are marked as not released, with a compiled sample. The browser quick start no longer applies the preset for the hosted backend.

**RCA.** Symptom: a copied sample failed at start, did not compile, or handed the refresh token to page scripts. Root cause: the samples were written before the session store became required, and only `docs/quickstart.md` is compiled. Why it wasn't caught: `quickstart-*` reads that one page. Fix: the samples were corrected and compiled once by hand. Prevention: open; compiling every public sample is not built.

## 2026-12-29 — Company code at sign-in, and the end user's address (go, web-bff-realmid 0.12.0)

- **What.** Go: `PasswordLoginRequest.TenantCode`, `InvitationInspection.TenantCode`, and `OnBehalfOfIP` on `PasswordLoginRequest`, `OTPLoginRequest` and `AcceptInvitationRequest`. Browser: `@realm-id/web-bff-realmid` 0.12.0 sends `tenantCode` as `tenant_code`.
- **Why the code.** A person with a username signs in to one organization, named by its company code. The issuer takes `tenant_code`; no SDK could send it, and the browser adapter builds its body key by key, so an unlisted key disappeared without a word.
- **Why the address.** The issuer counts sign-ins per calling address. A server that signs people in for them has one address, so without the person's address everybody behind it shares one allowance.
- **Who judges.** The SDKs send what they are given: no trimming, no check, no choice between the two tenant fields. That rule is the issuer's (`400 ambiguous_tenant`), and a code sign-in takes no company code.
- **Scope.** Go only for now; SPEC says so at each field. `const Version` stays 0.85.0, which has no tag. 0.12.0 in the browser package, although 0.11.0 was never published, because a consumer already carries a 0.11.0 file and new content under an old version stays hidden.
- **Corrected on the way.** The README of `web-bff-realmid` said `endpoints.switchTenant` is `null`; the code has `/switch-tenant`.

## 2026-12-25 — Who can open: no invented token time, and every other domain named (RCA)

**What and why.** SPEC §18.7. An organization's owner cannot read the platform's access-token time: the server gives `access_ttl_seconds` only to the platform's side, and the console's session answers do not carry it. So the sentence before a choice says "within the time Acme has set, usually 15 minutes", and the number appears only when the page passes `accessTokenMinutes`. Removing an exception says the same time instead of "from their next token on" (owner's wording). web-react goes to 0.8.4, then to 0.8.5 for the red buttons (owner, 2026-12-25: taking a choice away, clearing an old sign-in and shutting people out look like what they are); they have a property of their own, `--realmid-danger-fill`, because `--realmid-danger` colours text and is too light under white letters in a dark theme. The console vendors the package by file name.

**RCA.** Symptom: the dialog promised 15 minutes at a platform that may have set up to 24 hours; on the platform's side, "Take away" named one other domain with a choice where there were several. Root cause: a default stood in for a value nobody passed, and the sentence used the first match of a search. Why not caught: the tests had the default platform and one other domain. Fix: as above. Prevention: tests without and with the prop, with three and four domains, and for the owner who got no email after "Clear the owner's old sign-in", which no test covered.

## 2026-12-25 — Who can open: the card in a dark page, the platform's words, buttons in sight (RCA)

**What and why.** SPEC §18.7. Pictures of the card inside a dark console showed it white, with pale labels, a dark search box, and dialog buttons below the edge of the window. The host sets the ten documented properties; what those cannot reach is fixed in `who-can-open.css`. web-react goes to 0.8.2, because the console vendors the tarball by file name.

**RCA.** Symptom: labels at about 2.5 to 1 on white, a search box dark on white, a light veil behind a dialog in a dark theme, "accounts of your company" said to the platform's staff, a gap under the first sentence, the button to confirm out of sight. Root cause: the stylesheet set the text colour on the card only, so a page's rules for bare `label`, `input`, `[role=alert]` and `[role=status]` won; the veil was drawn in the text colour; one label function served both sides; the empty line for news was a paragraph. Why not caught: the style test looked at names and fallbacks, and nobody had looked at the card inside a page with styles of its own. Fix: own colours for each of these, black behind a dialog, a side in the texts, sticky buttons. Prevention: tests hold each rule and go through every text of the platform's side for "your".

**Choice.** Black behind a dialog is the one colour that is not a property: in a dark theme each property would lighten the page or hide nothing.

## 2026-12-25 — A role that waits and an owner who changed: the names the SDKs did not know (RCA)

**What and why.** SPEC §6.3, §18.2, §18.3, §18.5. go, ts and java register `not_signed_in_yet` and `owner_changed` and know the bulk outcomes `refused_not_signed_in_yet` and `refused_platform_bot`; web-admin exports the outcome types. The error reference has rows for both codes and for `missing_user_id`, which stays unregistered: only a faulty client meets it. web-admin goes to 0.33.2, because its tarball bundles the changed ts SDK and the console vendors it by file name. The other web packages have the same content and keep their versions.

**RCA.** Symptom: a refused status write on a waiting role, and a transfer that met another change, arrived as the general code `conflict`; two bulk outcomes were missing from the types (Java read them as `UNKNOWN`). Root cause: the SDK's section was written before the contract gained the three names; `refused_platform_bot` is older and was never copied. Why not caught: the parity check compares the three SDKs with each other, not with the OpenAPI document. Fix: as above, compared by hand with the final document. Prevention: tests per language name both codes and all outcomes; a check of the SDK enums against the OpenAPI document does not exist and is noted in `TODO.md`.

## 2026-12-25 — Who can open: the numbers and names after a choice come from the server; claim always answers a grant (RCA)

**What and why.** SPEC §18.1, §18.2, §18.5, §18.7. The three SDKs type the preview's `other_ways`, the list of people without a fitting account (`show=not_ready`) and `accounts` on the lists of names; the card takes its number and names after a choice from the server and no longer works them out from two lists. web-react goes to 0.8.1 and web-admin to 0.33.1: the console vendors both by file name, so changed content needs a new version. go adds `accounts` as a variadic argument, so existing calls still compile.

**RCA, the number before a choice.** Symptom: at a first choice with people at a second checked domain, the card showed a smaller number "besides the people at your other domains", and offered no list beside "15 people have an address there". Root cause: the SDK unit was written before the contract added the field, the list and the parameter, seven minutes earlier. Why not caught: no test named the three additions, and TODO.md described the gap as a server limit. Fix: as above. Prevention: the card's tests now cover the number, the list and the names after a first choice.

**RCA, claim.** Symptom: `claim` on an active domain answered an object without `grant`, against its type. Root cause: the server answers the bare row there and the client passed it through. Why not caught: a type assertion is not a check, and no test used the bare row. Fix: the client wraps it. Prevention: a test with the bare row.

## 2026-12-25 — Firebase sentence in the sign-in card; own exception refusal; GET /me without a user stays signed out

**What and why.** SPEC §18.1, §18.5, §18.7. `signIn.domains` answers `firebase_sign_in` when Firebase is switched on for people of the organization, and the card says that "any company account" cannot tell a company account from a private Google account linked to a Firebase account. The choice is still offered there. The card shows the sentence on the organization's side only: it speaks of "your company's Google", and the platform's side has no dialog to choose in. A refused removal of one's own exception (`locks_you_out`) has its own text, because "name yourself as an exception" contradicts the press it answers. web-firebase and web-google go to 0.6.7: their peer range accepts web 0.17. They are not on npm; the console vendors them by file name, so changed content needs a new version.

A claim on a domain that is active by platform approval needs no code: `claim` already passes `instructions` through. Only SPEC and a doc comment changed.

**Not changed (`@realm-id/web`).** A console test failed with web 0.17.0 and passed with 0.16.1: its `GET /me` double answered `{user, tenants}`, while `realmidBffPreset` reads the BFF's flat `{user_id, email, ...}`, so the adapted user had no field at all. 0.16.1 kept such an answer as signed in; 0.17.0 treats it as signed out, as SPEC §18.4 states. With the flat shape the test passes unchanged (7 of 7), so the SDK stays as it is.

## 2026-12-25 — Who can open: cancel really cancels, and the numbers before a yes are the ones after it (RCA)

**Symptom.** In the card `<WhoCanOpen/>`: a cancelled "Clear old sign-in" left its code prompt behind, and the code typed for the next person cleared the first one. A write cancelled while its code was checked was still sent. The dialog "Choose" counted the people the choice binds among those who "can still sign in another way". After a refusal on saving, the buttons did not follow. Smaller faults of focus, Tab, the second-factor link and error sentences.

**Root cause.** The write state and the code prompt belonged to a whole list instead of one confirmation, and closing did not settle the prompt. The member counts of the state describe today, and were shown as the result of a choice. The preview was asked again for one refusal only.

**Why it wasn't caught.** No test cancelled and then went on, the test numbers did not add up the way a server's do, and several states had no test that could fail.

**Fix.** The confirmation is a component of its own per person; unmounting cancels. The number after a choice comes from the list of other ways in, and the card names those with nothing chosen. Both dialogs ask the preview again on every refusal of the choice.

**Prevention.** A test for each, and the older states were checked by breaking the code and seeing a test fail.

**Not covered.** Run in jsdom only, against fake clients.

## 2026-12-24 — Who can open an organization: the React card (SPEC §18.7) and the web versions

**What and why.** SPEC §18.7. `<WhoCanOpen/>` in `@realm-id/web-react` is the card in which an organization chooses, per domain, which company accounts open it, so that a platform can put it into its own product. The four web packages that changed since their published versions are raised (web 0.17.0, web-admin 0.33.0, web-bff-realmid 0.11.0, web-react 0.8.0), unpublished.

**How.** The card takes the client as a prop, typed by shape (`whoCanOpenClient.ts`), so web-react gains no dependency on the admin SDK. The fresh code goes through `realm.device.completeStepUp`, the one public call of `@realm-id/web` that verifies a challenge and adopts the new session. Lists are read whole and searched in the page, because the list routes take no search text.

**Not covered.** No route lists who of a chosen domain is not ready, so the line with the counts has no "Show". A passkey as the fresh code needs the realm's `stepUpPrompt`.

**Checked.** Component tests in jsdom against fake clients; no run against a server, since none has these routes, and no run in a real browser.

## 2026-12-24 — A sign-in choice per domain: SDK calls (SPEC §18)

**What and why.** SPEC §18. An organization has one choice per domain (none, any company account, Google, Microsoft) instead of naming directories. This replaces the calls of the entry "An organization names its directory", which were never published, so they are removed without deprecation.

- Calls: `domains`, `preview`, `setDomain`, `removeChoice`. Exceptions, the lists of names and `clearOwnerLink` are kept although no server route exists yet.
- `provider` is optional in the refusal and the mark: absent means a Google or a Microsoft company account of the domain.
- Per-domain numbers are optional in all three languages, because absent (the platform's side) is not zero.
- An answer without `available` or `domains`, or a preview without `domain`, is an error and never "nothing is chosen".
- `self_asserted` left `SSO_DOMAIN_METHODS`; `approve` and `reject` take `requestedAt` as an added optional argument, so existing calls compile unchanged.
- The name `directory` stays in wire names (`directory_sign_in_required`, `directory_id`), and in the SDK names that mirror them.

## 2026-12-24 — An organization names its directory: SDK calls, strict bare answers, snake_case marks; Firebase app per project (RCA)

**What and why.** SPEC §18, the SDK side of issuer ADR-133. The issuer has no such routes yet.

- Names: `tenants.signIn.*` / `Tenants.SignIn.*`, including `clearOwnerLink` (ADR-133 6.14). Only `directory_sign_in_required` is a typed error; the other codes are registered.
- A further checked domain waits to be included: `includeDomain`, `include_domains` on turning on, `domains[].included` and `waiting`, `why: not_included`, codes `domain_not_includable` and `domain_required`. `included` is optional in all three languages, because absent (rule off) is not `false`; the `waiting` counts are handed on with `-1` as sent.
- After review: a marked organization is never current; a sign-in refused at the only organization throws the typed error with the session on it (Go keeps `LoginMintError` around it); a state without `items` is an error; Java's exception records are `SignInExemption` / `SignInRemovedExemption`, because "...Exception" reads as thrown; SPEC §18 stands by itself.
- Single-object answers are read as bare JSON only. ADR-133 §6 first did not say; it now does.
- Marks and `not_opened` have one spelling on the wire, snake_case (ADR-133 6.8). The TS middleware converts its own camelCase back; `@realm-id/web` reads only that spelling; `web-bff-realmid` rebuilds entries, so it names both.

**RCA: Firebase sign-in reused the first project's app.**
- Symptom: in one page, after a Firebase sign-in through one project, a sign-in for another project ran in the first one until reload. Found by reading, reproduced by a test.
- Root cause: `web/packages/core/src/firebase-driver.ts` kept the app under the fixed name `@realm-id/web` and reused it without looking at the config.
- Why it wasn't caught: the driver had no test (`firebase` is an optional peer), and until now one page only met one Firebase config.
- Fix: the app name carries the project ID and app ID (API key when there is no app ID).
- Prevention: `firebase-driver.test.ts` signs in with two configs. A cache of an initialized client is keyed on what it was initialized with.

## 2026-12-24 — web 0.16.1: the one session bearer follows the tenant across tabs

Symptom: after an organization switch in one tab, the next `switchTenant` or `realm.fetch` in another tab answered `401 session_missing` and signed every tab out.

Root cause: the token manager files bearers per tenant. The `tenant_switched` handler, and `applyMe` after a sibling's `login`, moved the current-tenant pointer without a bearer for the new tenant. A tokenless session has one bearer for all tenants.

Why it wasn't caught: `refresh-coordination.test.ts` covers `token_refreshed` between two managers for one tenant; no test followed `tenant_switched` and then made a call. A browser end-to-end run in the root repo showed it.

Fix: `TokenManager.follow`, tokenless only, called from the `tenant_switched` branch (before exclusive mode drops the other tenants) and from `applyMe`. web `0.16.1`.

Prevention: `tab-switch-bearer.test.ts`, with a fake BFF that refuses a bearerless call and a token-per-tenant control; the BFF-SPEC § The browser side sentence.

Left open (TODO.md): a new bearer after an MFA verify does not reach sibling tabs.

## 2026-12-23 — Error reference: rows for the four workload-link codes

The workload-link contract (ADR-057 amendment 2026-12-23, SPEC 17.5 and 17.6) names `binding_refused`, `binding_owner_only`, `binding_managers_only` and `service_account_has_links`, and `docs/error-reference.md` had no row for any of them. No released server has workload links or sends these codes yet; the rows say so. The first three are under workload identity federation, the last under roles and service accounts. `binding_refused` says no more than the contract does: it is one answer for several causes on purpose.

The plugin copy was refreshed with `claude-plugin/scripts/sync-references.py`. No CHANGELOG entry: docs-only, no SDK release.

## 2026-12-23 — Customer workload links built: mint codes, actor, Origin and send-once tests (SPEC 17)

Follow-up on the built SPEC §17 code, from a review of the three language builds.

**RCA: ts and java lost a registered code from the platform mint.** Symptom: a suspended platform whose cached platform token expired read as `bad_request` in ts and java, and as `realm_suspended` in go. Root cause: both platform token managers chose the code from the HTTP status and read a stated code only for `assertion_replayed`, while go reads the issuer envelope. Why not caught: no test stated a registered code on the mint. Fix: a registered code lands on `code`; the status decides only for an absent or unregistered one. This changes `code` on every call whose mint fails, so both changelogs say so. Prevention: `SPEC17_4_whose_fault` states 410 `realm_suspended`, 403 `user_suspended` and `tenant_disabled`, and 429 `rate_limited` on the mint in all three languages.

**The organization link calls send without an actor.** ts refused `list` and `revoke` locally, go and java sent them. All three now send, so the answer is the issuer's `403 actor_required` with its status, as SPEC §17.2 says.

**java `workloadLogin` sends no Origin.** The handle's origin describes the platform's own browser traffic; go and ts send none and SPEC §17.4 lists none.

**`SPEC17_4_once` could not fail.** A platform token under 5 s old is never re-minted, so no resend was possible. The tests now mint, move the clock past 5 s, then exchange, on `/auth/token` and `/auth/token/partial`. In ts the clock is `Date.now`: `createRealm` does not hand `RealmConfig.clock` to the platform token manager.

Versions: go `Version` is 0.85.0 (the unreleased-go gate needs it). ts 0.72.0 and java 0.68.0 are written as Unreleased in their changelogs; their version files are unchanged, because the java version pins the quickstart.

## 2026-12-23 — Customer workload links and sign-in: SPEC 17, guide 6.11, two guide corrections (ADR-057 amendment, NOT BUILT)

Contract only, NOT BUILT. SPEC §17 and partner guide §6.11, written from issuer ADR-057 § Amendment 2026-12-23, its swagger and its diagram. Release 1: Google Cloud and GitHub Actions. No version is chosen.

**Problem.** The SDKs had no `target` on the binding types and no method for the exchange, so a platform could not let its customers' workloads sign in without building the call by hand. The guide also said two wrong things: that a service-account binding exists only on the base realm, and that every exchange yields a platform token.

**Decision.**
- `auth.workloadLogin` takes the identity token and the link id, both required. It refuses an empty link id before it sends anything, because without one the issuer answers a `401` that names no cause. Same shape and split path as `serviceAccountOtpLogin`.
- An organization's own links sit at `tenants.federationBindings` (`list`, `revoke`), beside `tenants.invitations` and `tenants.driftReviews`. Create stays `federationBindings.create`, because the issuer route is the platform's.
- The four new codes are registered in the release that introduces them. The codes that already ship unregistered stay in `details.server_code`: moving them would break callers silently.
- `tenants.updateUserRole` gains a confirmation. Without it an SDK caller could never get past `409 service_account_has_links`.

**Options weighed.**
- `missing_binding_id` for the local refusal, with no issuer code behind it. The alternative was a bare `bad_request`, which a backend cannot tell from a bad identity token.
- `platform_id` is sent beside the link id although the issuer does not need it: it is what every other exchange sends (§4.0.1), and it keeps the lookup on one platform against an issuer that does not know `binding_id` yet.
- The `409 assertion_replayed` retry of §4.0.1 is not used here: the caller holds the token, so there is nothing to fetch again.
- The ts result type leaves out the refresh token, `tenantId` and `role`, which the issuer does not send for a service account. go and java keep their existing result types with those fields empty.
- The refusal table reads `details.server_code` before `code`. The platform-token codes are unregistered, so a revoked platform token arrived as `unauthorized` and every customer workload would have been told that its identity token is bad. Registering those codes was the alternative; it would break callers who read `server_code` today.
- A platform-token mint that fails with a bare `unauthorized` gets the local code `platform_token_unavailable` (§17.4 rule 7). Without it, a platform that itself signs in without a key could not tell its own refusal from a customer's.
- The method does not refuse a platform answer itself; SPEC and the guide tell the backend to accept only `subject_type: service`. Whoever can cause that answer could get the same token from the issuer directly.

**Setup screen (`docs/workload-links-component.md` and its mock).**
- One idempotency rule: the key is kept while the form is unchanged and the last attempt got no final answer. The first draft said both "new key per press" and "same key on a resend"; the first reading turns a link that was made into `409 binding_exists`.
- After every `401` on the code, the screen fetches a new challenge. The issuer gives a wrong code and an expired challenge the same code (`unauthorized`) and only a different message, so the message picks the line shown and nothing else.
- `verifyStepUp` keeps the status and `Retry-After` of a failed verify, under the code `mfa_failed` that the device client already reports, so no present caller breaks.
- The handlers convert the issuer's Unix seconds to RFC 3339, so the browser type has one time format in every language.

**Consequence for a backend that already exchanges.** The method needs a link id. A backend whose CI jobs send none keeps its present call until every job sends one (issuer amendment, C2).

**Guide corrections (checked in the issuer source).** The service-account row and the split-signing paragraph; the exchange goes to `/auth/token`, not `/auth/login`; a replayed identity token is `409 assertion_replayed`, not `401`. SPEC §4.0.1 also named `/auth/login`.

**Open when this was written** (the SDK calls were built since, entry above; no value is stated anywhere yet): which audience a customer's workload asks its cloud for (issuer ADR-057 C10, OPEN 3). No signature depends on it. SPEC §17.8 and the guide mark it, and neither states a value.

**Follow-ups, not done here** (the four codes are in `docs/error-reference.md` since, marked not released): SPEC §4.0.1 says auto-detect probes Google first; go, ts, java and the guide all probe GitHub first.

## 2026-12-22 — Error reference: invalid_bearer replaces bff_bearer_invalid/expired; invalid_role retired; unauthorized row amended (issuer v0.161.0)

Issuer v0.161.0 answers a refused platform token with ONE code, `invalid_bearer`, on every gate (SPEC §4.0 rule 4a; owner ruling 2026-12-21). The error reference had two rows for the old `/auth/*` codes, `bff_bearer_invalid` and `bff_bearer_expired`; they are merged into one `invalid_bearer` row, written now because the issuer release is cut and a row earlier would have described a live issuer wrongly. The row states the SDK versions that re-mint and resend once (go 0.84.0, ts 0.71.0, java 0.67.0) and that rule 4b routes are never resent.

The `bff_bearer_invalid_role` row is deleted: no issuer code emits it (SPEC §4.0 orders it retired in this release), so a partner searching for it could only be misled.

The `unauthorized` row said "The SDK will not retry". That became false for current SDKs, which retry once when the server code is `invalid_bearer` or the 401 has no code. The row now says so and points at `invalid_bearer`. No new claim beyond SPEC §4.0 rules 4a/4b.

The vendored plugin copy was refreshed with `claude-plugin/scripts/sync-references.py`. `mcp/src/generated/index.json` is gitignored and rebuilt by `make mcp-test` (passes, 37 tests), so nothing of it is committed. No CHANGELOG entry: docs-only, no SDK release.

## 2026-12-21 — CI run 50815959610 red: java quickstart pinned 0.66.0 after the bump to 0.67.0

RCA. Symptom: `quickstart-java` failed on 89c8619 ("dependency version ['0.66.0'] differs from the released version 0.67.0"). Root cause: the W2 version bump changed `java/build.gradle.kts` but not `docs/quickstart.md:207`, which `scripts/check_quickstart.py` requires to match. Why not caught: `quickstart-java` is in `CI_ONLY_CHECKS` (Makefile:12), so `make prepush` passed 17 of 17 without it. Fix: the quickstart pin is 0.67.0. Prevention: a java version bump touches `docs/quickstart.md` too; the sdk release checklist in a brief names `make quickstart-all` (in a container) beside prepush.

## 2026-12-21 — SDK 4a/4b retry rules, permission words, me.search built (go 0.84.0, ts 0.71.0, java 0.67.0, web-admin 0.32.0)

SDK rules 4a/4b, permission words and me.search built (go 0.84.0, ts 0.71.0, java 0.67.0, web-admin 0.32.0; RULINGS 3). Rule 4a reads the STATED code (go keeps it in an unexported RealmError.statedCode, because Code maps both a code-less body and "unauthorized" to the same value). The rule 4b table is a production constant in each SDK's existing http file (go http.go, ts http.ts, java HttpTransport.java), citing SPEC.md:1019 (RULINGS 10). The origins refresh tests in all three languages expected a retry on 401 unauthorized, which contradicts SPEC.md:959; they now use invalid_bearer (spec wins). me.search returns the body as is (RULINGS 9, bare). The error-reference row for invalid_bearer is NOT written here: SPEC.md:1007 says it lands with the release (RULINGS 1).

## 2026-12-21 — Platform-token retry never resends a one-use secret; permission keys in plain words (plan items 5, 12; SPEC ahead of code)

Plan `plans/console-fixes-audit-v2.md` (root, approved 2026-12-21) items 5 and 12; SPEC first, W1 writes the red tests from it. Both SPEC parts are ADDED, NOT BUILT.

**Item 5: a refused MFA code was sent twice (SPEC §4.0 step 4, amendment 4a/4b).**
- Mechanism (verified in source): issuer `errUnauth` stamps code `unauthorized` on 49 different 401s (non-test call sites, counted 2026-12-21) (`issuer/internal/httpapi/types.go:132`); a refused platform bearer is `"invalid bearer"` (`verify.go:105`), a wrong MFA code `"invalid code"` (`auth.go:1692`). Step 4 (2026-12-14 entry) retries every 401 whose code is `unauthorized` or absent, in go (`go/http.go:84-94`, passthrough `go/passthrough.go:103-113`), ts (`ts/src/http.ts:222-253`) and java (`HttpTransport.java:206-217`). So a wrong code re-minted and resent the same code: two misses and two audit rows for one typed code. The stage trace (2026-12-21 07:52:12, two `invalid code` lines) is the plan's report; the mechanism is verified, that log line is not.
- Ruling (owner 2026-12-21): retry only the 401 that means the platform token is stale; never resend a call that carries a one-use secret.
- 4b (specified now, NOT built): a closed list of method+path routes (13, then 18 after the 2026-12-21 doc-review fix round) is sent exactly once, in all three SDKs and go's passthrough. java's `Request.noRetry()` gates only the EOF resend, not the 401 re-mint: a separate check is needed.
- 4a (how to recognise the stale-token 401): settled by Q1 = A below, the issuer code `invalid_bearer`.

**Item 12: permission keys in plain words (SPEC §6.3, "Permission words").**
- ts `src/permission-words.ts`, re-exported by web-admin; go/java deliberately absent (no consumer). Shape `PERMISSION_GROUPS`, `PERMISSION_WORDS`, `describePermissions`, `permissionSentence`; 15 groups, 32 keys; a group phrase only for a full hold or a read-only hold; an unknown key comes back raw and nothing is dropped; drift test against the pinned fixture and the live `catalogKeys`. The copy is a DRAFT for the owner.
- Supersedes in part: SPEC §6.3 "served live, never a static SDK constant" now binds catalog MEMBERSHIP only; its reason (no drift from the server's catalog) still holds, because the words table decides nothing about membership and shows an unknown key raw.
- Why the owner saw raw keys (verified): `ui/web/src/RealmRoles.tsx:154` skips the catalog fetch in organization mode and `permLabel` (`:164-166`) falls back to the key.

**Questions put to the owner (all three CLOSED 2026-12-21 08:20, answers below each):**
1. **Q1, how a platform-token 401 is recognised.** (A) the issuer gives the bearer refusal its own code (e.g. `invalid_bearer`) and the SDK retries on that code and on the code-less shape only; needs an issuer release before the SDK can drop `unauthorized`. (B) the SDK retries only on `unauthorized` with the exact message `invalid bearer` (one call site, pinned by `bearer_refusal_log_test.go:116`) or on a code-less body; works today, but makes a message text a contract. (C) both: B now, A when the issuer ships it, the message clause removed once that issuer release is live. Recommendation: C. A or C blocks an issuer change and release order; B blocks nothing. The code-less GoFr shape that step 4 cites was not found in the GoFr v1.64.0 module source and is unverified.
2. **Q2, the issuer's served `label`.** The issuer already serves a per-key `label` (`realmrole.Catalog`) that the platform-mode console shows. (A) the console uses only the SDK words, the label stays for API consumers, unchanged; (B) retire the label; (C) move the words and groups into the issuer's served catalog instead of the SDK (reverses the item 12 ruling). Recommendation: A. Blocks nothing in W1.
3. **Q3, sign-in routes on the never-resent list.** `/auth/login` and `/auth/token` are listed (they carry an OTP code, password, passkey assertion or refresh token), so a sign-in made while the BFF's platform token is stale fails once instead of healing as the 2026-12-14 fix made it. Recommendation: keep them listed (the ruling's "any similar"); the 30 s pre-expiry re-mint still covers the normal expiry.

**Owner answers (2026-12-21 08:20), written into SPEC §4.0 rule 4a and §6.3:**
- **Q1 = A.** The issuer gives the refused-platform-token `401` its own code, `invalid_bearer`, and releases it first; the issuer swagger and ADR amendment are written in parallel by another architect. The SDK re-mints and retries once only on `invalid_bearer` or a code-less body, never on any other `401` (`unauthorized` included), and never matches message text. Options B and C are rejected: no message text becomes a contract. The 2026-12-14 tests that retry on `unauthorized` are rewritten to `invalid_bearer`.
- **Q2 = A.** The console shows only the SDK words; the issuer's served `label` stays, unchanged, for API users.
- **Q3 = keep.** `/auth/login`, `/auth/token`, `/auth/token/partial` and `/auth/refresh` stay on the never-resent list.
- **Also ruled:** Cmd K gets a new scoped search route on the issuer. SPEC §7.5 carries a PLACEHOLDER for the `@realm-id/web-admin` method that will call it; its name, path and shape follow the issuer ADR amendment of 2026-12-21, and no path is invented here.

**Owner answers (2026-12-21 09:26), written into SPEC §4.0 rule 4a and §7.5:**
- **Rename, BREAKING.** The issuer's `/auth/*` escort-gate codes `bff_bearer_expired` and `bff_bearer_invalid` (`issuer/internal/httpapi/bff_gate.go:190-261`) become `invalid_bearer`. Readers in this repo (grep, 2026-12-21): no go, ts, java or web code reads either code; `docs/error-reference.md:85-86`, its vendored copy in `claude-plugin/` and the generated `mcp/src/generated/index.json` change WITH the release, not before, because the live issuer still sends the old codes. The 4b never-resend list still wins: the rename makes no listed route retryable.
- **Release order.** The issuer and the BFF re-pin ship in ONE F2 release; the SDK (not released through F2) is tagged shortly before it and carries 4a, 4b, the permission words and web-admin `me.search` together. The owner ACCEPTED the window this leaves (doc-review fix round, 2026-12-21): until the F2 release is live, the new SDK gets no re-mint on a refused platform token from the live issuer, which is replaced only by the 30 s pre-expiry re-mint, as before 2026-12-14.
- **Cmd K route.** `GET /me/search` (ADR-048 § Amendment, issuer commit `3dcc1ed9`); the §7.5 placeholder is replaced by `me.search(q, opts?)` on web-admin's `MeClient`, typed from swagger `MeSearchResponse` / `MeSearchItem`.
- **Q4 (CLOSED = A by the OWNER, 2026-12-21 09:56: keep one retry on `invalid_bearer` for unlisted /auth routes; first closed as a dispatcher clarification, then confirmed by the owner):** does "4b still wins for /auth/* routes" mean (A) the listed routes only, so an unlisted `/auth/*` route (`/auth/mfa/challenge`, `/auth/otp/issue`, `GET /auth/sessions`, `/auth/logout`) is retried once on `invalid_bearer`, or (B) every `/auth/*` route is never resent? Recommendation: A, because `invalid_bearer` means the bearer was refused before the handler ran, so a resend spends nothing. SPEC is written to A and marked "reading to confirm"; B is a one-sentence change to the 4b list. Blocks only the W1 test for an unlisted `/auth/*` route. SPEC §4.0 states A as settled; the "reading to confirm" marker is removed.
- **Doc-review fix round (2026-12-21, review `.scratch/doc-review-w0-contract.md`):** the 4b list gains `DELETE /auth/mfa`, `POST /tenants/{tenantId}/users/{uid}/mfa/confirm`, `POST /auth/device-authorizations/deny` and the two split-key challenge signatures (listed conservatively), after a scan of all 160 swagger paths and 195 operations; `POST /auth/mfa/enroll` is NOT added, because its body carries only the `refresh_token` handle and its code entry is `/auth/mfa/verify` (swagger `/auth/mfa/enroll` description). The escort gate's unchanged codes are listed exactly (`bff_bearer_required` `bff_gate.go:115` included); `bff_bearer_invalid_role` has no emitter and its error-reference rows retire with the release. The issuer ADR-121 amendment owns the wire, SPEC owns the retry rule. The stale `060901a0` parenthetical is deleted.

## 2026-12-16 — Java dudect gate: vary the base in both classes + A-vs-B subject, print the runner CPU (RCA)

RCA for the Java dudect gate failing on CI run 49839082364 (commit 1a356c6, job "Java: gradle test and dudect", step `make dudect-java`). It carries the 2026-12-14 ts fix ("ts dudect gate: vary the base in both classes + A-vs-B subject") over to `java/src/test/java/dev/realmid/sdk/split/CtExpDudectTest.java`.

- **Symptom:** `ctExpIsConstantTime` read max|t| 10.67 against the limit of 10 (best of three attempts); the leaky positive control read 7625, so the harness was not blind. No file under `java/` changed in that push.
- **Root cause (LIKELY, NOT PROVEN):** the Java harness has the shape the ts harness had before 2026-12-14: one base for the whole measurement, and in the fixed class one fixed exponent (3), so the fixed class repeats an identical trace of intermediate values on every call. For ts that repetition was shown to be the cause on Intel Xeon runners (a repeated trace runs slightly slower). It is not proven for Java, because the Java job logged no CPU, so the runner's CPU for run 49839082364 is unknown.
- **Why it wasn't caught:** the ts fix was applied to ts only; the Java and Go ports of the same test were not checked for the same shape. A pass or fail that depends on which CPU the runner draws reads as noise, and the Java job printed no CPU to tell the two apart.
- **Fix:** `measure()` draws a fresh random base (< modulus) per call in BOTH classes, prepared outside the timed region; the fixed class keeps exponent 3 (subject `exp3`). A second subject `avsb` uses two fixed full-weight random exponents drawn at startup. Both must pass. The leaky control runs under the new harness. The limit (10), N (3000), the attempt count (3) and `CtExp.java` are unchanged. `make dudect-java` prints the runner CPU (`lscpu`, as `dudect-ts` does). The input drawing is covered by an ordinary unit test, `CtExpDudectInputsTest`.
- **Job time:** one measurement took about 100 s on the runner (CI log: the control 85 s; three attempts about 299 s). The worst case is now the control plus six attempts, about 12 minutes of gradle time, plus about 2 minutes of setup and `make test-java`, plus the quickstart and examples steps, which that run never reached. The job cap in `ci.yml` is raised from 20 to 25 minutes (`scripts/test_ci_gate.py` pins it) so the added subject cannot time the job out. The gate itself is not loosened.
- **Prevention:** a timing test's inputs vary in both classes in every language port, and a dudect job prints the CPU so a red can be read by CPU type. Not yet done: `go/ctexp_dudect_test.go` `measure()` has the same fixed-base shape (one `base` for the run, fixed exponent 3); it is a separate change in the Go module.
- **Result:** CI run 49856504878 (`387dca2`) passed at the first attempt on an Intel Xeon 6975P-C, one of the CPU models on which ts had failed: `exp3` max|t| 1.65, `avsb` 1.95, leaky control 7831. This supports the cause above. It does not prove it, because the old Java harness was never run on a runner whose CPU was logged.

## 2026-12-16 — The quickstart's code is compiled by CI; its samples fixed (RCA); partner guide 9.1 second platform

**Symptom.** The quickstart's three samples (ts, go, java) did not run. A new partner copying them hit `invalid_config` (ts) or `ErrSessionStoreRequired` (go) at start-up, `declared and not used: claims` (go), a type error on `.build()` where `buildFilter()` was needed and on `mfaProtectedPaths(List<String>)` (java), and a Gradle pin of `0.41.0` against the released `0.66.0`. The verify-only sample said `audience: "your-realm.com"` although a token's `aud` is `realmid:<public_ref>` (ADR-064). The page promised "log a user in" but a new realm has no sign-in provider.

**Root cause.** Nothing compiled the code blocks of `docs/quickstart.md`. `sessionStore` became required (owner ruling 2026-10-01) and the Java release moved on 25 versions, and the page was never touched, because no check read it. The Go examples under `go/examples` had CI (2026-12-16), the ts and java ones did not.

**Why it wasn't caught.** The page is prose to every existing gate: `doc-claims` checks named claims, not code; the example builds covered Go only; the first person to run the samples was a partner. **Compiling is not running** (found by the independent review of the first fix): the compile check alone passed pages that still left a newcomer with a dead server. Run from an empty folder the first version failed three ways: the ESM-only package under `npm init -y` (`ERR_PACKAGE_PATH_NOT_EXPORTED`), `go get` with no `go mod init`, and a Java `/health` that the filter exempted while no servlet answered it. The page also named a Redis session store that no SDK ships, the wrong console labels (API keys are under Settings → Tokens & SDK, the realm id is the "Platform ID" under Settings → General) and a `make check-quickstart` that did not exist.

**Fix.** `scripts/check_quickstart.py` extracts every ts, go, java and Gradle block and compiles it against this tree (go: module with a `replace`; ts: strict `tsc --noEmit`, `@realm-id/sdk` mapped to `ts/src`; java: the doc's own Gradle block as the build file, `dev.realmid:sdk` substituted by `java/`). It prints blocks found and compiled per language and fails on none, on a skipped block, and on a Java pin that differs from `version =` in `java/build.gradle.kts`. A block that is not a whole program carries `<!-- quickstart: fragment [prelude: ...] -->` (an HTML comment, invisible when rendered) and is still compiled, wrapped. Targets `quickstart-go|ts|java` run in the go, ts and java jobs; `build-ts-examples` and `build-java-examples` compile the two example apps, which already compiled. The samples are fixed (session store, claims, `buildFilter()`, pin 0.66.0, audience, a `/me` returning the claims); cookie-parser is dropped, since the middleware reads the cookie itself. The page now says a provider must be added first (Settings → Login providers) and that a memory store is for one replica. New section 9.1 of the partner guide, "Use a second platform to test".

**Second round (review).** The page now gives every command from an empty folder and `scripts/follow_quickstart.py` (`make follow-quickstart`) runs the page's OWN blocks, extracted, in a clean container against the published packages (npm 0.70.0, Go v0.83.0, Maven 0.66.0), then requires `/health` 200 and `/me` 401: green for all three. It needs docker and the network, so it is a make target and a release gate to run by hand, not a CI job. The checker also now fails on any fence it does not recognise (`~~~`, four backticks, attributes, blockquote, bare, tsx/js/golang/gradle; only bash, text and json are allowed uncompiled), compiles the Gradle block byte for byte (the harness adds only the `includeBuild` substitution to settings), refuses a prelude that says `any` or redeclares an SDK export, installs what the page's own `npm install` lines name (unpinned, so express 5 is what is type-checked), and `release-check.sh java` fails when the page's pin is not the release.

**Version rule.** The Java pin is compared with `version = "..."` in `java/build.gradle.kts` (the release commit bumps it, the tag follows), not with the CHANGELOG, because the build file is what the artifact is built from.

**Prevention.** The check is in CI, and a stale pin, a missing required field or a changed signature turns the job red. The `/login` body wording `{ method: "firebase", providerToken }` was verified against the middleware (`method` default `firebase`, `provider_token` or `providerToken`) and kept; the issuer's `grant_type` is the SDK's, not the browser's.

**Evidence.** The check was run on the old page first: go 0 of 1 (`declared and not used: claims`), ts 0 of 2 (`RealmConfig`, `Cannot find name 'token'`), java 0 of 1 plus the pin. Then green: ts 2 of 2 (1 fragment), go 1 of 1, java 1 of 1. The check's own tests (including a broken block going red) are in `scripts/test_check_quickstart.py`, run by `make script-tests`. No version bump: docs and CI only, no file under `go/` changed.

## 2026-12-16 — CI builds and vets the two Go example modules

**Why.** `go/examples/admin` and `go/examples/server` are separate Go modules with a `replace` line to the core and no tests, so no CI job built them: an SDK change that broke an example went unseen.

**What.** `scripts/go-addons.sh examples` runs `go vet ./...` and `go build -o /dev/null .` in each module of a new `EXAMPLES` array (all of them run even when one fails; `go-addons: <dir>: FAILED`, then `built N of 2 examples`, exit 1 on any failure). `make build-go-examples` calls it, is listed in `CI_ONLY_CHECKS`, and is one more step of the existing `go-addons` CI job (job name unchanged). `scripts/test_go_addons.py` fails when a `go.mod` appears under `go/examples` that is not in `EXAMPLES`. Nothing under `go/` changed, so no release is forced; the tracked binary `go/examples/admin/admin` was left alone.

**Evidence.** The new tests were red first (usage exit 2, no `EXAMPLES` array). The script is green on the real repo and red on a broken copy in a `golang:1.27` container; see the commit for gate counts.

## 2026-12-16 — A release tag counts only CI runs on main (owner ruling)

- **Why.** `scripts/require_green.py` counted a manual run from ANY branch. Someone could start CI by hand on an unmerged branch, get green, and push a release tag on a commit nobody merged.
- **Decision (owner, 2026-12-16).** A run counts only when it ran on `main`, by push or by hand. A hotfix is merged before it is tagged. A red manual run on another branch no longer blocks either: it is not a run on `main`.
- **Also fixed.** A JSON list from `gh` printed a traceback; it is now "cannot verify" (exit 2). It refused before too.
- **Limit.** GitHub's own rule for `go/` tags asks for `all green` on the commit, from any branch; rulesets have no "on main" condition for a check. The tag gate carries that half, so a hand push without the hook could still tag an unmerged green commit.
- Tests first, 4 seen red. The same file and tests are in cli.

## 2026-12-16 — GitHub refuses a go/ tag without green CI; java 0.66.0 released alone (owner rulings)

**The tag rule.** Owner approved 2026-12-16, after a trial in a throwaway public repo (8 of 8 tag pushes as expected).
- **Why:** a `go/` tag IS the release and cannot be withdrawn, and the tag gate lives in the pre-push hook, so a machine without the hook, or an old checkout, could push past it.
- **What:** ruleset `29661345` ("go tags need green CI") on `refs/tags/go/v*` and `refs/tags/go/**/v*` requires the check `all green` from GitHub Actions on the tagged commit, on creation too, with an empty bypass list. Read back from GitHub as stored.
- **Not tried:** a refusal on this repo (if the rule failed, the test tag would be a permanent Go version), and creating a tag through GitHub's website or API.
- **Consequence:** renaming the `all green` job blocks every `go/` tag until the rule is changed too. `ts-v*`, `java-v*` and `web-v*` are not covered: their tags only start a publisher, which can still refuse.
- **Undo:** set the ruleset's enforcement to disabled.

**java `0.66.0` goes out alone.** It carries the platform-token re-mint that go `0.83.0` and ts `0.70.0` already shipped (RCA: the 2026-12-14 entry), plus the typed `passkey` offer and the clock wiring. go and ts have nothing else to ship. Minor, not patch: record patterns over `IdentityProvidersResponse` stop compiling. `java/README.md` told readers to install `0.1.0`; it now names this version.

## 2026-12-15 — Public repo: suites run in GitHub CI, the pre-push hook keeps the lint checks, a release tag needs a green run

Why: owner rule 2026-12-14: a public repo runs its test suites in GitHub CI, not on the laptop. sdk is public. Approved plan: `plans/2026-12-15-public-repos-ci-split.md` in the umbrella repo (Part 2; cli was the pilot and has released once through this path).
What replaces the local suites:
- The pre-push hook runs exactly `make prepush`: the lint checks (gofmt, vet, unreleased-Go, taxonomy, changelog order and Go tags, doc claims, plugin references, TODO and CLAUDE.md hygiene, workflow lint and parity), the secret scan, `contract-parity` and the tag gate. No test suite. `make check` is a stub that exits 2 and names `make prepush`. The old escape variable `REALMID_SKIP_PREPUSH` stops working and nothing replaces it.
- One `ci.yml` runs every suite (Go, the two Go add-on modules, ts, web, java, the docs server, the script tests, the gate tests, the secret-scan self-test) and ends in a job named `all green`, which fails unless every other job passed. `workflow-hygiene.yml` is folded into it. The publisher workflows still call `ci.yml` with a `scope`; a scoped call skips `all green`, so a partial run never looks like a full one.
- The tag gate refuses a release tag unless it is annotated, `make release-check` passes, and `ci.yml` has finished green on that exact commit. Accepted forms: `go/v`, `ts-v`, `java-v`, `web-v`, `go/secrets/gsm/v`, `go/secrets/redis/v`. The five older forms on origin start no workflow and are refused. A branch and a tag are never pushed together.
- The two Go add-on modules are tested in CI and, at release, built against the PUBLISHED core with the local `replace` line removed, so an add-on tag needs its core version published first.
- `contract-parity` stays in the hook and still FAILS when the issuer repo is not beside this one (a check that quietly does nothing has let bugs through here before). A tag-only push skips it, because it reads the working tree, not the tagged commit.
Working rule: main can be red for a few minutes after a push, because tests no longer run before it. A red main is fixed or reverted before any other work in this repo, and nothing is tagged, packed or deployed from a commit that is not green.
The tag gate is its own commit, separate from the move of the suites, so it can be reverted alone. The cost: with it reverted, a tag push runs only the secret scan, not even the annotated-tag and `release-check` checks the old hook had. Until it is back, releases go only through `release.py` in the root repo, which runs `release-check` and waits for green CI itself. Prefer a fix over the revert.
Known gap until the root repo's wave 5 lands: the Go and ts tests that compare sdk's role lists with the issuer's pass in CI without comparing, because CI has no issuer checkout. That comparison runs nowhere until wave 5 puts it in the root job. No sdk release is cut before then.
Supersedes: the 2026-09-06 (preflight) decision, a local `make check` as the push-time mirror of CI (its lint half stays in the hook; the suites move to CI), and the 2026-09-18 (local gates) decisions 1 and 3: tag pushes gated by `make release-check` alone (now the tag gate, which also needs a green CI run) and the hook test suite `scripts/pre-push.test.sh` (rewritten to drive the real hook, make and tag gate). Their text is kept below as history.

## 2026-12-15 — workflow-preflight re-vendored; its other two vendored suites join make check

- **Why.** The vendored checker was at `75ecc67b2274`, before its check of reusable-workflow calls became part of `lint`. Re-vendored to canonical `54cb895d089b` (`vendor.sh --check`: 7 files compared, 0 drifted). `lint` now reports `examined 3 calls (0 remote checked, 3 local left to actionlint), 0 callee contracts`, 0 findings.
- **Negative control.** This repo calls only its own workflows, so the control used a temporary workflow file, never committed, with one call to a public shared workflow. With the input `project_name` spelt right there was no input finding; spelt `projct_name` it reported `UNKNOWN_INPUT`. The file was deleted.
- **Vendored suites.** `make check` ran only `test_workflow_preflight.py`. It now also runs `test_command_calls.py` and `test_hookaudit.py`. All three are laptop-only for now; they move to GitHub CI with the rest of this repo's suites.
- `scripts/__pycache__/` is ignored and no `.pyc` is tracked.

## 2026-12-14 — platform token: re-mint on a generic 401 and retry once, wall-clock expiry window (all three SDKs, RCA)

Owner ruling 2026-12-14 ("fix it now"): folded into the current release wave rather than parked. SPEC §4.0 steps 3-4 (commit `2688906`, code-less clause after) first, then go/ts/java.

- **Symptom:** in the local e2e stack (run-7, 2026-12-14) every anonymous BFF call (`GET /identity-providers`) returned `401` for ~3 min after the laptop slept 8 min; the issuer logged "invalid bearer" for the BFF's OWN platform JWT. It healed by itself at 10:13:00Z, within 1 s of the SDK's own re-mint time.
- **Root cause:** two gaps in the platform-token cache, identical in go/ts/java. (1) Go measured the 30 s pre-expiry window with `time.Now()`'s MONOTONIC reading, which stopped while the VM was paused, while the issuer judges `exp` on the wall clock; the SDK kept presenting a token already expired by the issuer's clock (ts/java already used a wall clock). (2) Nothing re-minted on a refusal except the origins list (`origins.go` fetchPage and its ts/java twins), so every other platform-bearer call reused a refused token until its own window: up to ~4.5 min of `401`s for ANY early invalidation (session revoked, key rotation, store reset), not only a pause.
- **Why it wasn't caught:** SPEC §4.0 only described the pre-expiry re-mint; the refusal case and the clock basis were unstated, so each SDK copied the origins-only retry. No test paused a clock or refused a still-fresh token outside origins. Prod's low traffic and the absence of pauses on Cloud Run hide it.
- **Fix:** SPEC §4.0 step 3 (wall clock) and step 4 (re-mint on a GENERIC 401 and retry once; generic = stated `unauthorized` OR code-less, because GoFr's auth middleware refuses an expired bearer with no code; never on another code, never twice, never for a non-platform bearer, never for a token minted under 5 s ago; a caller holding an already-discarded token retries with the current one; concurrent re-mints collapse). One central retry in each SDK's shared HTTP path (go `httpClient.do`, ts `HttpClient` request/requestRaw, java `HttpTransport.exchange`); the origins-only hand-rolled retry is REMOVED in all three, since keeping it would retry twice and skip the 5 s floor. Go's `Realm.Do` (the BFF's `/api/*` passthrough) built its own request and bypassed the shared path, so it got the same retry, buffering the body to re-send it and returning a non-retried 401 with its body intact. Go `0.83.0`; ts and java in their next release.
- **Prevention:** a test per SDK for each SPEC step-4 clause (generic and code-less 401 re-mint once; `x_user_token_invalid` and `platform_bearer_required` do not; fresh-token floor; one re-mint for concurrent refusals; non-platform bearer untouched), plus Go's passthrough (body re-sent; non-retried 401 body readable). Go also pins that the cached expiry carries no monotonic reading. Issuer follow-up filed: `issuer/TODO.md:"invalid bearer" hides WHY`.

## 2026-12-14 — ts dudect gate: vary the base in both classes + A-vs-B subject; publish-npm dudect failures (RCA)

RCA for the repeated `publish-npm` / ts dudect gate failures (owner ruling 2026-12-14, root `DECISIONS.md` "sdk ts dudect: Intel failures are a repeated-trace artifact").

- **Symptom:** the ts dudect gate (`ts/src/ctexp.dudect.ts`, `npm run dudect`) went red on `publish-npm` and CI runs (45584554892, ts-v0.62.0, ts-v0.69.0 and the 12-13 runs) with max|t| 11-18, and passed on other runs of the same commit. Retries (DUDECT_ATTEMPTS) did not help when every attempt landed on the same CPU type.
- **Root cause:** the harness held ONE base constant for the whole run, so the fixed class replayed an IDENTICAL trace of intermediate values on every call. GitHub's Intel Xeon runners (6975P-C, 6973P-C, Platinum 8573C) run an exactly repeated trace about 0.3-0.9% slower; AMD EPYC does not. Probe runs: 49240511608 (ctExp failed on all 5 Intel jobs, 12.1-18.1; AMD 1.52), 49254718157 (bare ctMontMul with constant operands passed on Intel, a fixed full-weight exponent vs fresh failed 10.6-19.5), 49259597413 (random base in both classes: every variant passed on every CPU, fixed exponent 1.49-2.57, A-vs-B 0.64 and 2.21, exp3 0.81 and 0.95; the leaky control still failed at 4960). The cause of the CPU effect (a data-dependent prefetcher is one candidate) is UNVERIFIED; it is not the exponent's value, since A vs B cannot be told apart.
- **Why it wasn't caught:** a constant-base harness, and a pass/fail that depended on which CPU the runner drew. Earlier fixes (flake guard, larger time budget) treated it as scheduler noise; a rerun that landed on AMD read as proof.
- **Fix:** `ts/src/ctexp.dudect.ts` draws a fresh random base (< modulus) per call in BOTH classes, prepared outside the timed region; the fixed class keeps exponent 3. A second gate subject, A-vs-B (two fixed full-weight random exponents drawn at startup, fresh base per call), is added and both subjects must pass. The leaky square-and-multiply control stays on exp3 under the new harness and must still reach |t| >= 10. `ctExp` itself is unchanged.
- **Prevention:** vary the public inputs in both classes, so no trace repeats; A-vs-B shows a pass is not an artifact of a low-weight exponent. A dudect red is read by CPU type (the ts job's "Runner CPU" step prints `lscpu`'s model; added after `6a84d73`, whose log carried none, so its pass counted toward nothing) before it is called flake or leak. Publish only after the gate has passed on Intel runners at least twice (owner). **Met 2026-12-14:** CI 49275124328 (`1cd6f81`) and 49281881321 (`15e84d8`), both Xeon 6975P-C, exp3 1.11 / 2.34, A-vs-B 1.71 / 1.19, leaky control >= 4521; CI 49278304761 (`d021677`) passed on AMD EPYC 9V74 and did not count. Run 49281546863 (manual dispatch on main) was **cancelled by design**: the `15e84d8` push superseded it (`cancel-in-progress`), not a failure. Published as `ts-v0.70.0`.

## 2026-12-13 — UX audit W6 round 3: web-react 0.7.4 DeviceApproval names the account, no destructive preselect, a way forward from an unknown code (F4)

### UX audit W6 r3: device approval page (V2/F4, LINK-14, LINK-K1)

Commits: sdk 9a4bf4e (web-react 0.7.4, not tagged or published); ui 94e5258 (vendored tarball + styling); root e449714 (test.fail markers removed).

### V2/F4: device approval said "Signs in as: You", dead-ended on an unknown code, and looked unfinished
- Symptom: "Signs in as: You" and "Connected as you." did not name the account; the unknown/expired-code view was one sentence with nothing to click; the details `dl` was indented by the browser, the fieldset had the raw border, and Deny/Cancel looked disabled (full-width dim `lg-deny`).
- Root cause: `<DeviceApproval/>` hard-coded "You"/"you" for the self case and had no prop to name the account; its not_found/expired returns rendered a notice with no actions; the ui mounted it with no styling for the documented `realmid-device__details/detail/choice/actions` parts and reused the sign-in card's full-width dim `lg-deny` for Deny/Cancel.
- Why it wasn't caught: the unit tests pinned "You" as the intended copy and had no test of the dead-end views' actions; the ui never looked at the page at rendered size, and jsdom computes no layout.
- Fix: `selfLabel` and `homeHref` props (web-react 0.7.4); "Enter another code" button plus optional "Go back" link on unknown/expired views; ui passes the profile email (else name) and `homeHref="/"`; scoped CSS on the documented class names; guard tests in `device-approval-styles.test.ts`. "No destructive option preselected" already held (both radios start unchecked); now pinned by a test. Session defaults written into sdk/docs/device-approval-component.md and ui/docs/device-approval-screens.md § 4 items 6-7.
- Prevention: a CSS-text guard for each themed part; the e2e LINK-14b step asserts the email in "Signs in as".

### LINK-K1: React key warning on the approval page
- Fixed by 0.7.3 (committed earlier, unpublished); now vendored as 0.7.4, so the marker was removed. The e2e KNOWN_WARNINGS quieting (comment + init script) was left alone: out of scope for "only those markers".

## 2026-12-13 — UX audit W6 round 2: web-react DeviceApproval keys its action row (B21) (RCA)

UX audit W6 round 2 (findings: root `plans/2026-12-13-ux-flow-findings.md`; root `DECISIONS.md` 2026-12-12 "UX audit runs for real"). Commits: sdk 7e70582 (web-react 0.7.3, not tagged or published); ui a0b6ab9 (vendored tarball). Merged by the W6 round-2 verify step from the unit's RCA records; one block per finding, each with Symptom, Root cause, Why it wasn't caught, Fix, Prevention where the unit recorded them.

**B21 DeviceApproval unkeyed children console error.**
- Symptom: every render of <DeviceApproval/> logged "Each child in a list should have a unique key prop".
- Root cause: `actions(...c)` rendered its rest-array `c` as an unkeyed array child (Children.toArray did not clear React's dev warning either; per-item Fragment key does).
- Why it wasn't caught: no test spied console.error.
- Fix: wrap each action in `<Fragment key={i}>`; web-react 0.7.3; re-vendored in ui.
- Prevention: B21 test asserts no key warning on render.

## 2026-12-12 — CI runners pinned to ubuntu-24.04 (owner ruling)

Owner ruling 2026-12-12 (root `DECISIONS.md`, post-release rulings): pin the six service/client repos the way root was pinned. 13 `runs-on: ubuntu-latest` lines in 6 workflow files are now `ubuntu-24.04`; 0 remain. Why: `ubuntu-latest` moves without notice. When it moved to Ubuntu 26.04 in 2026-11, Playwright refused to install and docker `.Id` changed meaning, and two root release pairs burned. A pinned label changes only when we change it. The `printf … ubuntu-latest` line in `workflow-hygiene.yml` is a canary fixture and stays. No repo guard was added, because the vendored preflight does not flag a plain `ubuntu-latest` job. Root asked devops for a canonical check.

## 2026-12-12 — taxonomy-parity learns may-arrive literals (make check red since 67e552b)

**Symptom:** `make check` failed `taxonomy-parity.py`: "web core declares `mfa_too_many_fails` which the ts SDK taxonomy lacks". Local `main` could not be pushed.
**Root cause:** 67e552b added a third kind of web core code, the SPEC §3.3 "may arrive" literal (typed on the union, not registered). The checker knew two kinds: shared with ts, or browser-only (`WEB_ONLY`). It read the new literal as drift.
**Why it wasn't caught:** 67e552b ran the web typecheck and its own tests, not the full `make check`, before committing.
**Fix:** a `WEB_MAY_ARRIVE` set in `scripts/taxonomy-parity.py`. Every entry must still be on the web core union AND excluded from `KNOWN_ERROR_CODES`, so a code that becomes registered cannot hide behind the list (it then has to join the ts taxonomy). Adding `mfa_too_many_fails` to the ts taxonomy was rejected: per the SPEC §3.3 ruling, registering it is a separate, breaking decision.
**Evidence:** rc=0 on the real tree. Negative controls, each restored after: `KNOWN_ERROR_CODES` retyped to `Record<ErrorCode, true>` gives rc=1 "is not excluded from KNOWN_ERROR_CODES"; the union line deleted gives rc=1 "no longer on the web core union".
**Prevention:** run the whole `make check` before a commit that changes the `ErrorCode` union. The pre-push hook runs it and caught this before anything reached the remote.

## 2026-12-12 — S3: jwksTimeoutMs validation test, sdk-21 closure

S3 (open-items): `jwksTimeoutMs` validation was untested; sdk-21 body-stall already fixed (c61d268, test "body that stalls"). Added `construct: jwksTimeoutMs must be a positive finite number` in `ts/src/verifier-jwks-failure.test.ts` (0, -1, NaN, Infinity throw). Not a bug fix: no RCA, no code change. Proved it bites: removed the guard at `verifier.ts` (3 lines) by Edit, run failed `not ok 6 - construct: jwksTimeoutMs must be a positive finite number`, guard restored by Edit, 7/7 pass. `ts/CHANGELOG.md` now states the rule; sdk-21 archive line closed with the evidence. `TODO.md:"does not pass `jwksTimeoutMs`"` stays open.

## 2026-12-12 — mfa_too_many_fails typed as a may-arrive literal in web core

Item 10 (owner ruling 2026-12-12): type `mfa_too_many_fails` in the web core `ErrorCode` union as a "may arrive" literal, with no re-classification. Not a bug fix (no RCA).

Design: the literal is added to the union; `KNOWN_ERROR_CODES` is retyped `Record<Exclude<ErrorCode, "mfa_too_many_fails">, true>` so it is typed but never registered. `isKnownErrorCode` and `errorDetails` are unchanged. OQ Q2/Q3 answered "unchanged by this ruling": it arrives on `code` only via `classifyKeepingServerCode` MFA routes, else `details.server_code`. SPEC section 3.3 states it.

Red: `web/packages/core/typetests/may-arrive.ts` via `tsconfig.typetest.json` (noEmit), chained into the package `typecheck` script (run by preflight "web: typecheck"). A comparison in a `src/*.test.ts` would be inert (tests are excluded from tsc and run by tsx). Before the edit: `typetests/may-arrive.ts(7,10): error TS2367: ... 'ErrorCode' and '"mfa_too_many_fails"' have no overlap.` Green after.
Guard (not a red; passes before and after): `src/may-arrive.test.ts` asserts `isKnownErrorCode("mfa_too_many_fails") === false` and the envelope keeps it in `details.server_code`.

Closed the OPEN-QUESTIONS section and the TODO line. Registering the code stays an unmade, breaking decision.

## 2026-12-11 — TS dudect retry budget could never fit a second attempt (flaky test fix, ts-v0.69.0 publish)

**RCA (bug fix, flaky test).**
- *Symptom:* the `ts-v0.69.0` publish-npm run `48747368639` failed on `npm run dudect`: `ctExp max|t| >= 10 in all 1 independent attempts [11.64]`, then `attempt 2 skipped: time budget spent`. The leaky control reached 3657. npm never saw 0.69.0.
- *Root cause:* the 2026-12-09 fix retries up to 3 times but stops once `DUDECT_BUDGET_S` (420) is spent, measured from the first attempt. One attempt is 2 × 1500 calls at ~140 ms on the CI runner, about 420 s, so attempt 1 always spent the whole budget and the guard was single-shot in CI. The 15-min job cap left no room for a second attempt either.
- *Why it wasn't caught:* the 12-09 evidence was 12 local Docker runs, where one attempt is far faster than 420 s, and every CI run since passed on its first attempt, so the retry path never ran where it mattered. Nothing checked that the budget covers more than one attempt.
- *Fix:* `DUDECT_BUDGET_S` default 420 → 1200 and the TS job's `timeout-minutes` 15 → 30, so three attempts (~21 min worst case) fit. N and the limit are unchanged, so sensitivity is unchanged; a passing run still takes ~9 min. `ts-v0.69.0` is re-cut on the fixed commit (safe: the publisher refused before npm saw the version).
- *Prevention:* the script header and the `ci.yml` comment both state the rule (the budget must exceed two attempts at CI speed) and cite this entry.

## 2026-12-11 — ts/web/docs TODO batch: JWKS timeout, onAuthFailure stage, mfaVerifyOtp IP, sibling lock, doc fixes

**Context.** Owner 2026-12-11: "take up all the Do Now items". The ts/web/docs batch of the sdk TODO, each item re-verified live first.

**Decision / fixes (each with its RCA).**

- **ts JWKS fetch had no timeout.** Symptom: a hung JWKS endpoint held every ts verify waiting on the shared fetch. Root cause: `Verifier.fetchJwks` called `fetchImpl(url)` with no signal or deadline, and SPEC §2 documented that as the caller's problem. Why not caught: no test fed a never-answering fetch. Fix: `jwksTimeoutMs` (default 5000, java's bound) aborts the request and races the wait, so a fetch that ignores the signal also ends; fails `jwks_fetch_failed`. SPEC §2 now says so. Prevention: `verifier-jwks-failure.test.ts` hang test. The bound is 5 s not go's 30 s because java is the closest peer (a blocking verify path) and the shared fetch gates every request.
- **`onAuthFailure` was called without `stage` (SPEC §10.5).** Root cause: `respondAuthFailure` had no stage parameter; the hook type had two arguments. Not caught: the observe-only tests assert the hook ran, not what it was given. Fix: optional third argument `stage` (`AuthFailureStage`), `origin` for the origin guard, `verify` for the bearer paths. Backwards compatible. NOT fixed, kept open in TODO: the login/refresh/mfa-verify handlers never call the hook at all. Prevention: stage test.
- **ts `mfaVerifyOtp` dropped `onBehalfOfIp`.** Root cause: the wrapper listed its fields by hand and omitted the one `mfaVerify` accepts, so a partner's direct OTP verify shared the issuer's per-IP bucket. Not caught: no test on the wrapper's header. Fix: pass it through; test asserts the header present and absent. Java half stays open.
- **sdk-40 (ts dudect cap/flake) was already fixed**: job cap 15 min at `.github/workflows/ci.yml:202`, fail-only-if-all-3-attempts-leak in `ts/src/ctexp.dudect.ts`, entry 2026-12-09 above. Only its header comment still said "10 min"; corrected. Closed.
- **Docs.** Partner guide now states the `role` claim is a contract and not to key product authorization off it. `SPEC.md` bridge sentence no longer conditional on `require_bff_login` (flag removed, ADR-088; closes the issuer TODO item). web-admin `0.29.0`/`0.30.0` changelog headings marked not published (checked: `npm view` lists `0.28.0` then `0.30.1`).
- **Test file with a private id in its name** renamed `contacts-proof.test.ts` (public repo).
- **Siblings typechecked against a published `@realm-id/web`.** Root cause: admin/firebase/google devDependency ranges stopped at `^0.8.0`, so npm installed nested registry copies instead of linking `packages/core`. Not caught: green CI either way. Fix: devDependency `^0.16.0` (as bff-realmid/react) and the lockfile regenerated, no nested copies. Prevention: grep the lock for `packages/*/node_modules/@realm-id/web`.
- **Review fix-up (JWKS body, web gate).** The first 5 s bound ended at the response headers; a body that stalled after `200` still hung every verify. Fix: one deadline now covers fetch and `resp.json()`, `jwksTimeoutMs` must be a positive number, red test with a never-ending body stream. The sibling-devDependency change ran the CI-faithful web gate on the host (ts build, `npm ci`, core build, typecheck, tests: rc 0, 481 tests). Prevention gap filed in `TODO.md`.
- **Not built: `mfa_too_many_fails` in the `ErrorCode` union** (registering it moves it off `details.server_code` for callers branching on it, SPEC §3.3): owner questions filed in `OPEN-QUESTIONS.md` § "Type `mfa_too_many_fails`", item stays open.

## 2026-12-11 — do-now batch sdk-goj: hook-message change reversed, Realm clock wiring, java dudect, pre-push self-test clone, passkey typing, doc fixes

Batch `do-now/sdk-goj` (nothing released, tagged or version-bumped). Fix-up round: sdk-39 re-opened (below); the java 0.40.0 changelog bullet now names the silent constructor rebinding (`RoleCreate` 4-arg and `RolePatch` 3-arg keep their signatures with a new meaning); the ts/java twin of the hook-wording leak is filed in TODO.md as pending the ruling; the plan draft moved to `plans/`. NOTE: the go hook-wording change was reversed (see Fixed); the question stays open.

**Fixed**
- Go `asRealmError` hook-wording change (`0b6c41d`) was REVERSED in the next commit: it decided an open owner question (`OPEN-QUESTIONS.md` § Partner handler and hook error text reaches the SPA body) that the dispatcher may not decide. go/ is byte-identical to main again, so no `const Version` bump or go CHANGELOG entry is due. The TODO item stays open (go), the ts/java twin is reworded as pending the ruling; the open question points at `0b6c41d` for reference.
- Java `Realm` passes its injected clock to `RealmInfoClient`, so the 30 s discovery retry window follows the injected clock. Symptom: tests with a fake clock could not advance past a failed discovery. Root cause: the 3-arg constructor (system clock) was used. Why not caught: `RealmInfoClientTest` built the client directly. Fix: one argument. Prevention: `RealmInfoClockWiringTest` goes through `Realm.builder()`.
- Java `CtExpDudectTest.ctExpIsConstantTime` verdict is the minimum max|t| over up to 3 runs (stops at the first under 10), `DUDECT_RUNS` overrides. Cause of the flake: a single measurement on a shared runner is hit by scheduling noise (1.28 and 11.19 on one commit); a real leak is in every run, a noise spike in one, so the minimum separates them. The positive control is ONE run (the leak scores ~1900 to 4600 against a limit of 10; three control runs added job time against the Java CI job's 15 minute cap: `gradle dudect` took 6m49s with the 3-run control, 2m55s on the host with the 1-run control). Measured on the host: control 4630.2, ctExp 0.78. The limit is NOT raised. The spread of single runs was not measured first (the item asked for it); the cause is named, not measured. Same approach as the ts fix of 2026-12-09.
- `scripts/pre-push.test.sh` runs its tag cases (`go/v9.9.9`, `ts-v9.9.9`, `web-v9.9.9`) in a throwaway clone under `.scratch/`, with the working tree's hook and scripts copied over it, and scrubs `git rev-parse --local-env-vars`. A death between create and delete can no longer leave a release-shaped tag in the real repo. Run on the host: cases 1, 2, 3 and 5 pass; case 4 (a branch push runs `make check` on the real tree) FAILS in the worktree because it has no sibling `issuer/docs/swagger.yaml` and no `mcp/node_modules` (environmental, unrelated to this edit). The item therefore stays OPEN in TODO.md (integration_pending: needs the full umbrella checkout), and `git-env-leak.test.sh` has no leak case for this script yet.
- ts + java type the identity-providers `passkey` object (`rp_id`, `sign_in`), at parity with go 0.81.0; absent stays absent. Java adds `PasskeyOffer` and a 6th record component with the old constructors kept.
- Docs: SPEC §X.4/§X.6 no longer show `realmId` / `RealmID:` on the OTP login request (no SDK has the field); `java/CHANGELOG.md` 0.40.0 now records RoleScopes and the `required_mfa_methods` / `can_invite_roles` removals.

**Not built: sdk-54 (java) and sdk-61 (go) `IntegrationsClient.MintToken`.** The removed `grant_type=integration_installation` login is replaced by a two-call, two-realm flow (source platform token mints an install pass with a required `source_org_id`; the target's platform token plus the pass in `X-User-Token` goes to `/auth/token`). It is not a like-for-like swap and changes the public signature, so it is a plan draft with owner questions: `plans/2026-12-11-sdk-54-61-integration-install-pass.md`. The two TODO items stay open.

## 2026-12-10 — Adopt reusable-workflows v6.9.0 (F-052..F-055): re-vendor preflight, enforce the caches check

Why: owner ruling 2026-12-10, adopt RW v6.9.0 (F-052..F-055). Re-pinned to v6.9.1 (babcbe6c) before commit: v6.9.1 changes only the env-up `missing()` probe, so the reasoning below holds.
What: sdk calls no RW workflow, so no pin moved. Preflight re-vendored (0 drift). The caches check found one PUBLISH_CACHE: publish-npm.yml:publish restored a setup-node cache. Fixed with package-manager-cache: false on that step (no publish input or output changes); no waiver. The check runs in make workflow-lint, enforced (16 jobs, 0 findings).
Stayed pinned: nothing to pin.

## 2026-12-09 — TS dudect timing test: fail only when every independent attempt leaks (flaky test fix)

**Context.** Red-run review of 2026-12-09 (owner rule: every failed run gets a verdict, an RCA and a fix; root `DECISIONS.md` of this date holds the whole table). sdk had one red run in the window: TS CI `45584554892` (2026-11-25, `bbc3bf7`). It is the second sighting: the `ts-v0.62.0` publish hit the same test earlier.

**RCA (bug fix, flaky test).**
- *Symptom:* `npm run dudect` intermittently failed with `ctExp max|t| >= 10`: 16.79 in `45584554892`, 13.12 in the `ts-v0.62.0` publish. The same run's leaky control reached 4427.72.
- *Root cause:* the test took ONE measurement of 1500 calls per class on a shared CI runner. That runner was about 10× slower than usual (mean ~190 ms per `ctExp` call in the log), and scheduler and neighbour jitter produced a single |t| spike. One spike failed the job, although a real leak is systematic and reproduces on every measurement. That the 16.79 was jitter is inferred from the control and the slow runner, not proven.
- *Why it wasn't caught:* the test only ever ran on CI, once per push, with no retry and no record of the max|t| distribution. A limit of 10 is safe against pure noise only on a quiet machine.
- *Fix:* `sdk/ts/src/ctexp.dudect.ts` fails only when ALL `DUDECT_ATTEMPTS` (default 3) independent measurements reach |t| >= 10, and the first attempt under 10 passes. Retries stop once `DUDECT_BUDGET_S` (default 420) is spent, which keeps the job inside its 10-minute cap; a spent budget counts as a FAILURE, never a pass. The limit, N and the crops are unchanged. The leaky control still runs once per job and must reach >= 10, or the run is vacuous (exit 2). `DUDECT_TARGET=leaky` puts the leaky compare in as the subject.
- *Prevention / evidence:* 12 consecutive local runs in Docker passed, with max|t| between 0.84 and 3.07 and the leaky control between 2269 and 5319 every run. They were meant to be 20; heavy's 90-minute cap stopped the batch at run 13. The leaky SUBJECT fails all three attempts (682 / 742 / 788, rc=1), so a retry cannot hide a real leak. Residual risk: a leak small enough to straddle |t| = 10 could pass on a lucky attempt.

## 2026-12-06 — `<DeviceApproval/>` shows a cancelled-passkey note (owner ruling, web-react 0.7.2)

Problem: a cancelled passkey prompt in `<DeviceApproval/>` changed nothing on screen, so the person could not tell whether anything happened. The ui console copy (ui/docs/passkeys-screens.md § 7, accepted by the owner 2026-12-03) has the cancelled line "Cancelled. Try again or use a code."; the sdk's own copy was builder-chosen and had no such line.

Decision (owner, 2026-12-06): add the line. `useDeviceApproval` sets error `passkey_cancelled` on `passkey_cancelled`/`passkey_aborted`; the component renders it as a note (not an alert, a cancel is not a failure) and keeps both buttons. A later attempt clears it (success resets error; failure replaces it with the "didn't work" line). The rest of the passkey copy is accepted as is. Shipped as web-react 0.7.2; SPEC §16.9 and docs/device-approval-component.md §4.7 updated first.

Tradeoff: the hook's `error` is now non-null on a cancel, so a host reading `error` sees code `passkey_cancelled`. Accepted: the code is new and distinct from `passkey_failed`.

## 2026-12-04 — `@realm-id/web` fills `RealmError.details` on every non-2xx answer (bug fix, web 0.16.0)

**What:** the web core transport's generic non-2xx path now passes a `details` map, built by the §3.2 flat sweep (siblings inside `error` and beside it, nested wins, `code`/`message`/`error` never copied), plus `details.server_code` for a code the browser taxonomy does not name. SPEC gains §3.4 stating this for the browser SDK. The sweep is a local copy of `@realm-id/sdk`'s `parseErrorEnvelope`, held equal by a parity test, because the web core takes no runtime dependency. Ships in the same web `0.16.0` that registers `tenant_mismatch`.

**RCA.**
- **Symptom:** the ui console could not read `RealmError.details.server_code` for any BFF refusal; it had to read `body.error.server_code` by hand (`ui/web/src/error-copy.ts` `errorFacts`, ui DECISIONS 2026-12-03).
- **Root cause:** `web/packages/core/src/transport.ts` threw `new RealmError(code, msg, status, parsed)` with no fifth argument. `RealmError` had a `details` field, but only the gate-matched path and `realm.device.*` ever filled it. SPEC §3 (`details?`) and §16 ("the SDKs surface them in `RealmError.details`") already required it.
- **Why it wasn't caught:** the §3.2 sweep and its tests were written for the three server SDKs and for `web-admin` (which dogfoods `parseErrorEnvelope`); the web core had no test asserting `details` on a generic error, and SPEC had no browser-SDK line restating the rule, so no reviewer had a sentence to check it against.
- **Fix:** the sweep helper + the fifth argument; red tests on a nested sibling, a body-level sibling, a clash, and an unregistered code.
- **Prevention:** SPEC §3.4 names the browser SDK explicitly, and the parity test fails if the web copy of the sweep drifts from `@realm-id/sdk`'s.

## 2026-12-03 — Register `tenant_mismatch` in all four SDK taxonomies (owner ruling, not yet built)

**What:** `tenant_mismatch` will become a registered error code in go, ts, java and the web core. It will therefore arrive on `code`, not only on `details.server_code`. SPEC §3.1 and `docs/error-reference.md` will name it too. Implementation is planned work, not done yet. It follows Design → Doc → red test → code, with lockstep version bumps.

**Why:** the BFF sends `400 tenant_mismatch` when someone tries to enrol a passkey for an org that is not the org of their session (`api/internal/handlers/passkey.go:118`). The issuer never sends it. The owner was offered two options: A, register it in all four taxonomies, or B, add a ui copy entry only, following the `missing_tenant_id` precedent of an unregistered code. B was the recommendation. On 2026-12-03 the owner chose **A**. A registered code lets every SDK consumer branch on `code` without knowing that the BFF relays it, at the cost of four SDK bumps. `missing_tenant_id` stays unregistered, because this ruling does not reach it.

**Note:** `scripts/taxonomy-parity.py` checks go/ts/java only, not the web core. The web core list must be updated by hand, unless the plan extends the gate.

## 2026-12-03 — web-bff-realmid 0.10.1 relays methods on the sign-in mfa_required 412

**Symptom.** The BFF's sign-in `412 mfa_required` carries `methods` (e.g. `["totp","passkey"]`), but the `mfa_required` error a `@realm-id/web-bff-realmid` app received had no `methods`, so the MFA prompt could not offer the passkey.

**Root cause.** `extractMfa` in `web/packages/bff-realmid/src/index.ts` copied only the challenge token, tenant id, method and session token, and dropped `methods`. Core reads `methods` when present (the unconfigured-gate path already does), so it never saw it through the configured gate.

**Why it wasn't caught.** The existing gate test asserted only `challengeToken`; no test put `methods` on the 412 body, and the BFF did not send it until the passkeys work.

**Fix.** `extractMfa` relays `methods` when it is an array of strings and omits the key otherwise. Three tests in `preset.test.ts` (relayed, absent, junk). Released as `@realm-id/web-bff-realmid` 0.10.1.

**Prevention.** The tests pin the relay and the omit-when-absent behaviour. No other package needs a lockstep bump: the change is adapter-only and the `@realm-id/web` peer range is unchanged.

## 2026-12-02 — Go passkeys client: choices the SPEC left open (SPEC §16, ADR-126)

**Problem.** SPEC §16 leaves a few Go details open, and the red tests force some of them.

**Decisions (go, passkeys).**
- The middleware ceremony routes answer the BFF camelCase shape (`ceremonyId`, `publicKey`, `expiresAt`, `mfaChallengeToken` only on enrol) and read `tenantId` / `challengeToken` (snake_case accepted too).
- The login and MFA-verify routes also return `recovery_codes`, `recovery_codes_emailed` and `passkey_reenrol_suggested` when present, and the MFA-verify route forwards an `emailRecoveryCodes: true` opt-in. Recovery codes are shown once and the enrol verify is the only place they arrive, so dropping them in the middleware would lose them.
- `PasskeyHandlers`: `TestSPEC16_5_step_up_relayed` drives `DELETE` with verified claims but no `Authorization` header and expects the issuer's `409` back, so the set demands CLAIMS only (401 without them) and relays a missing bearer with no actor (the issuer then answers `actor_required`). The middleware always sets both in production. Implemented as an unexported `MeAuth.relayWithoutActor`, so no public caller can skip the local `ErrActorRequired` check.
- Ceremony begin bodies follow the swagger (`{tenant_id?}`, `{mfa_challenge_token}`, `{refresh_token}`) and do not carry `realm_id`.
- Typed passkey sentinels are set in `errorFromEnvelope` and re-derived in `storedErr.realmError`, because the refresh-race outcome store rebuilds the error from its code alone and would otherwise drop the `errors.Is` cause.
- `authority_test.go` (`TestMiddlewareIngressLanesAreDerivedAndUngated`) was extended with the two new lanes, as the guard itself instructs; `errors_taxonomy_test.go` lists the 18 new codes.
- The SPEC wins over the brief and the older design note: ceremony field names are `CeremonyID` / `PublicKey` (not `ChallengeID` / `Options`), and the two ceremony routes have NO default path.

**Consequence.** `scripts/taxonomy-parity.py` fails until ts and java declare the same codes.

## 2026-12-01 — Self-tests scrub inherited GIT_DIR (hook leaked tags and config into the real repo)

**Symptom:** a `git push` from a worktree ran the pre-push hook (`make check`); `changelog-hygiene.sh --self-test` wrote into the REAL repo: core.bare=true, user.name/email=t, branch.<b>.merge, a tree-deleting commit `x` on the pushed branch, and local tags go/v0.1.0 and go/v0.2.0 (go tags are immutable on the module proxy; one `git push --tags` from catastrophe). Repaired by hand, nothing reached the remote.

**Root cause:** git exports GIT_DIR/GIT_INDEX_FILE/GIT_WORK_TREE to hooks. The self-test's `git init`/`config`/`commit`/`tag` in a temp dir inherited them, so every call acted on the hooked repo. `scripts/tag-hygiene.test.sh` had the same flaw (`git -C` does not override GIT_DIR); `release-check.test.sh` already scrubbed.

**Why it wasn't caught:** self-tests only ever ran from a clean shell and CI, where no GIT_* is set; nothing simulated the hook environment.

**Fix:** `unset $(git rev-parse --local-env-vars)` at the top of `changelog-hygiene.sh` self_test and of `tag-hygiene.test.sh`.

**Prevention:** `scripts/git-env-leak.test.sh` runs those self-tests with GIT_DIR/GIT_WORK_TREE/GIT_INDEX_FILE aimed at a sentinel repo and asserts its config, refs, tags, HEAD and files are unchanged; wired into `make self-test` and `make check` (preflight-check.sh). Any new script that runs git in a temp repo must scrub first and be added to that test.

## 2026-11-30 — `updateContact` returns `UpdateContactResult`, not `User` (ADR-126 OQ-i)

**What:** in go, ts, java and web-admin, `updateContact` returns a new `UpdateContactResult {user, passkeysRevoked, sessionsRevoked, disowned}` (SPEC §16.1). This is a breaking change for every caller.

**Why (owner ruling, 2026-11-30, chosen over "fields on `User`"):** the counts and the disowned list describe what the edit DID, not the user. On `User` they would read `0`/empty on every other call that returns a user. The break is accepted: it is listed under `### Breaking` in each SDK changelog and named in the ADR-126 partner notice.

**Author's choice, not ruled:** the Java input keeps `UpdateContactInput.of(email, phone)` and gains `reason` via `.withReason(...)`; `DisownedLogin` is reused from the delink result.

## 2026-11-28 — Passkeys spec ahead of code (ADR-126)

**What:** a passkey spec block written ahead of the code, checked against the issuer's ADR-126 and swagger 0.71.0 and reviewed against the source.

**Why:** the owner asked for passkeys as both sign-in and MFA, in the console and in partner apps through the SDK (root plan `plans/2026-11-28-passkeys.md`). The issuer's swagger is authoritative, and this block was checked against it. A passkey reaches only the rows that hold its seed tuple (ADR-126 D1.3). Where a domain-SSO org makes it second-factor-only, it answers `403 passkey_second_factor_only` (R7, provisional extensions O-5). Markers: [V] read in source, [W] checked against the wire, [P] issuer change ruled but pending, [B] a BFF route, [I] inferred.

**Provisional:** ADR-126 O-4 to O-8 and the console's §9 UX defaults are drafts taken while the owner is away. They gate the release.

## 2026-11-23 — Token exchange sends platform_id; masked ContactVerification fields; web 0.14.0 mfa.recover

The token exchange sends `platform_id` (go, ts, java; SPEC 4.0.1). The default is the handle's `RealmID`, so a caller configures nothing; a credential may name another platform (go `Credential.PlatformID`, ts `Credential.platformId`, java `Credential.ofWorkloadToken(subjectToken, platformId)`). Why: the issuer scopes a federated binding lookup to one platform, so the exchange has to say which one. SPEC 4.0.1 lists the `platform_id` errors by target.

`ContactVerification` carries the masked contact fields and `asserted_identity` (go, ts, java, web-admin; SPEC 6.9), so an approver can see who is asking without the raw address.

`@realm-id/web` 0.14.0 adds `realm.mfa.recover(code)` (SPEC 4.3b): a pending MFA challenge is completed with a single-use recovery code and the result carries `reenrollRequired`. With nothing pending it throws `RealmError("mfa_failed", "no challenge pending")`, as SPEC 4.3b states; the status that error carries (0, which the SPEC does not state) is the open point in TODO.md. The web-admin, web-react, web-firebase and web-google peer range now accepts web 0.14 (version bumps only).

## 2026-11-20 — Middlewares relay the issuer's Retry-After

The go, ts and java middlewares relay the issuer's `Retry-After` header to the browser on every response they answer from an issuer refusal that carries it (login, MFA, refresh including a shared stored outcome), with the status and code they relay, even when the status shown differs from the issuer's. The SDK's own JWKS key fetch is not relayed. A refusal with no `Retry-After` produces none.

## 2026-11-20 — Verifier: concurrent callers share one in-flight JWKS fetch

Callers of a verifier that need a JWKS fetch share one in-flight fetch and receive its outcome, success or failure. The fetch is bounded by the SDK's own HTTP timeout (go: the client's timeout, capped at 30 s; java: 5 s), never by one caller's deadline; each caller waits only until its own cancellation (go ctx, java interrupt), which returns to that caller alone and records nothing.

## 2026-11-20 — JWKS response shape: what is parsed, skipped and refused

JWKS response shape (go 0.79.0; next ts and java): any 2xx is parsed; a non-2xx or unparseable body is `jwks_fetch_failed`; a 2xx with absent or empty `keys` is `unknown_kid`; a key without a `kid` (or a non-RSA key) is skipped; a key with a `kid` but a missing, empty or undecodable RSA `n`/`e` fails the whole set as `jwks_fetch_failed`. ts validates `n`/`e` itself because WebCrypto imports empty members without error.

## 2026-11-20 — JWKS fetch or parse failure is `jwks_fetch_failed`

A failure to fetch or parse the JWKS (transport error, non-2xx, a body that is not JSON, an unusable key) is `jwks_fetch_failed` and a recorded attempt; one unusable key fails the whole key set; an empty `keys` array is `unknown_kid`.

## 2026-11-19 — JWKS refetch window gates only a missing kid in a fresh set

The unknown-kid JWKS refetch window (5 s per realm) gates only the refetch triggered by a kid missing from a still-fresh key set; a refetch because the set expired or was never fetched is never refused by it and stays single-flight. A fetch failure caused by the caller's own cancellation (go ctx canceled or past its deadline, java interrupted thread) is returned to that caller only and starts no window. A token header that is not a JSON object (null, array, scalar) is `malformed` with httpStatus 401.

## 2026-11-19 — Every `malformed` verifier error carries 401

Every `malformed` verifier error carries `httpStatus` 401 in go, ts and java, whatever the cause (SPEC §3.1). Each verifier builds malformed errors through one constructor.

## 2026-11-19 — `User` list items carry `kind` and `verified_email_state`

`User` list items carry `kind` (`human` | `service`) and `verified_email_state` (`verified` | `unverified` | `unverified_required`) in the go, ts and java SDKs; an absent field decodes to the zero value.

## 2026-11-19 — Role predicates take the permission string as given; web `completeSignIn` nonce check

Role predicates use a permission string exactly as given in every language (shared vector `ra15`). The web SDK's `completeSignIn` refuses an id_token whose `nonce` claim does not equal the one sent on the authorize request.

## 2026-11-19 — Verifier: at most one JWKS fetch attempt per realm per 5 seconds

The verifier makes at most one JWKS fetch attempt per realm per 5 seconds, a failed attempt counting like a successful one (inside the window the caller gets the last attempt's error, or `unknown_kid`, with no new request); concurrent callers share one fetch, and the 10-minute TTL still applies. A `malformed` error from the ts verifier carries `httpStatus` 401.

Superseded in part by the later 2026-11-19 entry "JWKS refetch window gates only a missing kid in a fresh set": the 5-second window applies only to a kid missing from a still-fresh key set, not to every attempt, so a failed fetch no longer blocks the next caller for 5 seconds.

## 2026-11-19 — Glob patterns: a leading `**/` keeps the segment boundary

A pattern starting with `**/` is read as `/**/`: it keeps the segment boundary, so `**/health` matches `/health` and `/api/health`, never `/api/nothealth`; validateScopePolicy reports a malformed `{...}` placeholder.

## 2026-11-19 — Realm discovery: failed results are not cached

Realm discovery: a successful result is cached for the life of the handle; a failed discovery (transport error, non-2xx, no realm row, or a realm row without a non-empty `audience`) is never cached and is retried at most once per 30 s, in go, ts and java. The audience is never derived from `domain`.

## 2026-11-17 — a failed realm discovery is not cached; auto origin enforcement retries (ts, go; RCA)

**Rule (SPEC §6.5).** A successful realm discovery is cached for the life of the handle. A FAILED discovery is never cached: the call that hit it gets the empty stub and fails open, and a later call retries, at most once per 30 s. "Failed" covers a transport error, a non-2xx, and a response that does not contain the configured realm.

- **Symptom:** with `originEnforcement: "auto"`, one issuer error on the first guarded request switched the Origin guard off for the rest of the process, even for a realm whose policy is `required`. Nothing logged that enforcement had been lost after that first warning.
- **Root cause:** the ts `fetchInfo` caught every error and returned a stub `{ id, audience: "" }` instead of throwing, so the `.catch` in `get()` that was written to "not poison the cache" never ran; the stub was cached as if it were a success. Go cached the stub for a response that did not contain the realm (transport errors were not cached, but were retried with no limit). Java's `RealmInfoClient.info()` caches its stub the same way.
- **Why it wasn't caught:** the existing "auto fails open on discovery error" test replaced `info()` with a function that throws, which the real client never does, and no test drove the real client through a failure followed by a success. The comments claimed "failures don't poison the cache", and were believed.
- **Fix:** ts `InfoClient` and go `infoClient` remember the failure time instead of caching the stub, serve the stub inside a 30 s window without a new attempt, and retry after it; a success is still cached. ts test: `ts/src/info.test.ts` (real client, a fetch that fails then succeeds, an injected clock). go test: `TestInfo_FailedDiscoveryIsNotCached_RetriesAfterWindow`. SPEC §6.5 states the rule.
- **Prevention:** a fail-open path is tested through the real client with a controlled clock, never by stubbing the call that is supposed to fail. A comment that states a caching guarantee has a test that exercises it.

## 2026-11-17 — sdk unit tier runs Go on the host (owner ruling Q2)

**Context.** `make check` runs `scripts/preflight-check.sh`, which runs `go vet` / `go test` for `go/` on the laptop. The workspace rule is "services run in Docker, never on the host". The issuer's unit tier already runs Go on the host; the sdk's did too, without a recorded ruling. Owner ruling, 2026-11-17.

**Decision.** The sdk unit tier (`make check`, the pre-push gate) may run the Go toolchain on the laptop, the same as the issuer's unit tier. It starts no service, binds no port and touches no datastore, so the no-host-runtime rule (which is about running services) does not reach it. Anything that runs a service or a datastore still runs in Docker.

**Rejected.** Moving the Go half of the gate into a container: slower pre-push for no isolation gain, and it would diverge from the issuer's gate.

## 2026-11-16 — Web SDK keeps a refresh token carried by any error reply; device poll RFC 8628 codes (rulings 37/43, 33)

**Context.** Owner rulings 2026-11-14 to 2026-11-16, and issuer ADR-122 (issuer `e67835a`).

**Decision.**
1. **SPEC §4.2 `SPEC4_2_carry_all` rule 4 (`SPEC4_2_carry_all_web`).** In body mode, `@realm-id/web`'s token manager holds ONE carried refresh token, replaced by EVERY `/token` error reply whose body carries a string `refresh_token` / `refreshToken`: a `503 retry: true`, a second `503`, and a `400`/`403`/`409` the middleware relays under rule 2. It is presented on every later `/token` request until a success, a sibling tab's adopted result, sign-out or a lost session clears it. Ruling 37 named the second `503`; ruling 43 extends it to every error reply carrying the rotated token, because rule 2 relays the issuer's own status with that token, and dropping it there has the same effect. Retry behaviour is unchanged: one retry, only after a `503 retry: true`.
2. **Scope and version (dispatcher decisions 2026-11-16, owner may overrule).** Ships as `@realm-id/web` `0.13.1`: no API change, so the five web packages' `^0.13.0` peer ranges stay valid. The carried token stays in the receiving tab's memory and is not posted on the multi-tab bus; a sibling tab that refreshes first presents the app's stored token.
3. **Device poll codes.** `docs/error-reference.md` and the SPEC code table state that the device-code poll answers `400 expired_token` when the approving session expired or no longer exists, and `400 access_denied` when it was revoked or the approval can no longer be honoured; every later poll repeats the same code. The claude-plugin copy is regenerated by `claude-plugin/scripts/sync-references.py`.

**Rejected.** Broadcasting the carried token to other tabs (puts a live refresh token on the bus, whose messages deliberately carry none); retrying after a relayed `400`/`403`/`409` (the refusal is the issuer's answer for this request, a retry would get the same).

## 2026-11-16 — Custom-claims rule stated without the history

**Decision.** The public SDK docs, SPEC, changelog and code comments state only the current custom-claims rule: custom claims are set by the partner's server code (the `customClaims` handler, or a direct server-side `token` call), and the middleware refuses them in request bodies (`400 custom_claims_not_accepted`).

**Why general.** Owner ruling 2026-11-15: this repo is public, so it does not explain how the earlier behaviour could be misused. The detailed history lives in the private issuer repo's DECISIONS. Normative SPEC rules (what the SDK MUST do) are unchanged; only narrative was removed. The earlier entries on this topic in this file keep their dates, with neutral Symptom/Root cause text.

## 2026-11-14 — MFA verify and recovery forward the end user's IP (partner-notice HIGH 1; RCA)

Finding: doc-review-partner-notice-3 HIGH 1. Go `MiddlewareOptions.ClientIP`, ts `clientIp`, java `clientIp(...)`; red tests `middleware_mfa_clientip_test.go`, `middleware-mfa-clientip.test.ts`, `MfaClientIpTest.java`.

- **Symptom:** the middleware's MFA verify and recovery calls did not yet forward the end user's IP. The issuer's per-IP public-auth limit on `POST /auth/mfa/verify` and `/auth/mfa/recovery` keys on `X-On-Behalf-Of-IP` when a platform-bearer caller sends it, so each end user must be sent as their own address. The earlier history is in the private issuer repo's DECISIONS (ruling 42).
- **Root cause:** the middleware's verify and recovery handlers called the issuer with only the challenge token and code. Go's `MFAVerifyRequest` / `RedeemRecoveryCodeRequest` already had `OnBehalfOfIP` but the middleware never set it; ts `mfaVerify` / `redeemRecoveryCode` and java `MFAVerifyRequest` / `RedeemRecoveryCodeRequest` had no IP field at all. SPEC named `onBehalfOfIp` only for sendLoginCode and the device routes (`DeviceIP`), so the rule did not reach these two routes.
- **Why it wasn't caught:** this release's Wave 1 issuer change made the routes rate-limited, and nothing in the SDK suites asserts a header on those issuer calls; the SPEC was silent, so no spec line failed. Found by the partner-notice doc review, not a test.
- **Fix:** SPEC §10.1 step 5 now states the rule for both routes. Middleware option (go `ClientIP`, ts `clientIp`, java `clientIp`), default the connection's remote address (never `X-Forwarded-For`, the `DeviceIP` rule), forwarded as `X-On-Behalf-Of-IP`; ts and java direct requests gained `onBehalfOfIp` (java via `withOnBehalfOfIp`, old constructors kept).
- **Prevention:** a per-language test asserts the header on both issuer calls (default and hook). Still open: `mfaVerifyOtp` in ts/java has no IP field (Go's `MFAVerifyOTPRequest` does).

## 2026-11-14 — S13: SDK carry parity (go 401 carried, retry:true, ts code, java escort and changelog)

Final parity review of S10/S11/S12 (findings 1-6 + INFO). Symptom: go answered a carried second-mint 401 as 401 refresh_invalid with no R1 (browser signs out, next refresh reads as reuse); ts kept code refresh_invalid on the carried 503; all three omitted `retry: true` from the carried 503 body (web adopts a body token only on retry === true); java answered a carried escort_suspended as 403; java changelog/SPEC/javadoc put the ingress and carry-all changes under released 0.61.0. Root cause: S10's asRealmError unwrap made the stored status 401, so go's tokenLevelErr guard (meant for a dead held token) fired on a carrier; spec example and retry flag were not asserted in any language. Why it wasn't caught: no go 401 case in s10_carry_status_test.go, ts test asserted status only (and `|| true`), nothing asserted the body retry flag. Fix: go drops tokenLevelErr where Mint is set (a carrier only), maps 401 to 503 server_error; retry:true on the carried 503 in all three; ts code server_error on carried 401; java carriedStatus escort first; changelog Unreleased section, ingress relabelled Deprecated, 0.61.0 -> 0.62.0 in SPEC and javadoc. Prevention: tests per language assert status, code, retry and cookie/body token on the 401 row.

## 2026-11-14 — java carry-all, refresh status 503, ingress full-URI compat (S12)

Java carry-all (SPEC4_2_carry_all, critic rows 1, 2, 9) and ingress paths (SPEC11_4_1_ingress, critic row 4). No version bump.

- Symptom: on the java refresh route a hook refusal, a `productRoles` or `scopes` failure, or an unreadable `sub` after the first mint threw a bare error: the rotated refresh token was dropped, the browser's next refresh presented the spent token, the issuer saw reuse and revoked the whole session. A second mint refused with 401 was excluded from carrying (`carriesSession` skipped 401 and `refresh_invalid`) and answered 401, which the browser SDK reads as sign-out. A partner under context path `/app` with `loginPath="/app/auth/login"` fell through to the bearer check (401 on login, refresh, logout) after the 0.61.0 servlet-path change.
- Root cause: the carry set was a hand-picked list (customClaims + second mint) written to the narrow wording of rules 1 and 5; the status of a carried failure was never pinned (relayStatus mapped status 0 to 500 and passed 401 through); the ingress compare moved to the servlet path without a transition for the old full-URI form.
- Why it wasn't caught: every test faked a server whose failure was the case the list already named; `FakeReq.getContextPath()` was always "" and no test used a context path.
- Fix: `AuthClient.enrichRefreshMint` wraps everything after the first mint in one try and rethrows via `carrySession` (closed under "any"); `RefreshOutcome.carriesSession` drops the 401 / refresh_invalid exclusion; `RealmFilter` answers a carried failure `503 server_error` when the cause has no status or 401, else relays the issuer's status and code, with the rotated cookie set. `RealmFilter.ingressMatch` keeps the servlet-path compare and also accepts the old `getRequestURI()` equality for this release, warning once per route. Old tests that asserted 500 for these failures now assert 503.
- Prevention: `CarryAllRefreshTest` (hook, productRoles, scopes, second-mint 401, second-mint 403 relay) and `IngressContextPathTest` (context path `/app`, both forms of all five routes). The one-release full-URI form is removed in the next minor.
- Not changed: `AuthClient.carryAfterHandOver` (the direct `token()` hand-over hop path) still leaves a 401 / refresh_invalid uncarried; SPEC rule 1 names SDK-run mints and this is a different path, left for the owner.

## 2026-11-14 — go (S10): hook refusal carried, carried refresh failure answers 503 or the issuer's status, asRealmError unwraps the hand-over (SPEC4_2_carry_all; RCA)

Unit S10 (go), audit rows 1, 2, 3, 9 (SPEC4_2_carry_all rules 1-3).

- **Symptom:** a refresh-route failure after the first mint rotated the token answered 401 (a SPA treats that as sign-out and drops the carried token, so the next refresh is reuse and revokes the session); an OnIdentityResolved refusal was not carried at all; a refused second mint (400 reserved_claim_key, 403 user_suspended) was flattened to 401 server_error.
- **Root cause:** `respondAuthFail` maps status 0 to 401; `enrichRefreshMintInner` returned the hook error bare; `asRealmError` was a one-level type check that never looked inside `*RefreshHandedOverError`.
- **Why it wasn't caught:** the old rule 5 pinned token delivery, not status (spec gap); a TEST comment alone held the "/token writes no cookie for a hook refusal" clause; no test drove a refused second mint through the middleware.
- **Fix:** the hook refusal is carried (`carrySession`); a carried failure on the refresh route answers the issuer's own status/code when the cause is a `*RealmError`, else 503; `asRealmError` unwraps `*RefreshHandedOverError` one level. `TestSuspendedCodes_PartnerHookRefusal...` /token branch now asserts 503 + rotated cookie (cites SPEC4_2_carry_all rule 1).
- **Prevention:** `s10_carry_status_test.go` (relay 400/403 with hand-over, 503 in cookie and body mode, one-level unwrap). Row 9 (2nd mint 401) unchanged: a token-level error is never handed over on the route (`tokenLevelErr`), which already matches "never 401 while carried".

## 2026-11-14 — S11 (ts): carried refresh failure answers 503, mismatched waiter gets the retry hand-over, canonicalMatch exported (SPEC4_2_carry_all; critic rows 2, 5, 7)

- **Symptom.** (critic rows 2, 5, 7) A failure after the first rotating mint on the ts middleware refresh route answered a bare 500 (a partner handler or hook error) or the second mint's 401, instead of the 503 `SPEC4_2_carry_all` rule 2 pins; a 401 reads as sign-out to the SPA, which then discards the carried R1. A request for a different tenant that waited on a failing winner received the winner's handler error, naming the other tenant. `globMatch` stayed the only matcher on the root entry, with `canonicalMatch` unexported.
- **Root cause.** `errorOutcome` stored `httpStatus ?? 500` for a carried failure; `respondOutcome` relayed every `!ok` outcome to every waiter regardless of fingerprint. The ts carrier set (rule 1) was already complete.
- **Why it wasn't caught.** The existing test asserted `status >= 500`, which a 500 or 503 both satisfy, and no test ran a waiter for a second tenant or a hook / productRoles / scopes / 401-second-mint failure through the middleware.
- **Fix.** `errorOutcome` stores 503 for a carried failure with no issuer status or a 401 (any other issuer status and code stands, e.g. 400 `reserved_claim_key`). `respondOutcome` sends a different-fingerprint waiter of a carried failure to the `503 refresh superseded, retry` hand-over. `canonicalMatch` is exported from the root entry; `globMatch` is `@deprecated` and still exported. New `src/rotate-carry-all.test.ts` (9 failure kinds plus the mismatched waiter).
- **Prevention.** One test per failure kind through the middleware asserting the exact status and the carried token; the waiter test pins the hand-over body.

## 2026-11-14 — Carry every post-rotation failure, 503 not 401, java ingress context-path compat (dispatcher decisions)

**Problem.** Wave 2 critic (audit-fixes, `.scratch/af-w2/critic-sdk/REVIEW.md` rows 1-5, 7) found the three SDKs carry the rotated refresh token for different sets of post-rotation failures, answer a carried failure with different statuses (go 401, ts/java 500), flatten a refused second mint in go, relay a failed outcome to a waiter for another tenant in ts, and (java) silently changed how the ingress paths are compared. Any dropped rotated token makes the next refresh present the spent one, which is reuse and revokes the whole session (ADR-031 / ADR-109 D6).

**Decisions (dispatcher decision 2026-11-14, owner away, owner may overrule).** Written into SPEC.md as MUST rules.
1. `SPEC4_2_carry_all` rule 1: after the first mint rotated, EVERY later failure in the SDK-run mint (hook refusal, productRoles, scopes, customClaims or key check, unreadable `sub`, second mint refused or failed with any status, 401 included) is a `RefreshHandedOverError` carrying the rotated session. Consistent with the 2026-10-12 ruling (go v0.66.0 Amendment item 3: what the SPA is TOLD is separate from what the browser KEEPS; the session survives and only that org is refused). The go test assertion "`/token` writes no cookie for a hook refusal" (`go/suspended_codes_test.go:322-344`) was never in the ruling text and is superseded.
2. Rule 2: a carried failure on the refresh route answers 503 (retryable, token delivered per rule 5), never 401, because the browser SDK treats any 401 as sign-out and discards storage. An inner issuer refusal with its own non-401 status and code is relayed as is (token still delivered). Go's `asRealmError` unwraps `*RefreshHandedOverError` one level, a type check like `*LoginMintError`.
3. Rule 3: a waiter whose fingerprint differs from a failed, carrying outcome gets the 503 retry hand-over, never the other tenant's error.
4. `SPEC11_4_1_ingress`: java compares login/logout/refresh/mfaVerify/recovery on the servlet path; for ONE release (0.61.0) the old full-request-URI form still matches with a once-only deprecation warning, removed next minor, so no 0.61.0 partner under a context path breaks.
5. `SPEC11_4_1_ts_exports`: ts exports `canonicalMatch`; `globMatch` is `@deprecated` and stays exported this release.

**Not decided.** Critic row 6 (partner error text in the SPA body): filed in `OPEN-QUESTIONS.md`.

**Tradeoffs.** 503 instead of the cause's own status for a refused second mint's 401 hides that the issuer said 401, but the 401 was about a token we already replaced. Carry-all makes the browser hold a session whose org is refused, which the 2026-10-12 ruling already accepted. The Java compat match is deliberate technical debt with a stated expiry.

**Follow-up (builders).** go: carry the hook refusal, answer 503, unwrap in `asRealmError`, flip the `/token` test. ts: waiter fingerprint check, 401 to 503, export `canonicalMatch`, deprecate `globMatch`. java: carry hook/productRoles/scopes and 401, 503, compat match + deprecation log, context-path test, Breaking CHANGELOG line.

## 2026-11-14 — ts: the custom-claims fill carries the rotated session on failure (SPEC4_2_rotate_handover, S6)

- **Symptom:** with a `customClaims` handler configured, a handler outage (or a refused second mint, or an unreadable `sub`) during the SDK's two-mint fill threw an error that dropped the rotated refresh token; the caller then re-presented the spent one, the issuer saw reuse and revoked the whole session (a handler outage became a logout). An unreadable `sub` silently returned a token lacking the partner's claims.
- **Root cause:** `mintFillingCustomClaims` and `enrichRefreshMint` ran the second mint after the first had already rotated the token, and let any failure propagate bare; the stored middleware outcome carried no token for an error.
- **Why it wasn't caught:** tests covered the handler failing, never what the caller holds afterwards; the vector in SPEC4_2_rotate_handover did not exist until the Wave 1 review.
- **Fix:** every post-rotation failure is wrapped in `RefreshHandedOverError(original, rotated, firstAccessToken)` (new `accessToken()` accessor, redacted like the refresh token). `tokenUnderLock` rethrows it unwrapped; error outcomes store the rotated token so losers and a retry adopt it and `respondOutcome` hands it to the browser in cookie or body mode (rule 5); `TokenManager` already adopts a carried token. Decision (c): an unreadable `sub` with a handler configured throws `CustomClaimsError` inside the carrier. Three older tests that asserted the bare error type now assert `cause`.
- **Prevention:** `src/rotate-handover.test.ts` (direct, refused second mint, unreadable sub, manager and sink, middleware retry in both delivery modes).

## 2026-11-14 — e-01 (ts) leftovers: login, MFA verify and recovery refuse browser custom_claims; handler types exported (S6)

- **Symptom:** the ts middleware's login, MFA verify and recovery routes did not yet answer 400 to a body carrying `custom_claims`, as refresh did (SPEC §10.1 steps 2, 5, 5a); `index.ts` did not export the handler types; two doc/comment lines still told partners to pass claims on `auth.token`.
- **Root cause:** S4 added the refusal to the refresh route only and left the other minting routes to this unit.
- **Why it wasn't caught:** the e-01 tests exercised the refresh route; no test iterated the minting routes.
- **Fix:** one `refuseClientClaims` helper called by `handleLogin`, `handleRefresh` and `handleMfaLike` before any issuer call; `CustomClaimsError`, `CustomClaimKeyError`, `CustomClaimsHandler` exported; `docs/middleware.md` and the `auth.ts` NOTE corrected.
- **Prevention:** `src/middleware-claims-refusal.test.ts` is route x carrier-shape and asserts zero issuer calls.

## 2026-11-14 — e-04 (ts): one canonical path matcher for exemptPaths, mfaProtectedPaths and ScopeRule (S6)

- **Rule:** a gate must decide the path the router routes. Express folds ASCII case and one trailing slash, so `exemptPaths`, `mfaProtectedPaths` and `ScopeRule` paths match the same way (SPEC §11.4.1). The earlier history is in the private issuer repo's DECISIONS (ruling 42).
- **Why it wasn't caught:** the v0.63 matcher tests pinned "no normalisation" as the rule and only ever fed canonical lower-case paths.
- **Fix:** `canonicalPath` / `canonicalMatch(pattern, kind, path)` in `middleware.ts` (SPEC11_4_1_canon: one trailing slash removed on both sides, ASCII-only lowercase, no regex `i` flag, nothing else normalised) used by `exemptPaths`, `mfaProtectedPaths` and `scope.ts`. The raw path stays the source (owner ruling 9). One v0.63 test row (`/o/42/` against `{id}`, vector m14) changed to the new spec. The vector runner prints 42 matcher + 25 request cases.
- **Prevention:** `src/path-match-vectors.test.ts` runs the shared vectors and fails on a count mismatch or a skipped case.

## 2026-11-14 — e-01 (java) leftovers: ingress routes refuse custom_claims, SPEC4_2_fill, SPEC4_2_rotate_handover

Java unit S7 (owner ruling 3 and the Wave 1 SDK review decisions; sdk/SPEC.md SPEC10_1_4_no_client_claims, SPEC4_2_fill, SPEC4_2_rotate_handover, SPEC4_2_claim_fold rule 2).

**Symptom.** (1) The Java login, MFA verify and recovery routes did not yet refuse a `custom_claims` body key; only refresh did. (2) A direct `auth.token(req)` that omitted custom claims minted a token with none even with a handler configured, silently under-granting. (3) When the handler failed, or the second mint was refused, AFTER the first mint rotated the refresh token, the error dropped the rotated token: the caller's next call presented the spent one, which the issuer treats as reuse and revokes the whole session (a handler outage became a logout).

**Root cause.** The refusal was written inline in `handleRefresh` only. `AuthClient.token` called `tokenUnlocked` with no fill step, and `enrichRefreshMint` threw the bare handler exception after the rotation, with no carrier and no stored outcome that holds the rotated session.

**Why it wasn't caught.** S5 tested refresh in isolation and the other three mint routes had no adversarial-body test; no test ever made the handler or the second mint fail after a successful first mint.

**Fix.** `RealmFilter.refuseClientClaims` runs on login, refresh, MFA verify and recovery before the issuer call and before the lock. `AuthClient.mintAndFill` (inside the per-session lock, so concurrent adopters share one result and never spend the rotated token twice) mints, reads `sub`, runs the handler and re-mints on the rotated token; the same carrier wraps a handler failure, a key-check failure, a refused or failed second mint, and decision (c) (an unreadable `sub` with a handler configured refuses with `CustomClaimsException` carrying the session). `RefreshHandedOverException` gains `accessToken()`. `RefreshOutcome.errorCarrying` stores the error together with the rotated session, so a waiter or retry presents the live token, and the middleware refresh route answers the error AND sets the rotated cookie (or `refresh_token` in the body). `TokenManager` already adopted a carried token; a test pins it. Only the custom-claims handler and the second mint were given carriers: productRoles / scopes handler failures keep their types (not in this unit's spec text).

**Claim-fold in `JwtPeek` was NOT added (ruling by SPEC4_2_claim_fold rule 2).** `JwtPeek.userFields` reads exact keys with Jackson from a token the issuer just minted, which the spec exempts; the Go reader that binds by Unicode fold is the one that needs it.

**Prevention.** `CustomClaimsIngressRoutesTest` (30 body shapes across three routes, zero issuer calls), `CustomClaimsFillTest` (fill, explicit-as-given, handler failure, key failure, refused second mint, unreadable sub, middleware cookie and body hand-over, TokenManager adoption).

## 2026-11-14 — go: customClaims fill on Token/TokenManager, rotated session carried on failure, peek readers fold-checked (S9, audit rows 1-3; RCA)

**Symptom.** (Row 1) Go `AuthClient.Token` and `TokenManager` minted with no custom claims even when `Config.CustomClaims` was set: a partner with a handler got tokens lacking its claims from the manager (silent under-grant, downstream 403s). (Row 3) `peekJWTUserFields` and `peekJWTIssuer` now apply the claim-fold check (SPEC4_2_claim_fold); the earlier history is in the private issuer repo's DECISIONS (ruling 42). (Handover) On the refresh lane any resolver or re-mint failure after the first mint dropped the rotated refresh token, and the spent one is a reuse that revokes the session.

**Root cause.** The fill (SPEC4_2_fill) existed only in ts; Go's `Token` went straight to the issuer. `enrichRefreshMint` returned the bare handler/mint error.

**Why it wasn't caught.** The e-01 work tested the middleware route only, not the direct call or manager; the peek readers were not in the e-02 site list. No test failed a handler after a rotation.

**Fix.** `Realm.fillCustomClaims` (mint, read sub, handler, re-mint on the rotated token) runs in `Token` under the per-session lock, so a loser adopts the filled mint; empty non-nil map is "none". Failures after the first rotation come back as `*RefreshHandedOverError` (now with `AccessToken()`), wrapping the handler error or the second mint's error; an unreadable or fold-refused sub refuses with `*CustomClaimsError` (decision c). The stored outcome carries the rotated token so a loser hands it over, and the middleware refresh route answers the error and sets the cookie or `refresh_token` body field (rule 5). The existing `TokenManager` carried-token adoption now fires. Both peek readers run `checkClaimFold` first. Scope note: an `OnIdentityResolved` refusal is NOT carried, because owner ruling 2026-10-12 (pinned by `TestSuspendedCodes_PartnerHookRefusal...`) says `/token` writes no cookie for a hook refusal; rule 5 names handler and second-mint failures.

**Prevention.** `token_fill_test.go` (SPEC4_2_fill, SPEC4_2_rotate_handover, SPEC4_2_claim_fold names) covers direct Token, TokenManager, both peek readers, and the middleware hand-over in both delivery modes.

## 2026-11-14 — e-03/e-04 (java): one canonical path matcher on the servlet path, 400 invalid_path

**Rule (e-03/e-04, Java side).** `RealmFilter` and `ScopeFilter` match rules against the path the container and Spring MVC route on (`getServletPath() + getPathInfo()`), through one canonical matcher (SPEC §11.4.1). The earlier history is in the private issuer repo's DECISIONS (ruling 42).

**Why it wasn't caught.** Tests spelled each request exactly as its rule was, through a FakeReq whose servlet path was its raw URI, so the two could never disagree.

**Fix.** `GlobMatcher.canonicalMatch` (SPEC11_4_1_canon: one trailing slash folded on both sides, ASCII-only lowercasing by hand) now backs `match` / `matchPlaceholders`. `GlobMatcher.requestPath` (SPEC11_4_1_source) returns `getServletPath() + getPathInfo()`, or null when the raw URI holds `%2F`, `%5C`, `%25`, `%2E` or a dot segment (judged after `;params`); both filters then answer `400 invalid_path` before any exemption or rule. Two old V063 assertions that encoded the previous trailing-slash rule were rewritten to vectors m14 and m18. `FakeReq` now carries a servlet path and path info.

**Prevention.** `PathMatchVectorsTest` runs the shared `testdata/path-match-vectors` file (42 matcher + 25 request cases) and fails on a partial count; it also drives both filters through the 400.

## 2026-11-14 — Custom-claims fill: a handler outage never loses the rotated refresh token (SPEC4_2_rotate_handover)

A handler outage must never revoke a session. When an SDK-run mint fills custom claims it is two mints: the first rotates the refresh token, and only then can the handler run. If the handler (or the second mint) then fails, the old behaviour dropped the rotated token, so the caller kept the spent one and its next use was refresh-token reuse, which revokes the session (ADR-031). Decision (dispatcher, audit-fixes Wave 1 critic row 2): the failure surfaces as the handler error type, wrapped in the existing RefreshHandedOverError, carrying the rotated refresh token plus the first mint's access token; TokenManager adopts the carried session before failing the acquisition. Applies to go, ts and java; also the middleware refresh route. SPEC.md SPEC4_2_rotate_handover. Rejected: swallowing the handler error and returning the claim-less token (silent under-grant, forbidden by SPEC10_2_custom_claims rule 3), and failing without carrying the token (the bug). Same pass: SPEC4_2_fill makes the Go direct Token/TokenManager fill explicit; peekJWTUserFields (Go, fold-binding) must run checkClaimFold while exact-key ts/java readers are exempt; /orders/* no longer matches /orders/.

## 2026-11-14 — e-01/e-02 (java): custom claims only from a server handler, claim-key fold in verify

Java unit S5 (owner rulings 3 and 8, spec SPEC10_1_4_no_client_claims, SPEC10_2_custom_claims, SPEC4_2_claim_fold).

- Rule: custom claims come only from the server; `Verifier` reads top-level keys from the raw payload and refuses a duplicate or fold-colliding key (SPEC4_2_claim_fold). The earlier history is in the private issuer repo's DECISIONS (ruling 42).
- Why it wasn't caught: no test asserted who may supply custom claims. No shared vectors existed for key folding and duplicates.
- Fix: refresh route refuses custom_claims/customClaims with 400 custom_claims_not_accepted before the lock and issuer call; new Realm.Builder.customClaims(CustomClaimsHandler) is the only source, run on the refresh re-mint and the login mint with the 3-attempt policy; handler keys are checked by ClaimFold (CustomClaimKeyException names the key); the single-flight fingerprint is the tenant alone; Verifier.verify refuses non-ASCII, duplicate and fold-colliding top-level payload keys as malformed 401 using a streaming parser; acr is reserved.
- Prevention: ClaimFoldVectorsTest runs every shared vector (counts and reserved-set drift asserted) and drives refusals through a signed token; CustomClaimsRefreshTest pins the 400, the handler arguments and the key check.

## 2026-11-14 — e-03/e-04 (go): one canonical path matcher, 400 invalid_path on non-canonical paths

**Rule (e-03/e-04, Go side).** One canonical matcher serves the middleware and `ScopePolicy` (SPEC §11.4.1), and a path whose encodings or dot segments two components could read differently is refused (`400 invalid_path`). The earlier history is in the private issuer repo's DECISIONS (ruling 42).

**Why it wasn't caught.** The tests asserted each glob against paths spelled exactly as the rule was. No test spelled the request differently from the rule, and nothing compared the SDK's matched path with a router's.

**Fix.** One canonical matcher (`canonicalMatch`, SPEC11_4_1_canon) for exempt, mfa and scope rules: one trailing slash ignored on both sides, ASCII-only case folding done by hand (never `(?i)`, which folds U+017F and U+212A). A request is answered `400 invalid_path` before any exemption, ingress route or rule when the wire path (`r.RequestURI`, or both `RawPath` and `EscapedPath()` for an in-process request) holds `%2F`, `%5C`, `%25` or a literal `\`, or when `r.URL.Path` has a `.` or `..` segment (owner rulings 9 and 16). The existing `TestSPEC11_4_1_PlaceholderTable` rows for `/orders/{id}` vs `/orders/42/` and `/orders/*` vs `/orders/` changed with the spec (vectors m14, m18).

**Prevention.** `path_match_vectors_test.go` runs the shared `testdata/path-match-vectors` file (42 matcher + 25 request cases, each request twice) and fails on a partial count. The same file is the parity contract for ts and java.

## 2026-11-14 — e-01 (go): browser custom_claims refused, server-side customClaims handler

**Symptom.** The Go middleware routes did not yet enforce that custom claims are set by the partner's server code only.

**Rule.** `handleRefresh` (`go/refresh_flight.go`) takes the claims from the server handler alone; the refresh fingerprint is the tenant alone.

**Why it wasn't caught.** No test asked who may supply custom claims.

**Fix.** Owner ruling 3: a body with either key (any value) is refused `400 custom_claims_not_accepted` before the lock and the issuer. New `Config.CustomClaims` handler (`custom_claims_handler.go`, SPEC10_2): 3 attempts then refuse with `*CustomClaimsError`, key check (printable ASCII, ASCII-fold vs reserved names), no request data, runs on the refresh lane (`derived_claims_refresh.go`) and the login lanes (`mintProductRoles`). Refresh fingerprint is now the tenant alone (SPEC10_1_4a_fingerprint).

**Prevention.** `custom_claims_handler_test.go` pins the refusal for every spelling/value, that the issuer is never called, that the token is not consumed, and the handler contract. Follow-up (S8): `handleLogin`, `handleMFAVerify` and `handleMFARecovery` call `refuseClientCustomClaims` right after `readJSON`, so the same 400 answers before any issuer call (`custom_claims_routes_test.go`, 18 route x body cases; red run showed 501, i.e. the issuer was reached). The same pass collapsed duplicate helpers: `asciiFold`/`canonLower`/`foldClaimName` are the one `asciiLower`, and the handler's own reserved-name set is the one `checkCustomClaimKey` (no behaviour change; the two reserved sets were equal).

## 2026-11-14 — e-02: go SDK claim-fold refusal in verify() and ParseClaimsUnverified

- **Rule:** a token carrying `Sub`, `ACR`, `ſub` (U+017F), `toKen_class` (U+212A) or a duplicate key is `malformed` (SPEC4_2_claim_fold). The earlier history is in the private issuer repo's DECISIONS (ruling 42).
- **Why it wasn't caught:** no test fed a fold-variant or duplicate key; the only key tests used exact reserved spellings.
- **Fix:** `checkClaimFold` (claims.go) walks top-level keys with `json.Decoder.Token` and refuses a non-printable-ASCII key, a fold pair or exact duplicate, and a non-byte-equal fold of the 18-name reserved set (`acr` included); wired into `Verify()` before any decode and into `ParseClaimsUnverified` as `malformed`. Fold is ASCII-only per SPEC4_2_claim_fold rule 3 (the charset rule runs first), not Unicode as the unit brief worded it.
- **Follow-up (S8):** `peekSession` (`session_peek.go`, the §6.7 session checks) applies the same key check as `Verify`: it calls `checkClaimFold` after the base64 decode and answers a fold-colliding or non-ASCII-key payload as malformed (`custom_claims_peek_test.go`, 7 bad payloads + a clean control).
- **Prevention:** `TestClaimFoldVectors` runs the shared vectors, asserts the reserved-set drift and the case counts (27 key + 22 payload), and `TestVerify_RefusesFoldCollisionsEndToEnd` drives signed tokens.

## 2026-11-14 — Audit fixes e-01..e-04: server-only custom claims, ASCII claim fold, one canonical path matcher (SPEC first)

**Context.** A review on 2026-11-13 confirmed that (custom claims must be set by the partner's server code only, go/ts/java), (reserved claim names are compared by ASCII fold; `Sub`, `ſub`, `toKen_class` are refused), (java filters match the servlet path) and (ts matchers fold ASCII case and one trailing slash like Express). Per-finding history: private issuer DECISIONS (ruling 42). Owner rulings and adopted designer recommendations: owner rulings, 2026-11-14. SPEC text written first (Wave 0, unit D-sdk); code follows in go `0.78.0` · ts `0.65.0` · java `0.62.0`.

**Decision.**
1. **e-01 (SPEC §4.2, §10.1 step 4 `SPEC10_1_4_no_client_claims`, §10.2 `SPEC10_2_custom_claims`).** Custom claims on an SDK-run mint come only from a new server-side `customClaims(tenantId, userId)` handler, wired like `productRoles` (§4.1.2) and with its retry/refuse rules. The refresh route answers `400 custom_claims_not_accepted` to a body carrying the key; it never forwards client claims. A direct `auth.token` call from partner server code keeps its `customClaims` field. The step 4a fingerprint drops `custom_claims`.
2. **e-02 (SPEC §4.2 `SPEC4_2_claim_fold`, `testdata/claim-fold-vectors/`).** The fold is **ASCII-only**, made sufficient by a printable-ASCII (`%x20-7E`) key rule applied FIRST, at allowlist write, at mint, on the handler's output and on every verified or unverified token read. Chosen over Unicode simple fold because Go folds with `unicode.SimpleFold` (verified `encoding/json/fold.go`, go 1.27.2) while Java and JS have no identical primitive (U+0130 splits `toLowerCase` from `SimpleFold`), so a Unicode rule would mean three hand-rolled tables that drift. Once non-ASCII keys are refused, the two folds agree on every surviving key, so the readings do not differ in what they let through. Only cost: a token carrying a non-ASCII top-level key is refused; no issuer from `v0.151.0` mints one.
3. **e-03/e-04 (SPEC §11.4.1 `SPEC11_4_1_canon` / `SPEC11_4_1_source`, §10.4 `SPEC10_4_match`, `testdata/path-match-vectors/`).** One canonical matcher, no options: ASCII case-insensitive literals, one trailing slash ignored, nothing else normalised, implemented by ASCII-lowercasing (never a regex case flag). Java matches `getServletPath()+getPathInfo()` and answers `400 invalid_path` to a raw `%2F %5C %25 %2E` or dot segment; `;` is allowed. Go and ts keep their path sources.

**Supersedes.** SPEC §11.4.1 "Path normalisation — there is none, in any language" (v0.63.0, 2026-10-01): its rationale (the gate must see the path the router routes on) is kept and now argues for the change. SPEC §10.1 step 4's "`custom_claims` is the documented place for partner-supplied access-token claims".

**Consequences.** BREAKING for a SPA that sent claims through the refresh route, for a token with a fold-colliding key, and in java for a context-path-prefixed rule. More requests are step-up gated. Two v0.63 table rows change (m14, m18). Partner notice: root `PARTNER-NOTICE-SECURITY-2026-11.md` (Wave 5, R1).

**Owner rulings 8-9 (2026-11-14, same day, after this entry was drafted; root).**
- **8: `acr` is reserved from issuer `v0.151.0`.** The SDKs read `amr`/`acr` as an MFA marker, so `acr` is reserved. Added to the SPEC §4.2 set, the claim-fold vectors (`k25`, `k26`, `p21`) and the docs' reserved lists. The issuer's drift test against the vectors stays red until I4 adds it.
- **9: Go answers `400 invalid_path` when the raw path holds `%2F`, `%5C` or `%25`; ts keeps raw-path matching.** `r.URL.Path` decodes `%2F` into `/`, so the check cannot rest on it. The Go check reads the wire text, `r.RequestURI` (query and any absolute-form scheme/authority removed); only when that is empty does it scan BOTH `RawPath` and `EscapedPath()`, because `net/url` leaves `RawPath` empty whenever the raw text equals its default escaping and `EscapedPath()` re-escapes the decoded path when `RawPath` holds a character that fails `validEncoded`. A literal `\` is refused explicitly so the two branches agree (vectors r23-r25). Request vectors r07-r10, r22-r25 are `400` in Go. The reasoning history is in the private issuer repo's DECISIONS (ruling 42).
- **Owner ruling 16: Go also refuses a `.`/`..` segment** (after `;params` are removed, as in Java). The test runs on the decoded `r.URL.Path`, so `%2e%2e` counts too. This is my reading of "in the raw request path": it refuses everything a raw-text test would, plus the encoded form, which Java already refuses as `%2E`. Go vectors r11-r14 are now `400`. Reason: a router that cleans the path must not see a different path from the gate, so a dot segment is never matched.
- **Doc-review row 1: `custom_claims_not_accepted` is the SDK middleware's alone** (issuer ADR-097 AF-097.1); the issuer does not repeat the refusal, and SPEC §4.2 and the partner guide now say so. The refusal now covers every route that mints (§10.1 steps 2, 4, 5, 5a), not logout.

## 2026-11-14 — e-01 (ts): browser custom_claims refused, server-side customClaims handler

- **Symptom:** the ts middleware's refresh route did not yet enforce that custom claims are set by the partner's server code only.
- **Rule:** `handleRefresh` takes the claims from the server handler alone, and the fingerprint is the tenant alone.
- **Why it wasn't caught:** no test asked who may supply claims.
- **Fix:** `RealmConfig.customClaims` (`custom-claims.ts`, SPEC §10.2: 3 attempts, key check, refuses the mint on failure) is the only source on login lanes, the refresh enrichment re-mint and a direct `token()` that omits claims; the refresh route answers `400 custom_claims_not_accepted` before the lock; the fingerprint is the tenant alone.
- **Prevention:** `custom-claims.test.ts` (body refusal for five value shapes with zero mints, handler args, retry, login lane, direct token()).

## 2026-11-14 — e-02 (ts): claim-fold refusal in verify() and the unverified reader

- **Rule:** a token with `Sub`, `ſub` or a duplicate key is `malformed`, so every language reads the same principal (SPEC4_2_claim_fold). The earlier history is in the private issuer repo's DECISIONS (ruling 42).
- **Why it wasn't caught:** no shared vectors existed for key fold and duplicates.
- **Fix:** `checkPayloadKeys` (duplicate-preserving tokenizer over the raw payload) runs in `parseToken` (`malformed`) and in the refresh lane's unverified subject reader; `checkClaimKey` guards handler output; `RESERVED_CLAIMS` includes `acr` (ruling 8). The vector runner asserts the reserved set, both case counts and prints the SPEC line.
- **Prevention:** `claim-fold-vectors ts: ran 27 key + 22 payload cases, 0 failed`, plus signed-token end-to-end refusals per reason.

## 2026-11-13 — go 0.77.0 / ts 0.64.0 / java 0.61.0: public accessor for the 412 challenge token (supersedes the 0.76.1 note)

**Decision.** Release go 0.77.0 / ts 0.64.0 / java 0.61.0 together, superseding the entry above ("go 0.76.1, ts/java unreleased"): go `0.76.1` was never tagged, so the relay fix ships inside 0.77.0. The release adds a public accessor for the 412's challenge on each error type: go `(*RealmError).MFAChallenge() (string, []string)`, ts `RealmError.mfaChallenge()`, java `RealmException.getMfaChallenge()` (an `AuthClient.MfaChallengeMint`). The three middlewares now read through it (SPEC §3.2).

**Why an accessor and not a signature change.** The BFF's passthrough (`api/internal/middleware/passthrough.go:347`) called the public mint, got the 412 as an error and dropped the enroll token, because the token lives only in `Details` (an untyped map) and nothing said so. Changing `MintMFAChallenge`'s return shape would break every caller; an additive method on the error fixes the discoverability with no break, and the middleware and any partner share one reader. Absent or mistyped values give empty, never panic/null; non-string methods are skipped. The `["totp"]` default stays in the middlewares, not the accessor, because the accessor reports what the wire carried.

**Rule.** Per the root rule "clients reach the issuer only through an SDK", a client needing the challenge from the error uses the accessor, not `Details` by hand.

## 2026-11-13 — Middleware: a stale-MFA 412 for an unenrolled user relays mfa_registration_required (go 0.76.1, ts/java unreleased; RCA)

**Problem.** An unenrolled user of a partner app behind the SDK middleware, on an `MFAProtectedPaths` route with a stale or missing `mfa_at`, was answered `412 mfa_required` with an EMPTY `mfa_challenge_token` and `methods: ["totp"]`: a code prompt that cannot work, because there is no factor to answer it. ADR-096 D4 says that person gets `412 mfa_registration_required` (an enroll screen). The device approve gate already did this via `ListAuthenticators`; the general gate did not.

**Decision.** The issuer's `POST /auth/mfa/challenge` now refuses an unenrolled caller with `412 mfa_registration_required` and an enroll-scoped token (ADR-096 amendment 2026-11-13, wire shape = login's 412, keys nested inside `error`). All three middlewares treat that refusal as the ANSWER: they relay `412 mfa_registration_required` with that token and `methods` (default `["totp"]`). Any other mint error keeps the best-effort `mfa_required` fallback, and its WARN now reads "mint failed", not "unavailable". SPEC §10.4 step 4 states it first. No extra `ListAuthenticators` read per 412: the mint is the classifier. Go: `mintMFAChallenge` returns the code; the device gate's mint branch uses the same call (its own `ListAuthenticators` pre-check is untouched). Tests: `go/middleware_mfa_enroll_test.go`, `ts/src/middleware.test.ts`, `RealmFilterTest.mfaProtectedPaths_relaysRegistrationRequiredFromTheIssuer`. Owner ruling 2026-11-13: fix on main now, release separately; go const `0.76.0` was already tagged so it is bumped to `0.76.1` (`tag-hygiene.sh unreleased-go`); ts and java get changelog entries, no bump.

**RCA.**
- Symptom: an unenrolled user hitting a step-up route behind the SDK middleware got a code prompt that could never succeed, with no way to reach enrollment.
- Root cause: `mintMFAChallenge` / `respondMfaRequired` treated EVERY mint error as "endpoint unavailable" and fell back to `mfa_required` + empty token. The fallback was written for a server that had not shipped the endpoint (404/501), and a deliberate 412 refusal was swallowed by the same branch. Separately, the issuer minted a verify challenge for an unenrolled caller, so there was no refusal to relay until the amendment.
- Why it wasn't caught: the fakes only answered 200 (or nothing) on `/auth/mfa/challenge`, so the refusal path had no test in any SDK; the device gate was fixed in isolation and the gap was filed in TODO rather than pinned by a test.
- Fix: relay `mfa_registration_required` with the issuer's token in go, ts and java; one test per language with a fake answering the login-shaped 412 (red before, green after); SPEC and partner docs updated.
- Prevention: SPEC §10.4 now names the case, so a mint-error branch that ignores the code is a spec violation; each language's test asserts the code, the token and that no "unavailable" WARN is emitted. A fake for an issuer route must answer every status the issuer handler can emit, read from `issuer/internal/httpapi`.

## 2026-11-04 — ts-v0.62.0: raise the TS job cap, then delete and re-cut the tag on the fix commit (owner)

**Context.** `ts-v0.62.0` (tagged at `eeaf473`) never reached npm. Publish-npm run 41827097996 failed three times on the dudect timing step: attempts 1 and 3 ran past the TypeScript job's 10-minute cap (`ci.yml`), attempt 2 hit the threshold flake (`ctExp max|t|=13.12`). A re-run of a tag uses the workflow file at the tag, so a fix on `main` cannot reach it.

**Decision (owner, 2026-11-04).** Fix the cap, then delete and re-cut `ts-v0.62.0` on the fix commit. Allowed because npm never received 0.62.0 (the earlier Q10 ruling: a ts/java tag whose publish failed before the registry may be deleted and re-cut; `go/v*` never). The fix commit sits directly after `eeaf473`, so ts is still 0.62.0 there; the unpushed ADR-123/124 SDK work (ts 0.63.0) is replayed on top. `java-v0.59.0` follows once ts verifies.

**Not chosen.** Another plain re-run (three failures running on this tag); skipping 0.62.0 and folding it into 0.63.0.

## 2026-11-04 — Token: an error after a hand-over carries the newest refresh token (RefreshHandedOverError; RCA)

**Problem.** `Token` (and so `TokenManager`) follows up to 3 hand-overs: when another request already rotated the session's refresh token, it retries on the winner's NEWER token rather than re-presenting the spent one. Only the 3-hop give-up carried that newer token back. Any error on hop 1 or 2 returned the bare error, so the caller kept its original token — already spent — and its next refresh was `refresh_invalid`, i.e. a logout caused by a transient failure.

**Decision (SPEC §4.2 *An error after a hand-over carries the newest token*, §4.2.1 *Adopting a carried token*).** Owner rulings 2026-11-04. Q1: once `Token` has followed a hand-over, EVERY error it returns carries the newest token it held, except a token-level error (`refresh_invalid` or any 401), where that token is known dead. A hop-0 error is unchanged. Q2: the token rides on a NEW public type — Go `*RefreshHandedOverError`, ts `RefreshHandedOverError`, java `RefreshHandedOverException` — wrapping the original, accessor `RefreshToken()` / `refreshToken()`, redacted from every print and JSON path the way `RefreshSupersededError` is. Go unwraps to the original (`errors.As`, `IsCode`, `errors.Is(context.Canceled)` unchanged); ts/java extend the base error and copy code, message, status, details and retry-after, and the original is `cause` / `getCause()`. `TokenManager` adopts and persists the token from both carrying types.

**Why every error and not only those that might follow a rotation.** A code comment (`go/token_lock.go:136-140`) says every issuer 4xx on `/auth/token` is refused before the rotation is written; that is unverified, and the rule must not depend on it. After a hand-over the presented token is certainly spent, and the held one is never worse, so carrying it can only help.

**Spec fill-ins made while writing (owner may overrule).** (1) "Followed a hand-over" is read as "the held token DIFFERS from the presented one": a go-round-again on the SAME token (another shape's stored error, a non-rotating class) carries nothing, for the same reason hop 0 carries nothing, and so does not change the thrown type in ts/java for no gain. (2) When the original is not an SDK error, the ts/java wrapper is `server_error` with no HTTP status and the original's message. (3) The give-up is never wrapped in the new type. (4) Which error surfaces when `refreshSink` also fails on the adopt path already differs per language; filed in `OPEN-QUESTIONS.md` rather than ruled here.

**Owner rulings Q5 + Q6 (2026-11-04, later the same day).** Q6 confirms fill-in (1) as written: a token is carried only when the held token differs from the one sent. Q5 rules fill-in (4), option A, now normative in SPEC §4.2.1 *When the sink also fails*: for BOTH carrying types, all three `TokenManager`s surface the ORIGINAL error (code, status and carried token unchanged) with the sink failure ATTACHED — Go wraps it into the message as `go/token_manager.go:159-161` already does for the give-up, java `addSuppressed` on the rethrown exception, ts a new `persistError` field (camelCase like `retryAfterSeconds`; `unknown`, `undefined` unless the sink threw) on the rethrown error. Why: nothing lost and nothing hidden. ts threw a replacement `server_error` (`ts/src/token-manager.ts:192-197`), which LOST the carried token and the original's type, so the caller had nothing live to present next; java swallowed the sink exception (`java/.../auth/TokenManager.java:211`), which HID a failed save, so a restart would silently present a spent token. Fill-in made while writing (owner may overrule): java re-sets the interrupt status when the sink threw `InterruptedException`, since attaching it as suppressed would otherwise swallow the interrupt. The question moved from `OPEN-QUESTIONS.md` to `TODO-ARCHIVE.md`.

**Trade-off.** ts and java change the thrown type for post-hand-over failures: a caller's `instanceof Sub` / `catch (SubException)` stops matching, so the per-language CHANGELOG entries carry a Breaking block. Rejected: putting the token in `details` (it would be logged with them), and carrying only on errors that might follow a rotation (needs the unverified issuer claim).

**RCA.**
- *Symptom.* A long-lived client, or a BFF switching tenants, that lost a refresh race and then hit any transient failure on the retry (session store blip, cancelled request, 503) was signed out on its next refresh with `refresh_invalid`.
- *Root cause.* The hop loop returns `(mr, err)` from the failing hop and discards the token it was handed: `go/token_lock.go:60-66`, `ts/src/session-lock.ts:289-294`, `java/src/main/java/dev/realmid/sdk/auth/AuthClient.java:546-553`. Only the post-loop give-up builds a carrying error, and each TokenManager adopts from that type alone (`go/token_manager.go:154-155`, `ts/src/token-manager.ts:187`, `java/.../auth/TokenManager.java:200`).
- *Why it wasn't caught.* SPEC §4.2 was silent on an error after a hand-over, so no test asked for it: the hop tests (`go/token_lock_round2_test.go`, `go/token_lock_round3_test.go` and their ts/java twins) seed hand-overs that end in success or in the give-up, never in an error on hop 1+. The gap was seen and filed (`sdk/TODO.md:"a hop that ends in an error drops the newer rotated refresh token"`, 2026-10-16) but deliberately left unchanged in go 0.67.0.
- *Fix.* SPEC first (this entry); then red tests per language per plan step 3 (a lock-store failure, a shape-specific 403 and a cancelled context after one hand-over each surface the hop-1 token; `refresh_invalid` surfaces none; code/status/type unchanged; redaction on every print/JSON path; TokenManager adopts and persists), then go → ts → java.
- *Prevention.* The SPEC now names the carry rule as "every error except a token-level one" rather than listing cases, with test-name tags `SPEC4_2_handover` / `SPEC4_2_1_adopt` so a parity sweep finds the test in each language; the red tests cover each error class on hop 1.

**Adjacent fix.** `CHANGELOG.md` and `ts/CHANGELOG.md` still headed the go `0.74.0` · ts `0.61.0` · java `0.58.0` entry "unreleased"; all three tags exist on origin (dated 2026-11-03) and the root ledger records them verified live, so the headings now carry just the date.

## 2026-11-03 — SDK: separate expected issuer (issuerUrl), default baseUrl; iss must start with issuerUrl/realmId

**Problem.** Each SDK used one URL, `baseUrl`, for two jobs: where to FETCH (JWKS, discovery, every API call) and what the token's `iss` must start with. A service that reaches the issuer on an internal URL (`http://api:8080`) while the issuer stamps its public one (`https://api.realmid.local`) got `401 wrong_issuer` on every locally verified route. Prod was unaffected because the two URLs are equal there. The root CI overlay (`tests/docker-compose.ci.yml`, commit 4cd0550) worked around it by moving the issuer's `iss` to the internal URL.

**Decision (SPEC §1, §5, §14.4).** A new optional config field `issuerUrl` (Go `IssuerURL`), default `baseUrl`. Only the `iss` checks read it (the verifier and the split co-signer's expected `iss`); every fetch stays on `baseUrl`. Additive: an unset field changes nothing for any caller.

**Owner answers (2026-11-03).** Q1: go, ts and java ship it together, in lockstep. Q2: the name is `issuerUrl` / `IssuerURL`. Q3: the test stack returns to the realistic shape (issuer stamps `https://api.realmid.local`, BFFs fetch `http://api:8080`, CI overlay block deleted). Q4: the BFF env is `ISSUER_PUBLIC_URL`, optional, defaulting to `ISSUER_URL`.

**Edge cases, now SPEC sentences.** E1 a trailing slash is trimmed like `baseUrl`. E2 blank or whitespace-only counts as unset and falls back to `baseUrl`; no other URL validation. E3 `wrong_issuer` keeps naming the RECEIVED `iss` only. E4 the co-signer's expected `iss` is `issuerUrl + "/" + realmId`.

**Side finding (owner: "C: fix it all").** SPEC §5 said `iss` must start with `${baseUrl}/${realmId}` but the verifiers checked only `${baseUrl}/` and parsed the realm out of `iss`. Tightening to `${issuerUrl}/${realmId}` was allowed only after checking that no SPEC flow verifies another realm's token through the same verifier: the ADR-109 base-realm service tokens are accepted only by a verifier configured for the base realm (SPEC §5.1.1), the base realm is verified like any realm (§14), the cross-realm integration mint (§6.14) yields target-realm tokens verified by the target's own SDK, and the audience check already binds a token to the verifier's own realm. docs/error-reference.md already described a different-realm token as the `wrong_issuer` case. So Go is tightened (go 0.74.0); ts and java follow in their waves.

**Trade-off.** One more optional knob. Rejected: deriving the expected `iss` from discovery (an extra fetch on the hot path and a trust-on-first-fetch hole).

**Amendment, same day (owner ruling: "Make them refuse").** The tightening above left two low-level paths with no realm id and so no same-realm check: the TS standalone `Verifier` (`VerifierConfig.realmId` optional) and Java's legacy `Verifier` constructors (delegating with `realmId=null`). Ruled: a verifier without a realm id must not exist; every verifier enforces the same-realm check. A deliberate BREAKING change for direct users of those paths, shipped inside the unreleased ts `0.61.0` / java `0.58.0` (no version moves). Mechanism: TS `realmId` is required in the type and `new Verifier` throws `realmid: realmId required` on missing/blank (mirrors the plain `Error` used for a missing `baseUrl`; the SDK has no typed config error for it). Java: the 9/10/11-argument public constructors are removed (compile-time break), the 13-argument one throws `IllegalArgumentException("realmid: realmId required")` on null/blank. SPEC §5 states it for every language. Go needs no change: its verifier is unexported and reached only through `Realm`, which always has a realm id.

**Blast radius (/usr/bin/grep -r, 2026-11-03).** Inside sdk: the only constructors of the realm-less form were `ts/src/realm.ts` and `java/.../Realm.java` (both already pass the realm id) plus tests (updated to pass one, not deleted); `docs/quickstart.md`, `docs/integration-guide.md` and `ts/README.md` showed or described the realm-less `createVerifier` and are updated. `web/*`, `mcp`, `claude-plugin`, examples and `partner-integration-guide.md` build no standalone verifier. Outside sdk (read-only): `ui/sdk-ts` carries its OWN older vendored `Verifier`/`createVerifier` (`ui/sdk-ts/src/verifier.ts`, no `realmId` field) with realm-less tests and README; untouched here, and a re-vendor of ts 0.61.0 would need those updated. `api`, `cli`, `tests`, `website` construct no verifier.

## 2026-11-03 — web CI builds core before typecheck (RCA: stale nested lock copy hid it)

**RCA (CI config bug; no shipped code changes).**

- **Symptom.** sdk `CI` was red on every push from `eb2b902` to `7482ded` (4 runs). The `Web (tsc + node --test, per package)` job failed at `npm run typecheck` in `@realm-id/web-react` with `TS2307: Cannot find module '@realm-id/web'`, plus 7 TS7006 implicit-`any` errors that follow from it. `publish-npm.yml` reuses this job as its pre-publish `tests`, so `ts-v0.60.0` would have stopped before publishing anything. The release pre-check (`gh run list --commit 7482ded`) caught it before any tag.
- **Root cause.** `npm ci` in `web/` links `@realm-id/web` to the workspace package `packages/core`, whose `exports` point at the gitignored `dist/`. The job never built core. Until `a7b9752` that gap was HIDDEN by the lockfile: it carried a stale nested `packages/react/node_modules/@realm-id/web` = **0.5.0 from the registry**, so web-react typechecked and tested against an old PUBLISHED core, not this tree. The device-login lock refresh dropped that nested entry, web-react started resolving to the workspace link, and the missing build surfaced. admin, bff-realmid, firebase and google still carry nested registry copies (0.5.0/0.6.0), so they are still checked against old published cores (filed in `TODO.md`).
- **Why it wasn't caught.** The release-prep evidence was all local, and the local package build ran in dependency order (ts, core, react, …), so core's `dist/` existed before anything resolved it. Nobody read the red CI between `eb2b902` and the release pre-check.
- **Fix.** `ci.yml` `web` job: after `npm ci`, a step that runs `npm run build -w @realm-id/web`. This is the same shape as the existing "Build ts/" step, and the publish job already builds core first.
- **Prevention.** The fix step's comment names the hidden-lockfile mechanism. The release plan's pre-check (CI green on the exact tag commit) is what caught it, so keep it. The nested stale copies are a TODO, so that every sibling typechecks against this tree.
- **Evidence.** A clean `git archive` of `7482ded` in `node:20`: typecheck red (TS2307) without the build step, and typecheck rc 0 and tests 362/362 across 5 packages with it (root `.scratch/release/webrepro-*`).

## 2026-11-03 — Device approval: optional subject fields, strict poll subject_type

Three W7-critic findings on device approval (unreleased go 0.73.0, web 0.13.0, web-react 0.6.0; no version bump).

- `DeviceRequestView.subjectType` / `subjectLabel` are optional in `@realm-id/web`, as BFF-SPEC says; `<DeviceApproval/>` uses neutral copy ("the account" / "The account was suspended...") when the label is absent, and the component doc says so.
- The go device poll is strict on `subject_type`: `user` = self, `service` = bot, anything else or missing = 500 `server_error`, no token (was: any non-`user` minted as a bot).
- BFF-SPEC no longer says "NOT BUILT" for the device routes.

RCA (label):
- Symptom: a collected or failed bot request rendered "undefined was suspended before the device connected" and "This signs undefined out on every machine".
- Root cause: the TS type made `subjectLabel` required, but the producer (sdk/go device_handlers.go) sets it only while pending, and the component interpolated it unguarded.
- Why not caught: the test fixture `view()` mirrored the consumer's type (always carries a label) instead of what the producer sends.
- Fix: optional types, neutral copy, collected/failed fixtures drop the label and assert no "undefined".
- Prevention: fixtures for a status are built from the producer's per-status output (BFF-SPEC row), and tests assert the rendered text never contains "undefined".

## 2026-11-03 — web-react: <DeviceApproval/> host-controlled workspaces (R41, R-CLI1); Confirm waits for a code

Owner rulings R41 (root DECISIONS 2026-10-30, amendment) and R-CLI1 require the HOST to control the workspace picker, and R41 requires Confirm to wait for a code. `<DeviceApproval/>` therefore gains two optional props, `workspaces` (ordered list overriding the realm order; ui passes base-tenant-last) and `defaultTenantId` (preselected). With exactly one supplied workspace the self-case approval is PINNED: its tenantId is sent and no picker shows. Without the props nothing changes. In the in-card MFA step Confirm is disabled until a code is typed. web-react stays 0.6.0 (unpublished). Test infrastructure: the jsdom globals now install from `device-dom.ts`, imported first by the harness, because react-dom decides at import time whether `input` events exist and onChange on text inputs never fired otherwise.

## 2026-11-03 — go: device login handler set and deviceclient (SPEC §15, go 0.73.0)

**Context.** SPEC §15 asks `sdk/go` for a device handler set and a poll client (ADR-122; plan Q1-Q8, T1, N5). The issuer holds the logic; the SDK is wiring.

**Decisions.**
- `realmid.DeviceHandlers` is six `http.Handler`s over `platformToken` + `http.do`; device-facing routes speak RFC 6749 (`{"error": "<code>"}`), browser-facing routes speak BFF-SPEC camelCase with both envelope levels preserved. An issuer 404 on start/token becomes 502 (a missing issuer route is a bad gateway, not a 404 for the device's own path).
- Approve step-up reuses `evaluateMFAFreshness` and the middleware's 412 envelope, but classifies the approver first via `Auth.ListAuthenticators`: nothing confirmed -> `412 mfa_registration_required` (ADR-096 D4); list unreadable or a confirmed factor -> the verify challenge the middleware mints. The general middleware (`mintMFAChallenge`) is NOT changed here (the fix is wider than this unit); filed in `TODO.md` § Go SDK only.
- `revokeExistingSessions` not stated and `ReplaceExistingSessions` false: the key is OMITTED and the issuer's `400 revoke_existing_sessions_required` is relayed (Q3: stated, never inferred; the SDK never defaults).
- Q2 no-oracle: an unknown code and a refusal after the lookup both write one constant `403 forbidden` body, so they cannot differ even if the issuer's message text does.
- A pin from `ResolveSubject` (`DeviceSubject.TenantID`) wins over the browser's `tenantId`.
- `DeviceLoginResult` (self case) completed to the swagger `DeviceLoginResponse` (status, subject_type, user, refresh_exp, idle_ttl, tenants, device_authorization_id added); still no access token (R44).
- Issuer answers are read bare with a tolerant unwrap of a GoFr `{"data": ...}` wrapper, because the issuer handlers were not in the tree when this was written (UNVERIFIED against a live issuer).
- `deviceclient.Poll` waits `interval` BEFORE the first poll (RFC 8628 § 3.5), keeps a slow_down increment for the rest of the loop, and treats `ExpiresIn` from Start as the deadline.
- go `const Version` 0.72.0 -> 0.73.0 (`tag-hygiene.sh unreleased-go`). No tag.

## 2026-11-03 — W3-sdk-web: realm.device.*, useDeviceApproval, <DeviceApproval/>, device codes (SPEC 15), local only

W3-sdk-web built `realm.device.*`, `useDeviceApproval`, `<DeviceApproval/>`, the optional stylesheet and the device codes in go/ts/java. Local commits only; sdk is NOT pushed (the go device reds are still red; W4 pushes).

Decisions:
- `@realm-id/web-react` gets devDependencies `react-dom`, `jsdom`, `tsx` and a `test` script (owner ruling 2026-11-03), so its tests run in-tree. The package tsconfig excludes tests and the harness (no `@types/jsdom` or `@types/react-dom` is installed).
- Core `RealmError` gains `details` (SPEC 15.8 `details.stepUp`) and `retryAfter`. SPEC 15.9's `error.retryAfter` had no named wire source: it is the `Retry-After` header, also stored in `details.retryAfter`.
- The step-up opt-out is the RequestInit marker `realmidStepUp: "caller"`; `withStepUpRetry` strips it and returns the response untouched. The verify half is factored into `verifyStepUp`, shared with `realm.device.completeStepUp`.
- `realm.device.*` sends through `realm.fetch` when a session exists and through the bare fetch before one does, so the BFF answers 401 itself and a verify-adopt can follow.
- `<DeviceApproval/>`: when the "other sessions" radios are shown, nothing is sent until one is picked (Q3, "stated, never inferred"; component spec 4.5). Approve with no pick shows the prompt "Choose whether to sign out the other sessions before approving." and sends no request; a defaulted `false` is never sent. Coordinator ruling 2026-11-03: the spec wins over the W2 red test, which was corrected to pick a radio first, and a test asserts no approve call before a pick.
- go `ErrDeviceApprovalNotAllowed` / ts `DeviceApprovalNotAllowedError` / java `DeviceApprovalNotAllowedException` follow the R86 `actor_required` pattern.
- Peer ranges accept `^0.13.0` in react, bff-realmid, firebase, google, admin; patch bumps bff-realmid 0.8.2, firebase 0.6.3, google 0.6.3, admin 0.27.1. `const Version` (go) untouched.
- Local `web/packages/react/node_modules/@realm-id/web` (a stale 0.5.0 install, gitignored) was deleted so the workspace link resolves to core 0.13.

## 2026-11-03 — W2-sdk: red tests for device login (SPEC 15), local only

W2-sdk red tests for SPEC 15 (device login), committed locally on main and NOT pushed: the pre-push gate runs them, so the implementing wave (W4) pushes them together with the code once green.

Go: `go/device_handlers_test.go`, `go/device_taxonomy_test.go`, `go/deviceclient/deviceclient_test.go`, plus signature-only stubs (`go/device_handlers.go`, `go/deviceclient/deviceclient.go`; the handlers answer 501, no logic) so the package compiles. ts and java: taxonomy tests for the 12 codes (the java typed exception is checked by reflection so one missing class cannot break every java test). web core: `device.test.ts`. web-react: hook, component and styling tests with a harness (`device-test-harness.tsx`) that needs react-dom and jsdom as devDependencies, which is an owner decision (not added here).

Two spec gaps found while writing: core `RealmError` has `body`, not `details`, so SPEC 15.8's `details.stepUp` needs a core change; and `error.retryAfter` (SPEC 15.9) has no named source on the wire error. Tests assert the SPEC wording and accept `retryAfter` on either the error or its details.

## 2026-11-03 — Device login (ADR-122): SDK contract for the handler set, poll client, browser calls, hook and component

**Context.** Issuer ADR-122 (swagger `0.66.0`) moves device login into the issuer (all questions ruled 2026-11-02). The SDK carries only wiring. This entry records the SDK contract written in `SPEC.md` §3.1 + §15, `web/BFF-SPEC.md` § Device approval, `docs/device-approval-component.md` (new) and `docs/partner-integration-guide.md` § 6.10. NOT BUILT: waves W2-W4 test and build it; targets go `0.73.0`, `@realm-id/web` `0.13.0`, `@realm-id/web-react` `0.6.0`, peers patch-bumped.

**Ruled by the owner (cited, not re-decided).** Q1 (issuer once), T1 (account named at approve), N3 (`realmid.DeviceHandlers`, Go only), N5 (`client_id` reaches `CanApprove` and `ResolveSubject`), Q2 (one `403` for unknown and ineligible; per-actor cap `429`), Q3 (`ReplaceExistingSessions` always sends `true`), Q5 (approve step-up ON by default), Q6 (partner-reported IP, labelled, never compared), Q7 + DQ1 A (deny until collected, then a SIXTH `signout` route over existing revoke routes), DQ2 (`409 subject_suspended`, request stays pending), Q8 (TS/Java get only the error codes), N1 + styling (rendered `<DeviceApproval/>`, stable classes, `className` per part, CSS-custom-property stylesheet, no Tailwind).

**Design choices made inside the rulings (each a reviewer may reverse before W4):**
1. `CanApprove` is REQUIRED and called twice: once before any issuer call (false -> local `403 device_approval_not_allowed`, the hook's `not_owner`), once with the looked-up request so `client_id` reaches it (false -> the issuer's own `403 forbidden` bytes). Why: Q2 wants an early refusal, N5 wants `client_id` in the gate, and only a pre-lookup refusal may carry its own code without becoming an oracle. Required, because a set built without it would let every realm member approve a pending request (ADR-122 D4: a pending request is approvable by any human of the realm as themselves).
2. `ResolveSubject` is side-effect free and also runs at INSPECT in preview, so the page can say which account the device becomes before approve; provisioning stays in `OnBeforeApprove`.
3. The approve step-up is evaluated by the handler itself (same evaluator and 412 envelope as `Realm.Middleware`, `go/middleware.go:483-500`), so "ON by default" holds for a partner who configures no `MFAProtectedPaths`. Default rule `RequireFresh`.
4. A new SDK-local code `device_approval_not_allowed` (typed in go/ts/java per R86), and `tenant_not_member` registered although ADR-122's Consequences list omits it (it is in ADR-122 D4).
5. Browser routes use the canonical camelCase BFF-SPEC shapes; `subjectHint` and the issuer-observed IP are not relayed to the browser.
6. `failed` (collection failure) maps to the hook state `denied` with `failureReason`; the brief's state list has no `failed`.
7. `deviceclient` imports only the standard library and not the root package.
8. Step-up on approve is rendered IN THE CARD (coordinator constraint from the ui W1c findings, 2026-11-03, following R41 and ui's 2026-10-30 rule that a route handling its own 412 skips the global wrapper). Chosen mechanism: every `realm.device.*` request carries the RequestInit marker `realmidStepUp: "caller"` and `withStepUpRetry` passes a marked response through untouched; `approve` throws the classified challenge; the hook's `needs_mfa` state collects the code in the card and calls `realm.device.completeStepUp`, then retries once. Rejected: a per-call `onStepUp` prompt (still lets a host's global wrapper answer first). A person with no factor gets ADR-096 D4 `412 mfa_registration_required`, and `<DeviceApproval>` takes a REQUIRED `enrollHref` prop (ui passes `/account#security`) so that state is never a dead end.

**Gaps found, carried to the implementing waves (not decided here).**
- `Realm.Middleware`'s step-up mints a VERIFY challenge for an approver with no enrolled factor (`go/middleware.go:334-344`, falls back to `["totp"]`), while ADR-096 D4 / `stepup.ts` expect `412 mfa_registration_required`. The device gate answers the enroll code (SPEC §15.5); whether to fix the middleware too is W4's adjacent-bug call. Consequence to raise with the owner (W1c): with step-up ON, a RealmID console user with no MFA cannot approve their own CLI login until they enrol, where today a fresh Google sign-in suffices.
- ADR-122's inspect answer has no `tenant_id`, so the bot-case sign-out uses the approver's CURRENT pinned tenant; an approver who switched workspace after approving gets the issuer's refusal. Adding `tenant_id` to inspect (additive) is W3's call.

**Rejected.** Making `CanApprove` optional (nil = everyone): inverts the safe default. A device-specific step-up path the partner must list in `MFAProtectedPaths`: breaks "ON by default".

## 2026-11-02 — 2026-11-02: ts unit tests failed on a wrong-platform esbuild in node_modules (RCA)

**Symptom.** `make check` failed at "ts: unit tests": every `src/*.test.ts` died with esbuild's `TransformError` ("You installed esbuild for another platform... `@esbuild/linux-arm64` is present but this platform needs `@esbuild/darwin-arm64`"). Typecheck passed.

**Root cause.** `ts/node_modules` (gitignored) had been populated by an `npm install` run inside a Linux docker container on the bind-mounted tree, leaving the linux esbuild binary. The host (darwin-arm64) `node --import tsx` could not load it. No tracked file was wrong.

**Why it wasn't caught.** `node_modules` is gitignored, so git and CI (clean checkout, native install) never see it; the error reads as a code failure, not an environment one.

**Fix.** `npm ci` in `ts/` on the host (node_modules now has `@esbuild/darwin-arm64`). `make check` then passed (rc=0, 75s). No source, spec, version or CHANGELOG change.

**Prevention.** Proposal only, not built: a platform check in preflight (fail early with "run npm ci on the host" when `node_modules/@esbuild` lacks the host platform), or keep docker npm installs out of the bind-mounted `ts/`.

## 2026-11-02 — CLI keeps its own dealer, held to the shared split vectors (ruling 9 reversed)

**Problem.** SPEC §14.14's as-built table said the CLI dealer would be "replaced by the sdk/go dealer (owner ruling 9)". The CLI still split mod φ on the unreduced `d` (it signed correctly, since λ divides φ), and sdk/go exports no dealer, so the replacement needed a new public sdk/go API and a go release first.

**Decision (owner, 2026-11-02).** Ruling 9 is reversed for the CLI: it **keeps its own dealer**. The CLI is a console-tier client, the terminal twin of the RI UI (whose dealer is web-admin's, not the server SDK's), not a partner backend. Making it import sdk/go would tie a console tool to the partner server SDK's release train and widen sdk/go's public surface with an export only RealmID's own tool needs. Drift is held by a shared TEST, not shared code: the CLI carries the four `SPEC14_14_dealer` checks against a commit-pinned copy of `testdata/split-vectors/vectors.json` (re-vendored by `cli/scripts/revendor-split-vectors.sh`, re-hashed by a test, the `error-reference.md` pattern).

**What changed here.** SPEC §14.14: the CLI row now reads λ, `[1, λ)`, conforms; the testing paragraph says "the CLI", not "the CLI's replacement". No sdk/go export, no go release.

**Trade-off.** Two copies of ~30 lines of split maths (sdk/go `rotation.go` and the CLI) instead of one. Accepted: the functions carry the same names (`lambdaOf`, `splitWithDRI`) so they diff cleanly, and the shared vectors catch a divergence, which is how the φ drift would have been caught had the CLI carried them.

**Consequence.** A change to `vectors.json` reaches the CLI only when someone re-vendors it there; until then the CLI tests the older pinned copy.

## 2026-11-01 — realm_suspended and tenant_suspended (410) registered in go/ts/java

A partner (2026-10-30) could not branch on the issuer's 410 `realm_suspended` / `tenant_suspended`: the SDKs surfaced them under the status fallback. Registered both in go/ts/java, mirroring `tenant_disabled` (const + predicate + known-code list; java enum + static predicate). Issuer evidence: `issuer/internal/httpapi/auth.go:369,817` (realm_suspended, 410), `integration_mint_handler.go:68` and `integration_installations.go:87` (tenant_suspended, 410); both in swagger. Versions go 0.71.0, ts 0.59.0, java 0.55.0, web-admin 0.26.0 (it bundles the ts sdk and the publisher skips an already-published version, so without a bump partners would not get the codes through web-admin). No new typed-error class: neither code is raised locally. The sdk/TODO.md item this answers was not present in TODO.md at build time, so nothing was ticked.

## 2026-10-29 — Split modulus is λ(n), canonical (Q3); browser dealer in web-admin; base-trust withdrawn from SPEC (D3/D4)

- **Decision (owner Q3, W11 rulings 9):** the split modulus is λ(n) = lcm(p−1, q−1), canonical in SPEC §14.14: `d = e⁻¹ mod λ`, `d_ri` uniform in `[1, λ)`, `d_partner = (d − d_ri) mod λ`, redraw on a zero half, so `d_ri + d_partner ≡ d (mod λ)`. Why λ and not φ: both sign correctly (λ divides φ), so there is no wire or partner effect; λ is what go/ts/java and the shared vectors already use, and one canonical relation lets every dealer carry the same range and vector checks. The cli's φ dealer (`cli/cmd/realm-id/signing_keys.go:316`) is replaced by the sdk/go dealer, not patched.
- **Found while specifying (as built):** go (`go/rotation.go:170`) and ts (`ts/src/rotation.ts:44`) draw `d_ri` from `[0, λ)` with no zero redraw; java (`SigningKeysClient.java:119`) draws from `[0, 2^(bitLength(λ)−1))`, not uniform over `[1, λ)`. Conformance fixes, not live faults (a zero half has probability ~2⁻²⁰⁴⁷ and the issuer refuses a zero `d_ri`).
- **Found: the vector file cannot tell λ from φ for a dealer.** Its key has `d > d_ri`, so `(d − d_ri) mod φ` equals its `d_partner`. SPEC §14.14 check 1 therefore needs a new generated `dealer` case with `d_ri > d`; check 2 (range over ≥20 fresh deals) catches a φ dealer with probability ≥ 1 − 2⁻²⁰ meanwhile.
- **Decision (owner decision 6, W11 rulings 6): a browser dealer in `@realm-id/web-admin`** (SPEC §14.15): WebCrypto RSA-2048, extractable, exported as JWK for `p`, `q`, `d`; split per §14.14 in BigInt; the partner half returned as a PLAIN ShareBundle for download, and `admin.signingKeys.uploadSplitKey` for RealmID's half. It is the one browser exception to §14.9's server-only rule, and it never co-signs or holds a share after it returns. No `node:` import or `Buffer` in the package; it must not reuse ts `ShareEntry` (its `toJSON` drops `d_partner`, so a download built with it would hold no partner half) or `bigToBytes` (`Buffer`).
- **Clarified, not changed:** "byte-compatible with `realm-id signing-keys init --share-to stdout`" is JSON equality with the `share` MEMBER of that command's result object; its stdout is `{fingerprint, kid, n_bits, share, written_to}` after an `::add-mask::` line. `overlap_d` in the upload body is a duration string (`"24h"`, `"7d"`), not a key value.
- **Base-trust withdrawn (owner D3/D4):** SPEC §14.4's base-trust JWKS paragraph and its RFC 3339 `trust_until` are replaced by "the base realm is verified like any realm"; `trust_until` keeps its one int64 encoding. This supersedes the 2026-10-29 "Base-trust secret is JWKS-only" entry below, which stays as written.
- **Partner guide §6.8.6** added: console migration, then env or secret-store source, then delete the file; the FILE source needs a KEK outside local dev.

## 2026-10-29 — RCA: split self-rotation misread the GoFr-wrapped handshake answer (go/ts/java)

**Symptom.** Every `RotateSplit` (go/ts/java) against the real issuer failed after the lease was taken, the new share stored and `d_ri` uploaded: go "partial signature is out of range", ts "handshake challenge is malformed", java an empty nonce. The key was left un-handshaken with the lease held.

**Root cause.** The issuer's `gSplitHandshake` returns a plain map, which GoFr wraps as `{"data":{"nonce","partial_ri"}}` (swagger `required: [data]`). The SDKs decoded the raw body, so nonce/partial_ri were empty. Verified against `issuer/internal/httpapi/signing_split.go`: only the handshake and the downgrade challenge are wrapped; status, upload, complete, overlap, lease, downgrade and cancel are `raw()`. The SDKs call only the handshake of the two wrapped routes (the downgrade challenge has no SDK caller).

**Why it wasn't caught.** The test fakes answered bare, and a comment called the wire "inferred". A fake that answers what the decoder expects proves nothing about the wire (sdk/CLAUDE.md trap).

**Fix.** Fakes now answer exactly the issuer shape (red first in all three), and the handshake decode unwraps `data` (go via `gofrData[T]`, ts/java via `.data`). The generic transport is unchanged.

**Prevention.** Each split fake cites the handler's wrapped-or-raw choice, and the sdk/CLAUDE.md trap already names the rule. A cross-repo wire-shape check against the issuer integration test remains a follow-up.

## 2026-10-29 — R27 constant-time half-signing in sdk/ts (ctExp, Uint32Array limbs)

R27 for sdk/ts: the partner half (`d_partner`) is exponentiated by `ctExp` (`ts/src/ctexp.ts`), a hand-written fixed-window (4-bit) Montgomery exponentiation over `Uint32Array` 32-bit limbs, ported from `sdk/go/ctexp.go`. `cosign.ts` no longer has `ladderExp` (a BigInt square-and-multiply with `pair[b]`); `d_partner` now travels as bytes and never becomes a BigInt. The window table is read by a masked scan of all 16 entries; the exponent is padded to max(bitlen(mod), 8*len(bytes)). The modulus, n0, R and R^2 are public and use BigInt.

Guards: `cosign-ct.test.ts` (TypeScript AST: no `ladderExp`, no `**`, no BigInt/`modPow`/secret-indexed table in `ctMontMul`/`ctExpLimbs`), `ctexp.test.ts` (ctExp vs native, 2..2048 bit, exp 0/>mod, even modulus refused), shared vectors in `cosign.test.ts`. Timing: `npm run dudect` (`src/ctexp.dudect.ts`, not in the test glob; excluded from the tsc build).

Trap found by the timing test, worth keeping: the first port kept the high-word carry of the 32x32 multiply in a module-level `let` and measured max|t| 171 (2048-bit) / 19.7 (1024-bit); V8 boxes a mutable double as a HeapNumber and stores a small integer as a Smi, so the store cost depended on the VALUE. Moving the carry into a `Uint32Array(1)` took it to |t| < 1. Any scalar that holds secret-derived data must live in a typed array, not a closure/module variable. JS gives no constant-time guarantee; the dudect script is the empirical check and its leaky square-and-multiply control must reach |t| >= 10.

## 2026-10-29 — R27 constant-time half-signing in sdk/java (CtExp)

R27 (owner 2026-10-26) for sdk/java: `CoSigner` no longer exponentiates the secret `d_partner` with BigInteger (the old fixed-bit-count ladder still used variable-time BigInteger multiply/mod). `split/CtExp.java` is a fixed-window (4-bit) Montgomery exponentiation over 32-bit limbs in `long[]` (Java has no unsigned 64-bit mul-high, so 32-bit limbs keep every product in one word); window table read by scanning all 16 entries under a mask; exponent padded to max(bitlen(mod), bitlen(exp)). BigInteger is used only for PUBLIC values (modulus, n0, R mod n, R^2 mod n, base reduction), fenced by PUBLIC-BEGIN/END markers which `CtExpTest` uses to scan the rest of the file for modPow/multiply/mod/testBit/etc. The dudect timing test is a JUnit tag (`dudect`) excluded from `test` and run by its own Gradle task `./gradlew dudect`, because a statistical timing result is void if anything overlaps it. Not bumped: 0.54.0 is untagged.

## 2026-10-29 — go: constant-time partner half-signature, ported from the issuer ladder (R27)

**Context.** R27 (owner, 2026-10-26): every half-signing implementation uses a hand-written constant-time modular exponentiation; `math/big.Exp` is not used on a secret. `sdk/go/cosign.go` `ladderExp` iterated a fixed bit count but indexed `pair[b]` by the secret bit and used big.Int Mul/Mod, so it was not constant-time (its own comment conceded it).

**Decision.** Port the issuer's `splitsig.Ladder` into the sdk/go core as `ctExp` (`go/ctexp.go`): 4-bit fixed window, Montgomery CIOS over uint64 limbs (`bits.Mul64/Add64/Sub64`), masked final subtraction, branchless full-table scan, exponent padded to max(bitlen(n), bitlen(exp)). Ported, not imported, so the module stays zero-dependency. Not base-blinded (a blind is valid only for the full private exponent). Public values (R, R^2, the final verify s^e) still use math/big. Go gives no hard constant-time guarantee, so the empirical check is a `dudect`-tagged test (fixed low-weight exponent vs random, Welch t over several crops, with a leaky square-and-multiply as a positive control) run as its own CI step; a structural AST test pins that `ladderExp` is gone and no `Exp`/`Bit`/secret-indexed table is in the secret path.

**Trade-offs.** Faster than before (52.6 -> 13.1 ms at 2048 bits), because limb arithmetic beats allocating big.Int per step. Timing on a shared CI runner can be noisy; the limit is |t| < 10 (knobs DUDECT_N, DUDECT_T) with the leaky control proving the harness is not blind.

## 2026-10-29 — Service-account OTP pairing is one call to /auth/token: dedicated method, required tenant_id (owner ruling Q3)

**Decision.** A service account pairs by OTP through a DEDICATED method, not an option on the people `OTPLogin`: go `Auth.ServiceAccountOTPLogin(ctx, ServiceAccountOTPLoginRequest{Identifier, Presented, TenantID}) (*MintResult, error)`, ts `auth.serviceAccountOtpLogin`, java `auth().serviceAccountOtpLogin(ServiceAccountOtpLoginRequest)`. It makes ONE call to `/auth/token` (`/auth/token/partial` on a split realm, finished locally) with `grant_type=otp` and a REQUIRED `tenant_id`, and returns the mint result (access + refresh token).

**Why.** Owner ruling Q3 (2026-10-29): bots leave `/auth/login`, which stays people-only. The people path returns a `Session` (user, tenants, derived-claims re-mint), the bot path returns a mint result; two return types and a required-vs-optional tenant make one method with a flag a trap. A dedicated name also lets the type system carry "tenant required". The SDK refuses an empty tenant before the request, as `bad_request` with `details.server_code = missing_tenant_id` (no new error code: the taxonomy is parity-checked in three languages and the issuer's own 400 carries the same server code).

**Dispatcher call, reversible:** the name and shape were chosen by the builder, not the owner.

**Versions.** Not bumped: go `0.70.0`, ts `0.58.0`, java `0.54.0` are all untagged (the add-on modules pin go `v0.70.0`), so the change ships in them. Spec: SPEC X.4b. Also: verify-go-release.yml now triggers on `go/secrets/gsm/v*` and `go/secrets/redis/v*`; SPEC 14.13 pins the Redis `:public` JSON.

## 2026-10-29 — Go share-source add-ons (GSM, Redis) as separate modules; tag-hygiene add-on forms

Decision: the Go share-source add-ons ship as their own modules `go/secrets/gsm` and `go/secrets/redis` (tags `go/secrets/gsm/vX`, `go/secrets/redis/vX`, R35/R95), each depending only on the core and defining a small injectable client interface (GSM: AccessLatest/AddVersion; Redis: Get/Set/Publish/Persistent). They import no cloud or Redis library, so they add no dependency and their tests need no GCP, Redis, container or host port; a partner satisfies the interface with a few lines over their client.

Why: SPEC 14.13 asks for an injectable client "so tests use a fake". Keeping the vendor client out of the module also keeps the dependency graph of a partner who uses only one add-on minimal.

Choices a reader must not re-litigate without the spec: (1) the envelope v1 helpers are restated in each add-on (the core keeps them unexported and the brief forbids touching core); a test opens a core file-store envelope with the add-on and the reverse, pinning the format. (2) GSM's KEK is optional (Secret Manager encrypts at rest), but a plaintext-configured source REFUSES an envelope instead of parsing it as an empty bundle (found red in the first run). (3) GSM's version is Secret Manager's version id, so its envelope omits `ver`; Redis carries `ver` in the envelope. (4) Redis requires a KEK list (first writes, any reads) and refuses a server with no persistence (R39(2)); write order is bundle, public, version LAST, then publish, so a watcher that sees a new version finds the new bundle. (5) The content of `realmid:share:<realm>:public` is NOT specified in SPEC 14.13; it is built as plain JSON `{realm, keys:[{kid,n,e}], previous}` [proposed, to be pinned in the spec].

tag-hygiene: `module-of <tag>` resolves go/vX and the two add-on forms to their module path (anything else exits 2), `go-immutable` uses it, and `unreleased-go` excludes `go/secrets` from its diff, since Go leaves nested modules out of the core zip. The verify-go-release workflow still triggers only on `go/v*`; add-on tags need `go/secrets/**` there (not done: workflow file not owned by this unit).

ts and java add-ons are NOT built: there is no precedent for an optional second package in `ts/` or `java/`; the packaging choice was returned to the dispatcher.

## 2026-10-29 — Base-trust secret is JWKS-only with per-key trust_until; error reference gains split_realm_rotation_is_a_ceremony

- **Decision (owner C5#6, option B):** SPEC §14.4 pins the base-trust secret as a standard JWKS object only; a bare array is refused. Each key may carry an optional RFC 3339 `trust_until`; past it the key is not trusted; absent means no expiry.
- **Malformed `trust_until`:** the parser refuses the whole secret (fail closed). SPEC has no existing rule for malformed key entries, so this one is new, chosen because skipping one key silently could hide a typo that leaves a retired key trusted.
- **Why:** one wire form every JWKS library reads, and a retired base key stops counting on a stated date without a second secret write. Dormant until the base realm splits.
- **Error reference:** added the missing row `split_realm_rotation_is_a_ceremony` (issuer test `TestEveryEmittedErrorCodeIsDocumented` failed on it) and reworded `rotation_lease_held` for the C5#1 ticket rule. Docs only; SPEC has no separate version number to bump (§14 stays "unreleased").

## 2026-10-28 — CI policy P3/P6: tests before publish, no lint skip

Fleet CI trigger policy (owner-approved 2026-10-28), preconditions P3 and P6. No trigger was removed or narrowed.

P3: `ci.yml` gained `workflow_call` with a `scope` input (comma list of job names; empty = all, so push/PR behaviour is unchanged). `publish-npm.yml` (taxonomy,go,ts,web), `publish-maven.yml` (java) and `verify-go-release.yml` (taxonomy,go) each gained a `tests` job calling ci.yml, and their publish/verify job `needs: tests`. Why: a red suite was first noticed by an immutable publish. Tests stay defined once, as in cli's release.yml/tests.yml. `changelogs` is excluded from the publisher scopes. Caveat: a `go/v*` tag is already served by the proxy when verify-go-release runs, so there the tests report rather than prevent.

P6: `scripts/preflight-check.sh` now FAILS (even under PREFLIGHT_ALLOW_SKIP=1) when actionlint or shellcheck is absent, instead of a skip; the skip let 5 reds through. The ts/web/mcp node_modules skips are unchanged (outside this item).

## 2026-10-27 — W0b D7: SDK docs aligned to R60-R76 (escort form, one release, actor model, CI rotation via RI BFF)

**Problem.** The W0 docs (SPEC 14, partner guide 6.8/6.9, integration guide) described a two-release
plan (release A with a `Deprecation` header, release B removing `access_token`), bare user-token
bearers, owner-JWT-as-bearer examples, a direct integration mint, and partner-realm
`platform_mgmt_api` rotation. Rulings R60-R76 (plan v3, owner 2026-10-27) replaced all of that.

**Decision.** Docs-only pass (W0b, unit D7), no code. (1) ONE release, no `Deprecation`, no release
B (R62; supersedes R52); no SDK fallback to `/auth/login` (R71). (2) Escort form everywhere (R60):
platform token always in `Authorization`, person/key/SA/pass in `X-User-Token`; user-bearer SDK modes
documented as REMOVED (`### Breaking`). (3) Login, MFA verify, recovery and invite-accept return
refresh + user + tenants, never `access_token`; bot grants on `/auth/login` are `400
login_grant_removed`. (4) Actor model (R61, R64-R68): the no-actor front-door list, `403
actor_required` with typed `ErrActorRequired` (Go; ts/java names fixed by R86, see the 2026-10-28 note below), `401 platform_bearer_required`; administration is
people-only and a permission check (R65). (5) Create-org seats its first owner with no actor
(R67.1). (6) Integration handler forwards the pass in `X-User-Token` with the target platform token
(R67.2); base realm is no target (R68.2). (7) Partner guide 6.4.1: CI key rotation goes through the
RealmID BFF as a base-realm `platform_mgmt_api` identity (R63, R66, R72; plan 4 I8).

**Tradeoffs / open.** Symbol names for ts/java `ErrActorRequired` and the source-side pass mint were
unchosen and marked [inferred]. **RESOLVED for the error names, 2026-10-28 (owner ruling R86):** Go
`ErrActorRequired` + `ErrCodeActorRequired` + `IsActorRequired`; ts `ActorRequiredError` +
`isActorRequired`; java `ActorRequiredException` + `RealmException.isActorRequired`; the decoder maps the
server code to the same typed error as the local refusal; the stem + idiomatic-suffix rule is in SPEC §3.1.
The source-side pass mint name is still open. Whether a platform may hold two valid `rk_live_` keys during the
handover is unverified (plan 4 I8). `sdk/llms.txt` named in the brief does not exist in this repo.

## 2026-10-27 — Split-signing docs: R53-R58 applied to SPEC 14, partner guide and error reference

**Context.** The W0 critic (findings 1, 2a, 5, 8) found the split-signing docs missing R53, asserting
an unanswered refresh-token question, contradicting swagger on `platform_api_key` at `/auth/login`,
and the error reference lacking every code swagger 0.65.0 introduced. The owner then ruled R53-R58.

**Decision.** SPEC §14.1 and guide §6.8/§6.9 now say: a WIF exchange that yields a PLATFORM token
is served by `/auth/token` on every realm and refused by `/partial` (R53; today every WIF exchange
yields a platform token); `/partial` takes the same claim inputs as `/auth/token` and the install
pass mint carries `source_org_id` (R54); a `user_api_key` sign-in returns an access token only
(R58, supersedes ADR-089's user-key carve-out; current code still returns a refresh token); key
sessions of every kind are refused the never-via-key operations (R55); a platform token keeps
service-account management and an API key never has it (R56); SAs have no API keys (R57).
`platform_api_key` on `/auth/login` is not a 409 on a split realm (R49). `docs/error-reference.md`
gains one section with 23 codes from swagger 0.65.0, each marked "added in spec 0.65.0
(unreleased)".

**Consequences.** `cli/cmd/realm-id/ERROR_REFERENCE_CONTRACT` pins a sha256 of the vendored copy:
after this sdk commit lands, run `cli/scripts/revendor-error-reference.sh <sdk commit sha>`.
Swagger itself (R53 text, findings 3, 4, 6) is outside this change. `login_grant_removed` is left
out of the reference because swagger 0.65.0 says it is not in this spec version.

## 2026-10-27 — Split signing and login to token: spec section 14 and partner guide 6.8/6.9 (R44-R52)

Problem: the SDKs have login return a token and no way to hold half a signing key. Owner rulings R44-R52 (2026-10-27) stage a move to login-then-token and an opt-in 2-of-2 split signing for a realm's access tokens.

Decision: SPEC.md gains an additive section 14 and the partner guide gains 6.8 (split signing, the handler mount) and 6.9 (login to token migration). SPEC.md has no version of its own, so the section carries a date, an UNRELEASED mark and SPEC14_* test tags; no existing clause was rewritten. Docs are written to the rulings: the handler finishes the signature on a split target and relays on a full one (R50); the platform-token key is never split (R49); release B has no flag and follows a partner on the new SDK (R52).

Honesty stated in the docs: the base realm's protection is small (R46); RealmID cannot prove a destroyed key is gone from its backups (Q5); a partner with no alert finds out from its users (R37, with an example alert); the rotating process briefly holds the whole new key (R5).

Trade-offs: SDK symbol names, the Deprecation header value and metric label values are not fixed until the SDKs are built, so the docs mark them proposed. There is no sdk/llms.txt: the website generates llms.txt from the vendored guide, so the website's re-vendor step carries these docs.

## 2026-10-26 — 2026-10-26 (workload login) — a replayed assertion (409 assertion_replayed) is retried with a fresh credential, in go/ts/java

**Problem.** `logs.crash_loop` on the BFF (2026-10-20, 10-21, 10-26): `platform credential rejected at startup: ... 401 assertion already used`. On 10-26 two autoscaled instances exchanged their GCP workload ID token 73 ms apart; the issuer's one-time-use gate (a jti-less Google token is keyed on sha256 of the raw token) refused the second, and the BFF treats any boot-time 401 as definitive and exits.

**Probe evidence (2026-10-26, throwaway Cloud Run job, 2 parallel instances x 155 fetches, 310/310 rows).** The GCP metadata server mints a token whose `iat` is the current second and which is DETERMINISTIC per (service account, audience, iat-second): every fetch in one second, from either instance, was byte-identical; every new second produced a new token (155 distinct over 155 s). So two instances starting in the same second hold the same token, and a re-fetch after >= 1 s is fresh and accepted.

**Owner rulings.** (1) The issuer's one-time-use rule stays (dropping replay protection for jti-less tokens was rejected). (2) A replayed assertion is answered `409 Conflict`, code `assertion_replayed`, in the usual envelope; all other federation rejections stay 401. (3) The SDKs (go, ts, java, parity) retry a WORKLOAD login answered 409 `assertion_replayed`: wait 1 s then 2 s, RE-FETCH the credential each time, 3 attempts in all, honouring the caller's cancellation; never for a static api-key, never for another status or code; exhausted retries return the last error unchanged.

**Decision.** SPEC section 4.0.1 gains the "Replayed-assertion retry" rule and section 3.1 the code; implemented in `go/platform_token.go` (injectable `sessionManager.sleep`), `ts/src/platform-token-manager.ts` (`sleep` option, `getToken({signal})`), `java/.../PlatformTokenManager.java` (`Sleeper`). The retry lives in the session manager's login, the one place that sees both the credential grant and the response, so it covers every caller.

**Trade-offs.** The retry is keyed on status AND code, so an issuer that has not shipped the 409 yet (still 401) behaves exactly as before. ts and java read only this one code from the login error envelope (their login path never parsed codes); widening that is a separate change. ts `getToken` accepts an `AbortSignal` but the SDK's HTTP client does not pass one yet, so ts cancellation is available to direct callers only. Go `const Version` bumped 0.69.0 -> 0.70.0 because `go/v0.69.0` is tagged and `tag-hygiene.sh unreleased-go` refuses a `go/` change under a tagged const; ts and java version files are left for the release.

## 2026-10-21 — `toolchain.node` is set to 20; the two Node 22 jobs are declared overrides

**Decision.** `.workflow-preflight.json` now pins `toolchain.node: "20"`, with
`toolchain_overrides` for `publish-npm.yml:publish` and `deploy-mcp.yml:deploy` at `"22"`. This
supersedes the 2026-10-20 note below that `toolchain.node` was deliberately unset.

- workflow-preflight is re-vendored at the canonical version carrying the owner's 2026-10-21
  ruling: a per-job override with a reason, and no repo-wide allow-list.
- 20 is the default because the ts and web test jobs run on it, and so does the laptop (v20.20.1).
  The 22 jobs are the exceptions. npm trusted publishing needs Node ≥ 22.14.0 (entry above), and
  wrangler 4.x needs Node 22.
- With the overrides removed, parity reports `PIN_DRIFT` for exactly those two jobs and nothing
  else, so the overrides are load-bearing. Node versions are now checked at all; before this,
  nothing compared them.

## 2026-10-20 — Fleet par: todo-hygiene + workflow-preflight vendored and wired

Brought the repo to fleet par on workflow tooling (owner brief 2026-10-20).

- Vendored todo-hygiene (`.todo-hygiene.json`: checkbox closure, flat TODO, no ranking) and workflow-preflight W1 (`.workflow-preflight.json`, lint + parity). Both are wired into `make check` (`scripts/preflight-check.sh`) and into existing CI jobs only: todo-hygiene in ci.yml `changelogs`, lint + parity in workflow-hygiene.yml `lint`.
- The `lint` job's raven-actions/actionlint (install-and-run, which workflow-preflight reports as DIVERGED) is replaced by a checksummed actionlint 1.7.12 tarball install plus `make workflow-lint`. The old hand-written canary step is gone: the vendored `lint` carries its own SC2086 canary.
- Parity proof for ci.yml jobs is marker-based: CI runs inline commands, not `make` targets, so by-construction does not apply. `preflight-check.sh` prints `::preflight-step::<job>` after a job's gates really ran, and its last gate runs `parity --gate-log`. A skipped job prints no marker, so a skip cannot pass parity. `java` is waived opt-in-slow (cold gradle needs network, `make check` allows none).
- Go pin in ci.yml and verify-go-release.yml went from `'1.27'` to `'1.27.2'`: parity requires the CI pin to equal the laptop's `go env GOVERSION`. The Go module is untouched. verify-go-release is a tag-time path, so that edit is unexercised until the next go/v tag.
- `toolchain.node` is deliberately unset: CI jobs use Node 20 (matches the laptop), publish-npm and deploy-mcp use Node 22 (wrangler 4.x), and the config can hold one value. Reported to devops as a tool limitation.
- scripts/preflight-parity.sh (CI command strings vs preflight-check.sh) is kept: it checks command text per step, workflow-preflight checks job coverage and pin drift.
- Nothing was added under go/.

## 2026-10-18 — Vendor the CLAUDE.md hygiene checker into CI (CM1-CM3)

**Problem.** This repo's CLAUDE.md loads into every umbrella session as a nested file, and the rule "current state only, no history" was prose that had failed twice in the umbrella. The umbrella's own CI never has this clone checked out, so the root scan cannot catch a change at this repo's PR.

**Decision.** Vendor the fleet checker (`scripts/claude_md_hygiene.py` + its test, stamped from claude-config skill `claude-md-hygiene`) with `.claude-md-hygiene.json` = `{"budgets": {"root": 12000, "nested": 12000}}` (nested budget on purpose: this CLAUDE.md is nested in the umbrella). A `claude-md-hygiene` job in `workflow-hygiene.yml` runs `--self-test` then the check on every push and PR; that workflow has no path filter, so a CLAUDE.md-only commit is seen. Owner approval 2026-10-18 ("do now"), requested by devops.

**Tradeoffs.** Never edit the vendored copy; change canonical and re-vendor. No waiver exists for the size check, so an over-budget file must be trimmed.

## 2026-10-18 — RealmError carries Retry-After (go RetryAfter, ts retryAfterSeconds, java getRetryAfter; ADR-116 A8)

**Context.** The console's resend countdown needs the wait the issuer sends as `Retry-After` on `429 phone_otp_rate_limited` / `sign_in_ip_rate_limited` (issuer ADR-116 A8). The BFF is a thin SDK wrapper (ADR-050), but no SDK error carried response headers: SPEC §3 and `docs/error-reference.md` claimed `details` held the wait, and no language read the header (verified in go; ts and java checked now too).

**Decision.** Every SDK error carries the parsed header on any non-2xx: go `RealmError.RetryAfter time.Duration` (0 = no hint), ts `retryAfterSeconds?: number`, java `RealmException.getRetryAfter()` → `Optional<Duration>`. Parse rule, identical in all three: delta-seconds greater than zero; else an HTTP-date, taken as the wait from now; anything else, a non-positive value or a past date is "no hint". HTTP-date is included because each stdlib parses it at no cost. Not copied into `details`: a typed field cannot collide with a server sibling key.

**Rejected.** The BFF bypassing the SDK for one route to read the header itself: ADR-050 makes the BFF a thin SDK wrapper, and partners need the value too. Putting it in `details` (what the docs claimed): mixes a transport header into server-envelope siblings and is untyped.

**Not done.** No version bump (go `0.69.0` is already unreleased) and no tag. SPEC §3 and §X.4a updated; the stale "does not surface" notes and the TODO item are closed.

## 2026-10-18 — 2026-10-18 — sendLoginCode in go/ts/java; method_not_enabled registered (ADR-116)

**Context.** Issuer ADR-116 adds `POST /auth/otp/send-login` (spec `0.61.0`, not yet released) so a partner can send a sign-in code to someone who is not signed in. SPEC §X.4a, §3.1, §6.5 were written first; this entry is the SDK half in go, ts and java.

**Decisions.**
- `sendLoginCode` decodes the BARE 202 body `{"sent_if_registered": true}`. The issuer handler returns `raw(...)`, not GoFr's `{"data":...}` wrapper (ADR-116 appendix), so no `gofrData` unwrap and no `data` lookup.
- `X-On-Behalf-Of-IP` is set only when the field is non-empty, the same way the existing MFA and session lanes set it; the SDK does NOT validate the address, the issuer answers `400 invalid_on_behalf_of_ip`.
- `method_not_enabled` is REGISTERED in all three SDKs (owner ruling 2026-10-18, ADR-116 Q1), reversing SPEC §3.1's "never register an already-shipped code" for this one code. The effect is a behaviour change on the ADR-094 domain-SSO routes: the code moves from `details.server_code` to `.code`. There was no explicit "copy list" to edit: the copy into `server_code` happens for any code the registry does not know, so registering the code is the whole change. Called out as a behaviour change in each CHANGELOG.
- `delivery_unavailable` stays unregistered; `IsDeliveryUnavailable` checks `.code` OR `details.server_code` so it keeps working if the code is registered later.
- `PhoneOTPConfig.SignInPerIPPerHour` is a plain int in Go/Java (0 = issuer did not send it) and optional in ts; the typed view is NOT made nil/empty when only that key is missing, so an older issuer keeps its existing view.

**Not done.** No version bump and no tag (release step). Not run against a live issuer: the route is not built, so sdk-e2e is out of this unit.

## 2026-10-14 — unreleased-go: a clone with no go/ tags fails loudly instead of passing

`tag-hygiene.sh unreleased-go` no longer treats "no `go/v<version>` tag in this clone" as "nothing released". Owner/coordinator ruling 2026-10-14, after the finding that the local gate already fails on a COMMITTED go/ change.

- **Symptom/gap.** A clone without tags (shallow or `--no-tags`) printed "OK ... no tag yet" for a version that is released, which silently disabled the gate locally. CI was not affected (`fetch-depth: 0`).
- **Fix.** When the version's tag is missing, fetch tags once (`git fetch --tags --quiet origin`). If the clone still holds no `go/v*` tag at all, ask the remote (`git ls-remote --tags origin 'go/v*'`): tags there, or an unreachable remote, is exit 2 "could not compare"; "no tag yet" is printed only when the remote truly has none. A clone that holds older `go/` tags but not this version's is the normal bumped-not-yet-tagged state and still passes. The OK line now names the tag and sha it compared.
- **Not done, on purpose.** No working-tree diff: pre-push pushes commits, so the committed tree is the right input.
- **Tests.** `scripts/tag-hygiene.test.sh` (in `make self-test`) uses throwaway clones under `.scratch/` with a local-path origin (tags are shared across worktrees, so a worktree cannot isolate them). Red before the fix: the no-tags clone returned OK, and the unreachable-origin case returned rc 0. Green after.

## 2026-10-14 — mcp deploy workflow aligned to the website pattern; Node 22 Docker tooling

The docs MCP worker's deploy workflow (`.github/workflows/deploy-mcp.yml`, `workflow_dispatch` only) is aligned to Realm-ID/website's deploy pattern, per the owner rulings of 2026-10-14 (root `DECISIONS.md`) and the devops recommendation relayed the same day.

- **Shape.** Only SHA-pinned `actions/checkout` and `actions/setup-node`; Node 22; `npm ci && npm test` before deploy; `npx --yes wrangler@4.151.0 deploy` (the version in `mcp/package-lock.json`). Credentials come from the job env: `CLOUDFLARE_API_TOKEN` from `secrets`, `CLOUDFLARE_ACCOUNT_ID` from `vars`. A preflight step fails with an `::error::` naming the infrastructure repo's `mint-cloudflare-tokens` (profile `workers-deploy-realmid`) when either is unset.
- **Environment `production`.** The job declares `environment: production`, so the secret and variable live in a GitHub Environment restricted to `main` (devops recommendation). That environment does not exist yet and was NOT created from here; it is step 1 of the README's remaining steps.
- **Post-deploy proof, by content.** `mcp/scripts/verify-deployed.mjs` asserts that `GET /` names `$GITHUB_SHA` (the worker prints the commit its index was built from) and that a real `tools/list` returns all five tools. Tested with negative controls (wrong sha, missing tool), and exercised against a real `wrangler dev` in Docker. The workflow retries it 6 x 10 s only to absorb first-deploy custom-domain propagation.
- **Local tooling.** `make mcp-test` and `make mcp-dev` run in `node:22` via `docker run --rm --init`, no host port, `node_modules` in a named volume so linux binaries never overwrite the host's. No Traefik route: it would need a compose file, mkcert and an `/etc/hosts` entry for a local-only dev tool; reach the dev server with `docker exec`. `mcp/package.json` gets `engines.node >=22` and `mcp/.nvmrc`.
- **Not done, on purpose.** No deploy, no token, no environment creation, no `wrangler login`.

## 2026-10-14 — ts flaky SPEC10_1_4a test: the winner of a concurrent refresh is not the first caller

**Symptom.** `SPEC10_1_4a body mode: loser's 503 carries refresh_token` failed once under `make check` (`200 !== 503` on the loser) and passed on rerun. Looped: 16 failures in 200 runs at 4-way parallel (8%); 5 in 100 sequential; 1 in 40 sequential.

**Root cause.** A TEST bug, not an SDK bug. The test fires two concurrent refreshes (acme, globex) and assumed the first array slot is the lock winner. In `handleRefresh` each request first awaits `lockKey()` (`crypto.subtle.digest`, completed off-thread), so which request takes the single-flight lock is undefined. When globex won, the acme slot held the 503 and the globex slot the 200, so `l.statusCode === 503` failed. The single-flight logic behaved correctly in the failing run (one issuer call, loser handed the rotated token). The sibling test `#47 ... #48` had the same positional assumption (and its retry tenant) and would flake the same way.

**Why it wasn't caught.** The race window is tiny and only bites when the digest completions arrive out of order, typically under load (`make check` runs other suites concurrently).

**Fix.** Both tests pick winner and loser by outcome (200 vs 503) and retry as the loser's tenant. No retries, no timeouts. After: 0 of 200 at 4-way parallel; 0 of 80 whole-file runs.

**Prevention.** In concurrent-race tests never infer the winner from argument position; identify it by outcome. No SDK change, no release (ts source untouched).

## 2026-10-14 — FAQ: custom claims re-sent, refresh token on backend, authorize on scopes (F2-F4)

Added three entries to docs/migrating-to-realmid.md per owner rulings of 2026-10-14 (plan F2, F3, F4): custom claims must be re-sent on every refresh and tenant switch (with limits and reserved names), keep the refresh token on the backend and run one refresh per session at a time, and authorize on scopes not on "is a service" (no access-token claim marks a service account; use an own allowlisted claim for audit). F1 stays deferred. New claim ids custom-claims-limits and custom-claims-reserved-names are pinned by existing issuer tests; the F4 and "re-sent" statements carry no Claim line because no existing test pins them (absence of a service marker is not tested). The F2 entry says claims are not kept on /auth/token; the legacy login path does store session-bound claims (authsvc service.go mergeClaims), deprecated, deliberately not documented.

## 2026-10-14 — MFA enroll/confirm are self-only: SDK docs corrected, Go comment deferred

Issuer 705df35 makes `POST /tenants/{t}/users/{uid}/mfa/enroll` and `/confirm` self-only (owner ruling 2026-10-14: the response carries the TOTP secret and recovery codes, so nobody enrolls MFA for another user; an admin uses reset). The SDK wrappers keep their signatures; we corrected the ts/java doc comments, SPEC §4.8/§6.2 and the partner guide, saying "from the issuer release after v0.134.1". The Go doc comment is deliberately NOT written yet: editing `go/tenants.go` changes the module hash and `tag-hygiene.sh unreleased-go` would force a `const Version` bump for a comment; it is filed in `TODO.md` § Go SDK only to ride the next Go release. Trade-off: Go users see the old comment until then.

## 2026-10-14 — Partner guide: ADR-111 banner said NOT YET RELEASED after release

RCA: the partner guide still said an already-shipped feature was "NOT YET RELEASED".

- **Symptom.** `docs/partner-integration-guide.md` headed the ADR-111 password-reset section "NOT YET RELEASED" and "specified, not shipped" after issuer `v0.134.0` (spec 0.53.0) went live on 2026-10-13. The guide is public, so partners were told a live feature did not exist.
- **Root cause.** The status text was written on 2026-10-09 as a forward-looking banner ("targets v0.134.0") and nothing tied it to the release event. The release flow updates the root ledger and the issuer changelog, never this prose.
- **Why it wasn't caught.** No check compares a status phrase in a doc with a release. `check-doc-claims.py` anchors FAQ claims to source, not release-state banners.
- **Fix.** Heading and banner now say live since issuer `v0.134.0`, Go SDK from `v0.65.0`; ts / web-admin wrappers stated as not yet published (ledger: ts 0.54.0, web-admin 0.21.0). Swept the guide and migrating-to-realmid.md for other status claims: the 9.7 deferred list (xplatform not mounted in routes.go, still true), "configurable link address ... not built" (no changelog entry, still true), and the migrating doc (none) are current.
- **Prevention (proposed, not built).** A cheap check in `make check`: grep docs for `NOT YET RELEASED|specified, not shipped|designed, not built` and fail when the dated banner is older than N days (say 14) or when the versions it names exist as tags. Needs an owner call on N and on a fixed dated-banner format.

## 2026-10-14 — Error reference: 185 rows added for previously undocumented codes

docs/error-reference.md gained 185 rows (OTP, API keys, identity providers, domains, memberships and ownership, contact review, credentials and realm config, scopes and imports, roles and service accounts, integration registry, organization creation, custom claims and product roles, sign-in sources, workload identity federation, platform-token and authorization codes). The claude-plugin copy was re-synced with sync-references.py.

Why: the issuer's docclaims ratchet listed 205 emitted error codes with no row. Each row was written after reading the emitting code in the issuer; 20 codes that only a base-realm-gated route can emit stay out of this partner doc (recorded in the issuer's ratchet as `internal:` with the proof of the gate). The doc names no private links, partner names or staging details.

Gate note: sdk make check failed once on a ts unit test (SPEC10_1_4a body mode) and passed on the next run with no change in between; treated as flaky, not investigated.

## 2026-10-14 — Docs MCP server: hosted Worker, stateless, docs-only

**What:** `mcp/` is a read-only MCP server for the partner docs, built as a Cloudflare Worker for
`mcp.realmid.dev`. Five tools: `search_docs`, `get_section`, `get_endpoint`, `get_claim`,
`explain_error`.

- **Why a Worker, and why no npm package** (`"private": true`): owner ruling Q6 (umbrella plan
  `2026-10-14-partner-integration-simpler.md` D5).
- **Why docs-only:** ADR-062 says CLI first; MCP is a thin docs layer. The only network call is an
  anonymous GET of the public served `openapi.json` (cached 10 min, stale copy on refresh failure).
  The private `swagger.yaml` is never vendored.
- **Transport:** the MCP TypeScript SDK's own stateless `createMcpHandler`. No Durable Objects, no
  sessions, no auth, because the content is public. Cloudflare's `agents`/`McpAgent` was rejected
  as heavier.
- **Content:** docs are bundled at build time (`scripts/build-index.mjs`), with no runtime fetch. The
  worker reports the sdk commit it was built from (`realmid://about`, `GET /`, `source` in tool
  output).
- **Deploy:** manual `workflow_dispatch` only (`.github/workflows/deploy-mcp.yml`), needing a
  `CLOUDFLARE_API_TOKEN` secret that does not exist yet. Not deployed.
- **Gate:** `npm test` runs in `scripts/preflight-check.sh` (repo-local, not in `ci.yml`).
- **Traps:** wrangler 4.151 needs Node >= 22 for `dev`/deploy (`npm test` works on 20); vitest is
  pinned to ^3.2.4 because npm 10 crashed with vitest 5.

## 2026-10-14 — error-reference: sign-in/token/escort codes, coverage test, login tenant_id rule

`docs/error-reference.md` gained a "Sign-in, token and escort codes" table (46 rows) covering the
codes the issuer puts on `/auth/*` and the escort headers, each re-read against the handler that
emits it. It was written because the issuer now has a test (`internal/docclaims`, a vendored copy
of this file plus a pin) that parses its HTTP layer for every error code and fails when one has no
row here. At the time of writing 273 distinct codes were emitted and 39 documented; this pass closes
46 rows. The remaining ones (admin and console surfaces: roles, domains, tenants, identity
providers, user import, contact drift, OTP, user API keys) sit on a shrinking list in the issuer,
not guessed at. Rows are added only when the emitting code path was read.

Also: the FAQ's Google sign-in answer now says what the code does. Login never refuses for lacking
`tenant_id`; it only matters when a client id is registered for a single organisation (that client
id is accepted only with that organisation's `tenant_id`, else `invalid_audience`). `claims.yaml`
gained one unit pin each for `same-provider-uid-two-orgs` and `scope-passthrough-uncapped`.

RCA (FAQ vs swagger on tenant_id at login).
- Symptom: the FAQ said login never needs `tenant_id`; the issuer's swagger said it "is required on
  tenant-scoped origins".
- Root cause: the swagger prose described ADR-046's original design and was never revised when
  realm-scoped client ids made `tenant_id` optional (issuer v0.27.2). The code was right, the prose
  stale.
- Why it wasn't caught: the pin only asserted `tenant_id` is absent from the schema's `required`
  list, not what the prose or the audience rule said.
- Fix: swagger prose rewritten (issuer); the FAQ gains the one real exception; the pin now also
  asserts the audience rule and that the prose no longer says "required".
- Prevention: a claim's pin must exercise the behaviour, not just the schema.

## 2026-10-14 — Claude Code plugin for partners (claude-plugin/)

**Decision:** one plugin (`realmid`) with one skill, `realmid-integration`. Its rules are limited
to what `docs/migrating-to-realmid.md` states, and each cites a public GitHub anchor.

- Reference files are GENERATED copies of the FAQ and `docs/error-reference.md`, written by
  `claude-plugin/scripts/sync-references.py`, which rewrites relative links to GitHub URLs.
  `make check` runs it with `--check` and fails on a stale copy or on 0 files compared.
- The marketplace manifest sits at the repo root, `.claude-plugin/marketplace.json`, with source
  `./claude-plugin`. Marketplace and plugin are both named `realmid`, so the install is
  `/plugin marketplace add Realm-ID/sdk` then `/plugin install realmid@realmid`.
- Gate wiring: in `scripts/preflight-check.sh` as a repo-local (non-CI) gate, following the
  contract-parity precedent. Adding it to `ci.yml` would also need `scripts/preflight-parity.sh`.

**Why:** a partner's own Claude Code session follows the FAQ's rules without us writing a second
copy of them. It is deliberately separate from the internal RealmID-side support skill.

**Trade-off:** the plugin ships offline copies, so a partner's copy ages until they update the
plugin. Plugin version 0.1.0, bumped by hand.

## 2026-10-14 — RCA (2026-10-14) — guide section 3 and 9 contradicted the issuer; doc-claims check added

RCA for three doc bugs in `docs/partner-integration-guide.md`, found by the author of the partner FAQ (D1) and fixed against the issuer code.

- Symptom: section 3 said `azp` is "the login origin ... don't gate on it" and `jti` is the "Session ID" (no `sid` row); section 9 sent partners to the private `ritest` repo ("ask us").
- Root cause: `azp` is `apikey:<fingerprint>` for a BFF-brokered login and the origin only for a direct one (`issuer/internal/authsvc/service.go`, mintAccessTokenWithBroker); ADR-109 D3 made `jti` a fresh id per token and moved the session id to `sid`, but the table was written before ADR-041 and ADR-109 and never revisited. Section 9 predates the move of this guide into the public repo, where the repo it names is unreadable.
- Why it wasn't caught: nothing ties a claims table to the mint code; `TestADR109B_JTIUniquePerToken_SidStable` pins the code but no test or check reads the guide.
- Fix: azp row states both cases; `sid` row added; `jti` row says per-token; section 9 describes the public path (local stack, user API key for CI) instead of ritest. The FAQ's discovery sentence also said "nothing more" while the document carries static capability lists; reworded.
- Prevention: `docs/claims.yaml` + `scripts/check-doc-claims.py` bind each FAQ rule (aud, azp, jti/sid-adjacent TTL and reuse rules) to a named issuer test that the issuer's `internal/docclaims` test proves exists. The guide table itself is still prose; the azp and aud rows are now pinned through their claims.

## 2026-10-14 — 2026-10-14 (docs) — Migrating to RealmID FAQ: public-only sources, claim ids per hard rule

**Context.** On 2026-10-14 a partner asked about 26 questions over three messages while planning a later move onto RealmID (what RealmID owns, tokens, which id to store, who holds roles, CI sign-in). Every answer had to come from the PRIVATE issuer repo (ADRs and code) because the public docs did not cover the migration shape, and two first answers were wrong until checked against the code (Google sign-in is `POST /auth/login`, not `/auth/token`; org creation does accept a caller-supplied `id`).

**Decision.** Add `docs/migrating-to-realmid.md`, a FAQ in plain words with an example per answer, for a partner or the partner's AI agent. Questions answered: what RealmID owns and does not (no SCIM, no ID token or redirect login, no erase of a person), flat orgs, `sub` is per membership and keys are `(tenant_id, sub)`, bring-your-own user and org UUIDs and UUIDv5 from a slug, bulk import, one Google account in several orgs, the RealmID role vs partner `scope` / `product_roles` split and their bounds, who owns an org and how it transfers, `aud` per realm and `azp` per BFF key, 15-minute access token and refresh rotation, Google sign-in via `POST /auth/login` `provider_token`, CI tokens via `user_api_key`, and the anti-patterns.

**Rule: public sources only.** Every answer links to a public section (`partner-integration-guide.md`, `SPEC.md`, `error-reference.md` or the served OpenAPI spec). The page never links into `issuer/` (private) and never cites an ADR file path; an ADR number may appear in passing. It names no partner or customer. It says nothing about a staging environment (on hold, owner 2026-10-14); the testing entry describes only what exists today.

**How claims were checked.** Each capability was re-read against `issuer/docs/swagger.yaml` and issuer code on 2026-10-14, not copied from the consultation. Hard rules carry a `Claim: <kebab-id>` line under the answer so a later workstream can pin each one to a test by heading anchor. Where the code differs from `partner-integration-guide.md` (`azp`, `jti`), the FAQ states the code and the guide was left unchanged on purpose; the owner decides when to reconcile it.

**Tradeoff.** A second place states some facts the partner guide also states (the guide is not reconciled, see `docs/INDEX.md`). Accepted: the FAQ is organised by the question a migrating partner asks, and links back for depth rather than copying it.

## 2026-10-12 (Go v0.66.0, ADR-104 R-d) — typed user_suspended / escort_suspended, relayed without session teardown

**Context.** Issuer ADR-104 R-d (owner, 2026-10-12) makes the issuer answer `403 user_suspended` (the token's subject row in that org is suspended/deactivated) and `403 escort_suspended` (the BFF's /auth/* escort account is disabled). The Go SDK had neither code, so both flattened to generic `forbidden`.

**Owner rulings (2026-10-12).** R1: Go v0.66.0 (first written as v0.65.1) adds `ErrCodeUserSuspended`, `ErrCodeEscortSuspended`, knownCodes entries and `IsUserSuspended`/`IsEscortSuspended`. R2: the BFF middleware relays both with the real code and NEVER tears the session down (no cookie clear, no SessionStore write), because a session spans orgs: someone suspended in org B may be active in org A. `user_suspended` reaches the SPA as 403; `escort_suspended` as 503 so it reads as a service problem. `tokenLevelErr` must not treat either as token-level. R3: ts/java stay held; both codes are registered in their source only so `taxonomy-parity.py` passes.

**Decision / how.** `respondAuthFail` (shared by refresh, login, MFA verify, MFA recovery) and `ProxyStatus` both go through one helper, `relayStatus`, which maps escort_suspended to 503. `respondAuthFail` already never touched cookie or store; tests pin that per route. Fake issuer bodies use the issuer's real flat shape `{"error":"...","code":"..."}` (apiErr.Response()).

**Tradeoff.** The SPA cannot tell an upstream 503 outage from `escort_suspended` by status alone; it can by code. Accepted by the owner for the service-problem reading.

**Amendment, same day (owner, after critic review) — this ships as go v0.66.0, NOT v0.65.1.** Registering `user_suspended` is BREAKING: since issuer `8c1c216` callers got `Code=forbidden` + `Details["server_code"]="user_suspended"` (the middleware echoed `server_code` top-level), and SPEC §3.1 requires a **Breaking** changelog line when an existing code is registered. `const Version` is 0.66.0; CHANGELOG says "branch on both during migration"; ts gets the same Breaking line (held). Further fixes in the same release: (1) `asRealmError` returns the error itself or the `*RealmError` sitting at the FIRST level of a `*LoginMintError` (a type check, NOT `errors.As`), because a post-login / post-MFA mint refusal wrapped in `*LoginMintError` was flattened to 401 `server_error`. The unwrap is one level only on purpose: `errors.As` would dig through `*IdentityResolvedError` / `*ScopesError` / `*ProductRolesError` into a `%w`-wrapped SDK error a partner hook returned and leak that hook's code, status and Details to the SPA (`identity_resolved.go`). Side effect, accepted: an SDK-made first-level error (network, decode) during the login mint now answers its own code; (2) the real wire shape is GoFr's NESTED `{"error":{"code","error","message"}}` (SPEC §3.1; issuer integration `parseEnvelope`), so the earlier "flat" fakes and the "flat" wording in this entry were wrong; flat survives as one legacy-tolerance test; (3) MFA verify/recovery keep the person's session alive when the tenant mint is refused: with a PRIOR session (`lockKey != ""`) the ROTATED refresh token goes to the cookie (body mode: into the error body) whatever refused the mint, issuer or partner hook, otherwise the next refresh presents the spent token and trips ADR-109 D6 reuse detection and revokes every org; on a FIRST login nothing is written. **Owner ruling 2026-10-12** (reconciling `identity_resolved.go`'s "no cookie is written" with the v0.64.2 RCA above, and ending the timing dependence where the 5 s mfa-verify outcome store handed the token out but the cookie refused it): what the SPA is TOLD is separate from what the browser KEEPS, so a hook refusal is still `server_error` while the session survives and only that org is refused; (4) `OnAuthFailure` sees the relayed status. The issuer also sends 401 `user_suspended` on the user-API-key exchange; it is relayed as sent. `tokenLevelErr` is only consulted on the refresh-token (`/auth/token`) outcome path, and a 401 there is already token-level and subject-wide rather than shape-specific, so no change was made; judged not ambiguous.

## 2026-10-12 (Go v0.65.0, ADR-104 R-e) — whole-identity revokes feed the SessionStore through Logout's helper

**Problem.** Change at sign-in and reset-link consume end every session of the person in the realm, but a partner verifying tokens locally kept accepting those sessions' access tokens until expiry.

**Decision (owner ruling R-e, 2026-10-12).** The issuer returns `revoked_sids` (logout's shape); the Go wrappers write each into the SessionStore via `AuthClient.revokeLocally`, extracted from `Logout` so there is one copy of the policy, including its error handling (a store write error is logged, never returned). Absent / `[]` / non-list is a no-op. `ConsumePasswordReset` now returns `(*PasswordResetConsumed, error)`: the only way to expose `RevokedSIDs`, and v0.65.0 is unreleased. ts/java stay held (`TODO.md`). The third call, `PUT /me/password`, is `MeClient.SetPassword` (owner ruling: build it in v0.65.0); it sits on `realm.Me` with `MeAuth` rather than `AuthClient`, because every other `/me/*` wrapper takes that lane option.

### RCA (2026-10-12) — the R-e decoders read top-level fields; the issuer wraps these routes in `{"data":{...}}`

- **Symptom.** Against the real issuer `MeClient.SetPassword` and `ConsumePasswordReset` returned an empty `RevokedSIDs` and wrote nothing to the SessionStore; `PasswordSet.Status`, `PasswordResetSent` and `PasswordResetInspection` (`ExpiresAt`) came back zero.
- **Root cause.** The issuer handlers for `PUT /me/password` and the ADR-111 reset routes (send, inspect, consume) return plain maps (`credentials.go:172`, `password_reset.go:88,111,148`), which GoFr wraps as `{"data":{...}}`. Only handlers returning `raw(...)` (logout, login) go out bare. The SDK decoded top-level. Shipped unreleased in `5244b3f` / `3214e8b` / `27dcbda`; never tagged.
- **Why it wasn't caught.** The SDK's fake issuers answered with the bare shape the SDK expected, so tests proved the decoder against itself, not the wire.
- **Fix.** One generic `gofrData[T]` envelope type decodes every wrapped route; fakes now answer with the real envelope; a test proves a bare top-level `revoked_sids` on a wrapped route is not consumed. The issuer wire does not change (`/me/password` has shipped since issuer v0.116.0).
- **Prevention.** Before writing a decoder, read the issuer handler's `return` (`raw(...)` = bare, plain map = `data`-wrapped) and build the fake from that. Recorded as a trap in `CLAUDE.md`.

## 2026-10-06 (test hygiene) — release-check.test.sh keeps its fixtures in .scratch and scrubs hook-inherited git env

**Problem.** `scripts/release-check.test.sh` wrote its assertion output to a fixed
`/tmp/release-check-test.out`. That path is shared by every process on the box and pruned
by the OS, and two concurrent runs would read each other's output. Its git fixture dir
(`GITWORK`) came from a second `mktemp -d` that the `EXIT` trap never removed, so every run
leaked one. And the script runs from the pre-push hook (`make check`), so its `git init`
inherited the hook's `GIT_DIR`. On 2026-09-27, in another project, that exact shape re-initialised
the hooked repo as bare.

**Decision.** All fixtures go under one `mktemp -d "$REPO/.scratch/release-check-test.XXXXXX"`
that the existing trap removes. The script also runs `unset $(git rev-parse --local-env-vars)`
before the git fixture. Proven both ways: the suite passes, and a run with a poisoned
`GIT_DIR` passes and leaves the poisoned dir empty.

**Why now.** Found by the umbrella's repeat-work tooling sweep for host-`/tmp` writers (root
`DECISIONS.md` 2026-10-06). It was the only committed one.(DECISIONS-ARCHIVE.md#2026-06--session-limit-412-gate-collect-the-issuers-nested-error-siblings)

## 2026-10-03 (Go v0.64.2, OQ-7) — a direct MFA verify / recovery redeem opts into the refresh lock by taking the refresh token

**Problem.** Under issuer ADR-109 Issuer B, `MFAVerify` / `RedeemRecoveryCode` rotate the session's
refresh token; racing a refresh of the same session is a reuse and revokes it. The middleware
serialises them on a lock keyed on the refresh token; a direct `AuthClient` call carries only
`{ChallengeToken, Code, ...}`, which resolves to a session only inside the issuer, so it had no key
the refresh path also uses. Nobody live was exposed (our BFF holds its own Redis session lock;
A partner uses the middleware route).

**Options.** (a) optional `RefreshToken` on the requests, lock when set; (b) key on a session id, which
needs refresh re-keyed too; (c) export a lock helper callers must wrap around the call.

**Decision (owner ruling 2026-10-03): (a).** The protection sits at the call site and is the smallest
change to the refresh path every partner uses (untouched here: `lockForMFAVerify` now shares one
`acquireSessionLock` loop with the direct path). On success the direct path stores the same `mfa-verify`
outcome the middleware stores, so a waiting refresh adopts the rotated token. Lock failures are
`server_error` / 503 ("session store unavailable", "refresh in progress"), the same classes the
middleware answers.

**Tradeoff.** Opt-in: a caller who omits the field is unprotected, so the partner guide tells them to
pass it whenever a session exists. The middleware must never set it (the lock is not re-entrant: a set
field there would wait out the 15 s TTL); a test pins one acquire per middleware request. ts/java
parity filed in `TODO.md` under the held v0.63 work. The derived-claims AST guard forced the lock
wrapper to return only an error, so the session-returning lanes stay visible to it.

**Critic round (FIX-FIRST on b5dcf14), same day.** Five findings, all fixed in a follow-up commit.

- **Owner ruling "fix all": `AuthClient.Token` and the `TokenManager` refresh take the lock too.** The
  critic found the lock excluded only the middleware's refresh route; a partner refreshing through
  `AuthClient.Token` raced a direct MFA call unprotected. First answer was to document it and file OQ-8;
  the owner ruled to fix it. `Token` is now `tokenLockedOnce` (winner: load outcome, else mint, store,
  release; loser: wait and adopt) around an UNLOCKED inner `token`. Every caller that already holds the
  lock (the middleware's `mintRefresh`, the derived-claims re-mint, the post-login mint) calls the inner;
  tests count acquires (exactly 1) on the refresh route and on a direct verify. The outcome fingerprint
  is the WHOLE request under a `token\x00` prefix, deliberately disjoint from the middleware's: a
  middleware outcome is enriched with product roles and a plain `Token` result is not, so adopting
  across them would hand out a claim-blind (or over-claimed) token. A loser whose request differs
  RETRIES on the winner's rotated token (up to 3 hops) rather than returning the 503-with-token the HTTP
  route does, because a Go caller has no client to retry for it; the give-up error still carries the
  token. Cost: a refresh can now fail with 503 "refresh in progress" (3 s wait) or "session store
  unavailable", and every refresher needs a working SessionStore (already required).
- **Bound (finding 3), chosen: 10 s mint timeout, detached from the caller's cancellation** (the
  `mintRefresh` shape). Two ways to lose: cancel mid-flight (the issuer may have rotated and the token is
  lost, so the client's next call re-presents a spent one: a reuse and a revoked session), or let the work
  outlive the 15 s lock TTL (a second caller takes the lock while the first is still rotating: the same
  reuse). Neither is ruled out absolutely; detaching removes the first (a caller cancel can no longer
  strand a rotation) and the 10 s bound, under the TTL, removes the second except when the issuer
  itself takes longer than 10 s, in which case the call fails as a timeout. That residual window (a
  rotation completing at the issuer after our 10 s deadline) is the smaller one and is the one the
  middleware already accepts. The cost is that a direct caller's own ctx cancel no longer aborts an
  in-flight verify; it only stops the wait for the lock.
- **Ctx while waiting returns the ctx error** (not "session store unavailable"), the wait loop stops
  sleeping on `ctx.Done`, and it still fails closed: the issuer is never called.

**RCA — a mint failure after rotation stored no outcome (finding 1).**

- *Symptom.* A direct `MFAVerify{RefreshToken}` whose `OnIdentityResolved` hook failed returned a
  `*LoginMintError` carrying the valid rotated token; a refresh waiting on the lock got 503 with no
  cookie, the client re-presented the spent token, and Issuer B treated it as reuse: session revoked.
  The middleware MFA routes had the same hole.
- *Root cause.* The outcome was stored only on the success path (`out` non-nil). The issuer's rotation
  is complete before the derived-claims mint runs, so "the call errored" does not mean "nothing was
  rotated"; the error path discarded the one fact the waiter needed.
- *Why it wasn't caught.* The test fixture's `/auth/mfa/verify` mock returned no `tenant_id`, so
  `finishMFASession` never reached the mint and no test could produce a `LoginMintError` there. The
  middleware routes copied the same shape in 0.64.0.
- *Fix.* `rotatedRefreshToken(out, err)` reads the token from the result or from a `LoginMintError`'s
  session; the direct wrapper and both middleware routes store the `mfa-verify` outcome whenever it is
  non-empty, before releasing.
- *Prevention.* The fixture now has `mfaTenant`, tests cover the direct calls and both routes with a
  failing hook, and mutation M8 (drop the mint-failure token) goes red. Mutations M3 (release before
  store) and M4 (single try) went red after the ordering and wait-then-proceed tests were added.

**Critic round 2 (FIX-FIRST on b054567), same day, owner ruling "fix all" stands.**

- **`selfEnrollMfa` needs no lock (verdict, with evidence).** It sends the refresh token but the issuer
  does not rotate it there: `issuer/internal/authsvc/service.go:1846-1899` only looks the session up by
  refresh hash (`:1853`), via `issuer/internal/storage/pg/session.go:106-124`, a plain SELECT; the
  response (`selfEnrollResp`, `issuer/internal/httpapi/mfa_self.go`) carries no refresh token. A spent
  token there is `401 refresh_invalid`, not a reuse revoke (ADR-109 D6 is about rotations). It can fail
  transiently when it races a rotation; retry with the newest token. A test pins "takes no lock".
- **The give-up error is typed, not a `Details` entry.** A live refresh token in a generic map is
  printed by any `%+v` or JSON log of the error. `*RefreshSupersededError` unwraps to the `*RealmError`
  (so `IsCode` still works), keeps the token in an unexported field behind `RefreshToken()`, and
  redacts it from `Error()`, every fmt verb including `%#v`, and JSON. The `TokenManager` reads it via
  `errors.As`. Cost: callers must use the accessor instead of `Details`.

**RCA — a failed outcome READ was treated as "no outcome", so a spent token was re-presented.**

- *Symptom.* `Token(rt-old)`, then one store GET error inside the 5 s window: the issuer saw
  `[rt-old rt-old]`, a reuse, and under ADR-109 Issuer B the session was revoked. Same when the caller
  cancelled after taking the lock (the read ran on the caller's context). `handleRefresh` had the same
  hole since 0.63.0.
- *Root cause.* `loadOutcome` returned nil for both "nothing stored" and "the read failed", and its
  callers read nil as "I am the first": they minted. The one fact that mattered (a rotation may already
  have happened) was erased by the error handling.
- *Why it wasn't caught.* Every store fake returned reads successfully; no test made the GET fail, and
  none cancelled the context after the lock was taken.
- *Fix.* `loadOutcome` returns `(outcome, error)` and reads on a fresh bounded context. A read error on
  the winner path (Token, handleRefresh) is `503` "session store unavailable" and never mints; the
  loser path keeps polling (it never mints). Residual, stated honestly: if the OUTCOME STORE is down
  after a successful mint, the outcome cannot be recorded and a later holder of the spent token can
  still reach the issuer; the SDK logs it and cannot prevent it.
- *Prevention.* `getErrStore` and `ctxStore` fakes; tests for Token and the refresh route; mutations
  M18 (read error as miss) and M20 (read on the caller's ctx) go red.

**RCA — `MemorySessionStore` never evicted an expired outcome unless the same key was read again.**

- *Symptom.* 50 refreshes then +1h: 51 outcomes and 51 locks still held. Each outcome carries a live
  access and refresh token, so the BFF (which uses `NewMemorySessionStore()`) kept every token it ever
  rotated for the life of the process; 0.64.2's `Token` locking would have extended that to every
  `Token` caller.
- *Root cause.* Expiry was lazy and per key (`GetRefreshResult` deletes the entry it reads). A refresh
  token is used once, so its key is never read again.
- *Why it wasn't caught.* The store's tests checked that an expired entry reads as absent, never how
  many entries the maps held.
- *Fix.* `sweepLocked` on `PutRefreshResult` and `AcquireRefreshLock`, at most once per 30 s, covering
  outcomes, locks and revocation entries: amortised, no goroutine (the store has no Close). Worst case
  an outcome lingers 30 s past its 5 s window, in memory only.
- *Prevention.* A test using the store's overridable `now` asserts the map sizes after an hour; M19
  (never sweep) goes red.

**Critic round 3 (SHIP, LOWs closed before the tag because `go/v0.64.2` is immutable).**

- **Which stored errors are shared across request shapes: only token-level ones.** `tokenLevelErr` =
  `refresh_invalid` or any HTTP 401 (the refresh token is dead, revoked, expired or already spent: true
  for every shape). Everything else is the shape's own (403 for one tenant's `RolePermissions`
  narrowing, 400 for claims/scope, 5xx/transient) and is not adopted by a different request: the winner
  path treats it as no outcome and mints; a loser that waited goes round again on the same token. A
  same-shape repeat still gets its own stored error. Cost: a transient error is no longer shared across
  shapes (one extra mint attempt), which is the safe direction.
- **`TokenManager` persists the token adopted from a superseded give-up** through its existing
  `WithRefreshSink`, as after a normal rotation (a sink failure is joined onto the returned error, the
  superseded error stays matchable). Before, only memory held it and a restart would present the spent
  token.
- **`MemorySessionStore` godoc states the sweep's cost** (per replica, walks all maps under the store
  lock at most every 30 s; small deployments only; use the shared Redis store otherwise). No redesign.
- Test gap closed: the sweep is pinned to spare live revocations (mutation: sweep evicts every entry).

## 2026-10-02 (Go v0.64.1) — the middleware recovery route is opt-in

**Problem.** `0.64.0` defaulted `RecoveryPath` to `/mfa/recovery` with no way to disable it. A partner
that does not use recovery codes (a partner) got a route it never declared, and its openapi/rbac gates
refuse undeclared routes.

**Decision (owner ruling 2026-10-02).** The middleware recovery route is OFF unless the partner sets
`MiddlewareOptions.RecoveryPath`; an empty RecoveryPath serves nothing. The `switch` case guards the
empty value explicitly so an empty path can never match a request path. Other paths keep defaults.

**Tradeoff.** A `0.64.0` consumer relying on the default must set the path (breaking for them, but
the owner ruled the default wrong). The ingress-lane guard test now sets the path so the lane is
still proven ungated when enabled. ts/java parity item (0) says opt-in.

## 2026-10-02 (Go v0.64.0) — recovery-code redeem: its own flow value, and a locked middleware route

**Problem.** The issuer has redeemed recovery codes (`POST /auth/mfa/recovery`) for a long time, but
the SDK had no method for it (SPEC even said "not yet redeemable"). The BFF would have to hand-roll
the call, skipping the product-roles mint that `MFAVerify` runs, and — worse — calling it unlocked.

**Decisions (owner rulings 2026-10-02).** (1) Add it to the SDK first. (2) It gets its OWN
`FlowMFARecovery`, not `FlowMFAVerify`: a recovery-code sign-in is security-relevant and apps alert
on it, so a handler switching on `Flow` must be able to tell it apart. The value is appended after
`FlowTenantChoice` (declared relative to `FlowMFAVerify` in identity_resolved.go), guarded by
`TestAuthFlowValuesAreDistinct`. (3) The middleware route is built now, not filed: it takes
`lockForMFAVerify` and stores its outcome with the `mfa-verify` fingerprint, because the redeem
ROTATES the refresh token and under issuer ADR-109 Issuer B (Q4) a redeem that loses a race to a
refresh is a reuse and revokes the session. A partner on middleware would otherwise call it
directly, unlocked.

**Shape.** The post-verify tail of `MFAVerify` moved into one private `finishMFASession` shared by
both lanes, so they cannot drift. Public signatures unchanged. ts/java mirror in their held v0.63
work (TODO.md).

**Tradeoff.** A new exported enum value is a (minor) API addition that ts/java must mirror; accepted
for the alerting distinction.

## 2026-10-02 (Go v0.63.1) — cancellation is not a store error: detach the revocation store calls

**Context.** `IsRevoked` passed the request ctx to the session store; a client
disconnect cancelled the read, the error took the documented fail-open branch, and a
revoked bearer passed. Found by a partner, who had worked around it in its own store.

**Decision.** SPEC §6.7.2 now states the revocation path's store reads and writes are
detached from caller cancellation and bounded by the existing 2 s `storeOutcomeTimeout`
(reusing `freshCtx`; no new Config field). Applied to `IsRevoked` (incl. the mode
lookup), `RevokeSession`, `RecordRefresh`, and the `Config.Revocation.Revoke` writes on
logout (`AuthClient.Logout`, middleware logout). Left alone: `AcquireRefreshLock`
(cancel aborts, fails closed 503), `Evict` (a miss leaves a revoked entry, the safe
direction), the verifier's `RevocationCache.IsRevoked` / authority reads (already fail
closed, so cancellation refuses rather than admits).

**Tradeoff.** A hung store now holds a cancelled request up to 2 s instead of releasing
it at once; accepted, since the alternative is admitting a revoked token. ts/java not
changed (held); see `TODO.md` ts/java item (6).

## 2026-10-02 (Go v0.63.0, final critic M1) — `Config.Revocation` is checked under the session key AND the jti

**Context.** v0.63.0 moved `Config.Revocation` from jti keying to the session key
(`sid`, else `jti`). A partner calling `Revoke(ctx, claims.JWTID, exp)` itself (the
documented pre-0.63 use) would keep working on prod v0.126.0 (jti == sid) and silently
stop revoking once Issuer A issues `sid != jti`.

**Decision (dispatcher).** `verify()` asks `IsRevoked` for the session key and, when the
jti differs from it, for the jti too; an entry under either key refuses. Cost: one extra
lookup only when `sid != jti`. A jti entry kills that one token, not the session; session
revocation still goes through the session key. Godoc on `RevocationCache` rewritten
(key = `Claims.SessionKey()`; `expiresAt` is an entry TTL) and a README breaking bullet
added. Also documented (L1/L3): `LogoutRequest.All` needs Issuer A, and `RevokeOnLogout`
cannot see `revoked_sids`. The middleware logout route now relays `all` from the request
body (H1; SPEC §10.1 step 3), implementing root DECISIONS 2cb2f23.

## 2026-10-01 (SPEC v0.63.0) — sessions, not tokens: logout and refresh revoke by `sid`, refresh is serialized, and only an access token verifies

**Context.** The owner widened v0.63.0 the same day as Q1-Q4 (root
`DECISIONS.md` 2026-10-01, "SDK v0.63.0 widened"; plan
the 2026-10-01 plan). This entry amends the draft
`289f85f` in place, as ruled. SPEC sections: §5.1.1, §6.7, §10.1 steps 3a/4a/4b,
§10.2 path syntax, BFF-SPEC § Refresh-token rotation.

**Decisions taken here, inside the rulings (each one reviewable by Wave 2):**

- **The cache keys on the session: `sid`, else `jti`.** Before Issuer A the
  `jti` IS the session id, unchanged across refresh and tenant switch
  (`issuer/internal/authsvc/service.go:992,1507,1511`), so the fallback names
  the same session and the transition needs no dual-keying.
- **`markRevoked` revokes the session, not one token.** That is its effect
  today; leaving it keyed on `jti` would have silently narrowed it to one token
  the day Issuer B ships unique `jti`s.
- **Revocation TTL is `max(exp, now + (exp − iat))`**, so revoking with an old
  or expired token still covers a newer token of the same session.
- ~~**The logout route verifies the bearer with expiry ignored.**~~ SUPERSEDED
  the same day (Wave 2, M1, owner ruling): logout is keyed by the
  refresh-token holder — see below.
- **One `SessionStateStore` interface** holds revoked sessions, not-before
  marks, the refresh lock and the refresh outcome, and later ADR-110 pushes —
  so a multi-replica partner implements one thing once. Reads fail OPEN,
  following the issuer's 2026-09-05 ruling for its own bearer check; a lock
  failure fails CLOSED (503), because minting unlocked is the bug.
- **The loser receives the winner's OUTCOME, errors included**, keyed on
  `sha256(refresh token)` with a fingerprint of `tenant_id` + `custom_claims`.
  Lock TTL 10 s (not the reference's 5 s) to match the 10 s detached mint
  bound. (The draft's "a different fingerprint chains on the rotated token" is
  SUPERSEDED — Wave 2, M2, below.)
- **`typ` is an allowlist, absent refused, plus an `events` refusal.** Stronger
  than ADR-110 D3's denylist and satisfies it. (The draft's `JWT`/`at+jwt`
  became the issuer's exact three — Wave 2, M6, below.)
- **Browser:** a Web Lock per BFF (not per tenant), the new token shared over
  BroadcastChannel only — never through the `localStorage` fallback — and no
  emulated lock where `navigator.locks` is absent.

**RCA — the Go middleware's refresh route lets two requests spend one refresh
token, and the issuer then kills the session.**
- *Symptom (inferred from source, not reproduced):* a user with two tabs whose
  access tokens expire together — routinely after a laptop wakes — is signed
  out of every tab; no error names the cause.
- *Root cause:* `handleRefresh` (`go/middleware.go:575-660`) reads the refresh
  cookie and calls `Auth.Token` with no lock. Both requests present the same
  one-time token; the issuer rotates for one and treats the other as reuse,
  which revokes the session (ADR-031; the issuer's rotation is not
  compare-and-swap either, `issuer/internal/storage/pg/session.go:301-336`).
  The ts and java middlewares share the shape (not line-verified here).
- *Why it wasn't caught:* the pattern was solved — in the reference BFF
  (`api/internal/middleware/refresh.go:100-160`) and written up as partner
  guide §6.7 — and the SDK middleware was never held to it. BFF-SPEC said it
  "does not mandate a mechanism", and every middleware test sends one request at
  a time.
- *Fix:* SPEC §10.1 step 4a (per-refresh-token single-flight, loser gets the
  winner's outcome, detached mint, 5 s outcome window), BFF-SPEC now MANDATES
  it, and the browser SDK adds a cross-tab Web Lock.
- *Prevention:* each language gets a concurrency test (two parallel refreshes
  against a fake issuer that fails a reused token → exactly one issuer call,
  both responses carry the same token); the browser gets a two-tab test.

**RCA — every SDK verifier would accept any realm-signed JWT as an access
token.**
- *Symptom:* none observed; latent. Found by ADR-110's author while designing a
  second realm-signed token type (the Logout Token).
- *Root cause:* go parses the header `typ` and never checks it
  (`go/verifier.go:86-99`); ts and java never read it
  (`ts/src/verifier.ts:101-111`, `java/.../verifier/Verifier.java:140-157`).
  Safe only while the issuer signs one token type.
- *Why it wasn't caught:* it was true by accident — `tokens.Sign` is the
  issuer's only signer (`issuer/internal/tokens/tokens.go:234-253`) — and no
  test fed a verifier a well-signed token of the wrong type.
- *Fix:* SPEC §5.1.1.
- *Prevention:* negative tests per language (absent `typ`, `logout+jwt`,
  `events` present) signed with the realm's own test key, so only the new check
  can refuse them.

**Answered the same day (owner, root `DECISIONS.md` 2026-10-01, umbrella
`52d0b6f`).** The not-before key is chosen by a NEW per-realm setting, default
`concurrent` (per `(sid, sub)`); `exclusive` keys per `sid` and a tenant switch
ends the user's other orgs. The SDK reads the mode from the realm's discovery
document — the field is `realmid_org_sessions`, issuer config key
`org_sessions.mode` (ADR-109 D10). Only a refresh that
ROTATES the refresh token moves a mark. Integration tokens (ADR-083) carry no
`sid` and key on their own `jti`. Design consequence taken here:
`recordRefresh` always writes BOTH marks and the mode is applied at check time,
so a mode change needs no migration of recorded state and replicas that read
the mode at different moments never disagree about what was recorded.

**Wave 2 critique (`auth/.scratch/sdk-v063/critic-wave2.md`) and the owner
rulings on it (root `DECISIONS.md` 2026-10-01, umbrella `f375541`), applied in
this same draft commit.** Rulings: Issuer A is purely additive (atomic rotation
and issuer-side refuse-older move to Issuer B); upgrade `@realm-id/web` before
the backend SDK, no setting; logout keyed by the refresh-token holder; the
session store is REQUIRED and explicit. Design choices taken here inside those
rulings, each reviewable:

- **B1 — every `jti` reader moves (SPEC §6.7.6).** The ADR-041
  `Config.Revocation` keys `Revoke`/`IsRevoked` on `sid`, else `jti`, in all
  three languages; the six reader groups are inventoried in the SPEC with a red
  test each. Interface signatures are unchanged, so a partner's Redis
  `RevocationCache` keeps working, and its v0.62 entries (keyed on the `jti`
  that IS the session id) keep matching.
- **One lifetime rule, `now + 24 h`** (the issuer's access-TTL ceiling,
  `issuer/internal/httpapi/tenants.go:759`) for every revoked entry and mark,
  extended and never shortened by a later write. Replaces
  `max(exp, now + (exp − iat))`, which under-covered a token minted before the
  realm's TTL was lowered and cannot be computed for a logout-response `sid`
  that comes with no token. Cost: an entry lives a day, not 15 minutes.
- **M1 — logout.** The issuer's logout response `sid` is revoked (also in
  `auth.logout`, so a BFF calling it directly gets it); with no `sid` (older
  issuer, or the issuer call failed) the bearer is the fallback only if it
  passes the full `verify()`, expiry included. "Or the call failed" is my
  reading of the ruling's "against an older issuer"; a verified unexpired
  token proves possession of a live session, so it adds no attack.
- **M2 — a loser asking for something else no longer chains.** It answers
  `503 retry: true` carrying the winner's rotated refresh token, the client
  retries. Both racing responses then set the SAME cookie, so their order
  cannot strand a spent token, and "a loser does not record" holds without
  exception. A narrow residual (the winner's response delayed past the whole
  retry round trip) is stated in §10.1 step 4a.
- **H3 — MFA verify takes the refresh lock** when it carries a refresh
  candidate; it waits for the lock rather than adopting an outcome (its
  challenge is unspent) and stores its outcome so a racing refresh is handed
  the rotated token. The login route takes none: a login creates a new
  session (INFERRED, not line-verified).
- **M4/M5 — the store interface, settled before the go tag freezes it:**
  namespaced opaque keys under `realmid:v1:`, a reserved subject-mark
  namespace for ADR-110 D8, `SessionStates` batch read, `Evict` by prefix,
  "lives until the latest `until` ever written", atomic per key, lock =
  set-if-absent with TTL and fenced release. **The org-session mode is NOT a
  store key** — it stays a per-process discovery cache (10 min, the JWKS TTL);
  because keys are opaque, adding one later changes no interface.
- **M6** — `typ` allowlist = the issuer's exactly (`JWT`, `at+jwt`,
  `application/at+jwt`, case-insensitive; absent refused, as ADR-109 D9 also
  refuses it). **M7** — the login/refresh/MFA-verify routes fetch the mode too.
  **M3, L2** — stated as accepted limits in SPEC §6.7.4 / §6.7.2.
- **A correction to the draft found while checking M6:** §5.1.1 said every
  `tokens.Sign` caller is an access-token mint. `service.go:2490` is
  `mintBaseJWT` — the issuer's MFA-challenge / session-revocation JWTs, `typ:
  JWT`, base-realm `iss`/`aud` (ADR-109 Q2). `typ` cannot refuse them; a
  partner-realm verifier still does, on `iss`/`aud`.

**RCA — the SPEC moved logout to the session but left the ADR-041 shared
cache on `jti` (design defect, caught in review before any code).**
- *Symptom (would-be):* after Issuer B, a multi-replica partner using a shared
  Redis `Config.Revocation` and passing `AccessToken` on logout, as the partner
  guide says, denies only the one presented token; every sibling token of the
  session keeps verifying until it expires. Silent: logout "works" in any
  single-token test.
- *Root cause:* the draft treated "the revocation cache" as one thing —
  `TokensClient` — and rewrote that, while a second, older cache with the same
  job reads `jti` in three other places per language (`go/auth.go:1100-1101`,
  `go/verifier.go:177-178`; ts `auth.ts:1008-1011`, `verifier.ts:144-147`;
  java `AuthClient.java:620-622`, `Verifier.java:206-210`). §6.7.5 then
  declared it "unchanged and separate", and ADR-109's blast-radius table
  claimed the opposite (protected because "v0.63.0 keys on `sid`"); the two
  documents disagreed and neither was checked against the code.
- *Why it wasn't caught by the author:* the reader list was built from the
  section being rewritten, not DERIVED by searching the code for `jti`; the
  Issuer-B precondition ("every reader of `jti` as a session id has moved")
  was satisfied on paper.
- *Fix:* SPEC §6.7.6 — the inventory, derived by `/usr/bin/grep` over all
  three SDK trees plus `web/packages`, and the move; tests 89-95.
- *Prevention:* the inventory is a table of greppable sites with a test per
  row, and the builder re-runs the grep before tagging (any `jti` read outside
  the table fails the release review). A reader list for a "which code reads
  X" question is derived, never written from memory.


## 2026-10-01 (SPEC, owner rulings Q1-Q4) — the SDK owns the auth decisions a partner kept re-implementing, and two of them were holes

**Context.** A partner migrating a GoFr service onto the SDK's route gate
(`CompiledScopePolicy.Middleware`) found it could not delete its own auth code:
its middleware still had to refuse blank subjects, call the logout check, write
its own 403 body and translate `{id}` route strings. The owner ruled the same
day (Q1-Q4, recorded in the workspace's root `DECISIONS.md` 2026-10-01): the SDK
owns authentication and route authorization for apps built on it, stays
zero-dependency, and gets no GoFr adapter. This entry records the SPEC half
only — **spec first, code after**. Nothing under `go/`, `ts/` or `java/`
changed in this commit; the SPEC header marks the four sections UNRELEASED.

**What the SPEC now says, and why each.**

1. **§5.1 — a blank `sub` is refused, `malformed`, 401, no knob (Q1).** A token
   with no subject has no principal for any downstream check to be about, and
   (RCA 1) it skipped demotion. Reused `malformed` rather than adding a code:
   a missing `iss` is already `malformed`, the taxonomy has no per-claim codes,
   and a new code buys a `switch` arm nobody can act on. The whitespace set is
   spelled out (six ASCII code points) because `strings.TrimSpace`, JS `trim()`
   and Java `isBlank()` disagree about U+00A0, and a parity rule that leans on
   three different helpers is three rules. The check sits after the
   cryptographic checks and before both caches, so an untrustworthy token
   reports why it is untrustworthy first and no cache ever sees an empty key.
2. **§10.1 step 6a — the middleware runs the logout check itself (Q2).** It
   was documented as the partner's job (§6.7 "the partner's middleware calls"),
   which is exactly the kind of line a migration drops (RCA 2). Bearer
   fall-through only — the one branch that forwards to a handler; there is no
   cookie-refreshed request to gate, because the refresh route never forwards.
   **No opt-out**: the cache only holds what the partner recorded as revoked,
   and ignoring one's own revocation has no use. The 401 body carries
   `revoked: true` in all three languages; Go already merged that detail, ts
   and java dropped it, and a client should be able to tell "you were logged
   out" from "your token is bad" without parsing a message.
3. **§11.5.1 — `writeDenied` shapes the scope 403 (Q3).** A partner whose
   clients parse a different 403 shape otherwise has to change every client
   parser to adopt the gate. Kept the owner-approved name and a WRITER shape
   (not a body-returning function), so a partner can also set headers such as
   RFC 6750's `WWW-Authenticate`. The cost of a writer is that it can write
   nothing, so the SPEC makes the SDK guarantee a 403 default and a finished
   response in every adapter — otherwise an empty hook is a `200` in Go and a
   hung request in Express. Runs on every denial including `matched == false`,
   after `onScopeDenied`, so one route map has one 403 parser.
4. **§11.4.1 — `{name}` matches one non-empty segment in a `ScopeRule` (Q4).**
   Braces were escaped as literals (`go/middleware.go:1084`), so a pasted
   `GET /dsr/{id}` matched only the literal string and every such route fell to
   default deny — about 170 routes for the migrating partner. Compiles to
   `[^/]+`, not `*`'s `[^/]*`: gorilla/mux's own default for a variable is
   `[^/]+` (from memory of gorilla's source, not re-checked here), and an empty
   segment is not an id. Partial-segment forms (`/files/{id}.json`) are
   refused rather than supported: the ruling says "exactly one path segment",
   and `*` already covers in-segment wildcards. Invalid brace forms compile to
   a never-matching rule — inert, so fail closed — and `Validate()` names them.
   Limited to `ScopeRule` paths as ruled; widening it to `exemptPaths` would
   widen exemptions, so that is filed as an owner question, not done.
5. **§11.4 — `missing` lists the full set on an `anyOf` denial.** Raised by the
   partner session: the field was empty there in all three languages, so a
   denial hook could not say which scopes would have admitted the caller. The
   definition did not change — "required scopes the token did not carry" — and
   on an `anyOf` denial that is all of them.
6. **§11.4.1 normalisation table.** Not a behaviour change: the matcher
   normalises nothing in any language, and that is now written down with test
   rows, because a partner porting a slash-stripping matcher sees different
   verdicts on `/orders/42/` and `/orders//42`.
7. **§10 table, Java row.** It promised a Spring Security sibling artifact that
   was never built; §11.5 already said there is none. Corrected to §11.5.

**Not decided here — filed in `OPEN-QUESTIONS.md`:** whether the middleware's
own logout route should mark the presented access token revoked (today step 3
revokes only the refresh token, so 6a refuses only what partner code marked);
and whether `{name}` should extend to `exemptPaths` / `mfaProtectedPaths`.
**Found, not fixed — filed in `TODO.md`:** `/x/**` matches bare `/x` in Go but
not in ts/java.

**For the builders.** Test names cite `SPEC5_1`, `SPEC10_1_6a`, `SPEC11_4_1`,
`SPEC11_5_1`. The doc comments that become false with the code: `scope.go:136-140`
/ `scope.ts:110-113` ("same matcher as MFAProtectedPaths"), the three
`ScopeDecision.Missing` field docs, and `tokens.go:93` / `tokens.ts:89-92` /
`TokensClient.java:78-82` ("partner middleware calls").

### RCA 1 — a token with a blank `sub` verified, and skipped the demotion check

- **Symptom.** `verify()` accepted a correctly signed token whose `sub` was
  absent or `""`. With an ADR-107 `AuthorityCache` configured, such a token was
  also never checked against it, so a demotion marker could not refuse it.
- **Root cause.** No verifier required `sub`, and the ADR-107 check was written
  with a guard that skips it when `sub` is empty — go `verifier.go:192`, ts
  `verifier.ts:162`, java `Verifier.java:226`. The guard is correct for its own
  purpose (a cache keyed on `""` is meaningless), but with no earlier refusal it
  turned "no subject" into "no demotion check".
- **Why it wasn't caught.** The issuer never mints a blank `sub` (every mint
  path sets a real id), so no test token and no live token ever exercised the
  branch. The ADR-107 tests asserted what happens for a subject that HAS a
  marker; nothing asked what happens for a token with no subject at all. A
  verifier is tested against the issuer's tokens, and its job is the tokens the
  issuer did not mint.
- **Fix.** SPEC §5.1: refuse it, `malformed`, 401, before either cache, with no
  setting to turn it off. Code follows in go/ts/java.
- **Prevention.** The §5.1 vector table is mandatory in all three languages,
  including the row that asserts `staleSince` is never called for a blank
  `sub` — a spy, not an outcome, so re-introducing the skip goes red even when
  the cache happens to be empty.

### RCA 2 — the logout check was opt-in, so leaving it out silently disabled logout

- **Symptom.** After a user logged out through partner code that marked the
  access token revoked, that token still worked on any route behind the SDK
  middleware unless the partner had ALSO called `gateRequest` themselves. A
  migration that deleted the partner's "redundant" call would have kept
  accepting logged-out tokens until expiry, with nothing failing.
- **Root cause.** §6.7 specified `gateRequest` as something "the partner's
  middleware calls" (`tokens.go:93`), and none of the three SDK middlewares
  called it (go `middleware.go:430-447`, ts `middleware.ts:184-205`, java
  `RealmFilter.java:89-104`). The SDK shipped the cache and the gate but left
  the one line connecting them to every partner.
- **Why it wasn't caught.** The tests for §6.7 test the cache in isolation
  (mark, then `isRevoked`/`gateRequest`); the middleware tests never populate
  the cache. A claim that "the SDK covers logout revocation" was believed by
  the partner's own handoff for the same reason — the pieces exist, so the
  wiring was assumed.
- **Fix.** SPEC §10.1 step 6a: the middleware calls it on every bearer
  request, before the MFA check, with no opt-out.
- **Prevention.** A middleware-level test in each language that marks a token
  through the realm's own `TokensClient` and asserts the 401 body and that the
  handler was not called — so the cache and the middleware are tested as one
  path, which is how a partner experiences them. The residual gap (the
  middleware's own logout route does not mark the token) is filed rather than
  assumed away.

## 2026-09-22 (local gates) — RCA: the tag gate could never pass, and nothing noticed for four days

`git push origin go/v0.61.0` was refused by `.githooks/pre-push` during the
v0.126.0 release with `go/v0.61.0 already exists locally. […] Ship the NEXT
PATCH VERSION instead.` Nothing was wrong with the release: the tag was freshly
cut, annotated, on the pushed HEAD, and absent from origin.

**Symptom.** Every `go/v*`, `ts-v*` and `java-v*` tag push is refused, with an
error that tells the operator to burn a version number and retry — which would
have refused identically, and cost `go/v0.61.0` for nothing.

**Root cause.** `scripts/release-check.sh` is a PRE-FLIGHT tool. Its own header
says so: "assert the version/changelog/tag preconditions for a release BEFORE
the tag exists". In that context `tag_exists_locally` is sound evidence that the
version is spent. On 2026-09-18 the entry above ("the hook only ever saw branch
pushes") wired the same script into `pre-push`, where the tag being pushed
NECESSARILY exists locally — `git push origin go/v0.61.0` cannot be issued
otherwise. The predicate was correct for one caller and structurally always-true
for the other, so the tag half of the hook refused unconditionally.

**Why it wasn't caught.** It was never executed. `go/v0.60.0`, `ts-v0.52.0` and
`java-v0.49.0` were pushed at 2026-09-18T11:37; the hook landed at 12:13, 36
minutes later. No SDK tag has been pushed since, so the gate sat inert from the
day it was written until the first release that reached it — the same shape as
the 2026-09-06 entry, "a gate that was red from the day it was written". A gate
authored and merged without one execution against a real subject is a claim, not
a check, and `make install-hooks` gives it no first run either.

**Fix.** `tag_claimed_locally()` replaces the bare `tag_exists_locally` at all
three call sites. It waives local existence for EXACTLY the tag named in
`RELEASE_CHECK_PUSHING_TAG`, which `pre-push` now sets from the ref git handed
it. The waiver is per-tag, not a mode: a stray local `go/v0.59.0` while pushing
`go/v0.61.0` still refuses. Nothing about the irreversible case is relaxed —
`tag_exists_remotely` is untouched and still refuses a tag already on origin,
and git itself refuses a non-fast-forward tag update without `--force`.

`report_unclaimed()` came out of the same pass: under the waiver the old line
printed "does not exist locally or on origin" about a tag that demonstrably did
exist locally. The release log is where someone later reconstructs what was
checked, so a gate must not narrate something false in order to pass.

**Prevention.** The fix was verified in BOTH polarities per language, not one:
at-push with the correct tag returns 0, pre-flight with the variable unset still
refuses, and at-push naming a DIFFERENT tag still refuses. The one-sided version
of this test is what would have let the waiver silently become a mode. The wider
rule this repo keeps relearning: a guard whose subject never arrives is
indistinguishable from a guard that works, so a new gate needs one real
execution against a real subject before it is trusted — not a green CI run in
which it had nothing to examine.

## 2026-09-18 (publish auth) — the npm token did not fail, it EXPIRED, and it will keep doing that

`publish-npm.yml` failed mid-release with
`npm error 404 Not Found - PUT https://registry.npmjs.org/@realm-id%2fsdk`,
leaving go `v0.60.0` live on the proxy and Maven `0.49.0` live on Central while
every npm package stayed a version behind. A 404 on a PUT is npm's answer when
the credential cannot write the scope; it reads like a missing package.

**The cause is structural, not an oversight.** npm removed classic automation
tokens (creation disabled Nov 2025), granular tokens *require* an expiry, and a
granular token with publish rights is **capped at 90 days** — there is no
never-expire option for anything that can publish. `NPM_TOKEN` was set
2026-06-19 and published fine on 2026-09-14. So this was not someone forgetting
to rotate a credential: **a token-based publish here fails on a schedule,
forever, and the schedule lands mid-release.**

**Decision: move to npm trusted publishing (OIDC) and delete the secret.** The
job mints a short-lived credential from GitHub's OIDC provider and npm validates
it against a trusted publisher registered per package. There is nothing left to
expire. Rejected alternative: a calendar reminder to rotate every 90 days —
that is a process wrapped around a defect, and the failure it prevents is
exactly the one nobody notices until a release is half-shipped.

**What changed** (`publish-npm.yml`): `id-token: write`, Node 20 → 22 (trusted
publishing needs Node ≥ 22.14.0 and npm ≥ 11.5.1), and both
`NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}` blocks deleted. The publish loop
itself is untouched, including `web-admin`'s bundled-dependency staging.

The npm floor is ASSERTED in the workflow rather than assumed. Which npm ships
inside a given Node line is not a fact this repo controls, and an npm that is
too old does not announce itself — the publish fails on *authentication*, which
sends the reader to the token settings for a credential that no longer exists.
The step prints both versions and upgrades if it must.

**On hardening, and what npm does NOT offer.** The config pins organization,
repository and workflow filename — as NAME STRINGS. There is **no repository-ID
field**, and no primary npm or GitHub source states whether the `repository_id`
OIDC claim is validated internally. (A community commenter has raised the
rename/transfer/name-reuse hazard and asked for exactly that; there is no
official response, and this entry does not upgrade that into "npm confirms a
gap".) There is also no branch/tag/SHA pinning. The consequence that matters
operationally: **the publisher follows the NAME**, so renaming or transferring
this repo silently invalidates all five configs and they must be re-registered
before the next release. That is recorded in the workflow header, not only here.

The two levers npm does provide are the optional **Environment** field (with a
GitHub environment requiring reviewers — a human approval per publish) and
**stage-only publish** (a separate reviewed promotion step). Both were
considered and **deliberately not taken now**: the environment gate is the
better one and remains available, but this cutover is already changing the
authentication mechanism, and stacking a second change would make a failure
ambiguous between the two. `npm publish` stays enabled under Allowed actions,
because the workflow runs exactly that.

**A precondition found by reading all five manifests rather than the one being
changed.** npm requires a package's `repository.url` to match the GitHub repo
exactly, and `@realm-id/web-react` declared no `repository` field at all — alone
among the five. It had no `license` or `homepage` either. Left alone it would
have failed the cutover looking like an OIDC problem. Fixed in `0.5.3`, which is
also the proof payload: one low-risk package publishes first, and `NPM_TOKEN` is
deleted only once the tarball is served AND the package page shows a provenance
attestation — provenance is generated automatically under trusted publishing, so
its presence is the positive evidence that OIDC carried the publish rather than
a leftover token.

**Keep verifying the registry, not the workflow.** This same release had a green
`publish-npm` run whose tarballs 404'd for about five minutes afterwards. A
green run is not publication; a red one is not a rollback.

## 2026-09-18 (local gates) — the hook only ever saw branch pushes, and the releases are cut with tags

Audited every FAILED Actions run in the last 60 on this repo, read each one's
actual error line, and classified it by whether a local gate could have caught
it. 18 failures:

| class | count | meaning |
|---|---|---|
| **A** | 13 | locally determinable AND already covered by `make check` / `make release-check` — pushed anyway |
| **B** | 1 | locally determinable, no local gate covered it |
| **C** | 2 | needs a live registry or a secret; no local gate can answer it |
| — | 2 | cancelled, not an independent failure |

**The headline is class A, not class B.** Thirteen of eighteen were questions a
local gate already asks. `git config core.hooksPath` is `.githooks` and
`.githooks/pre-push` does run `make check`, so the hook was installed and
correct — and irrelevant, because **most of those failures were TAG pushes.**
`pre-push` fires for a tag push too, but the hook ran `make check` (the `ci.yml`
mirror) and nothing else; `make release-check`, which asks exactly the questions
that were failing — *"has `go/` changed under a version that is already
tagged"*, *"does this release have a changelog entry"* — was a target a human had
to remember to type. The repeat rate is the evidence that remembering does not
work.

**Decision 1: the pre-push hook gates TAG pushes with `make release-check`.**
It reads the refs git feeds it, maps `go/v*` / `ts-v*` / `java-v*` to a
LANGUAGE + VERSION, and runs the matching release gate. It also refuses a
LIGHTWEIGHT tag, which `tag-hygiene.sh` currently catches only *after* the tag
exists.

That "after" is the whole argument. For Go there is no remedy at all: `go/vX.Y.Z`
is not a label on the release, it IS the release, and it is immutable the moment
proxy.golang.org serves it — `go/v0.57.0` is permanently burned this way. Every
gate in the publish workflows can report; only this hook can prevent.

A tag-only push deliberately does NOT re-run `make check`: the commit it points
at was gated when its branch was pushed, so it would add ~20s and check nothing.

**Decision 2: `make check` picks up `workflow-hygiene.yml`'s SHA-pin job** — the
one class-B gap. The Makefile header said "`check` mirrors `ci.yml` ONLY", which
was true and had been read as a boundary; `workflow-hygiene.yml` is a SECOND
required workflow and nothing local ran any of it. An accurate description of a
gap is not a defence of one, and the header now says what is covered instead.

**Not copied verbatim from the workflow**, deliberately. Its check is
`grep -rnP`, and macOS `/usr/bin/grep` has no `-P` — the replica would have
failed as a BROKEN CHECKER on the machine it is written for, which at a glance
reads exactly like a checker that found something. It is re-implemented in
python3 (already required by `make check`) and the two sides are tied together
by both carrying a self-test that plants a violation and requires it to be
caught. Proving each side FIRES is a stronger tie than proving two command
strings match: a pattern that matches nothing passes string equality happily.

**Decision 3: the hook gets a test suite** (`scripts/pre-push.test.sh`, wired
into `make self-test`). A hook that quietly stopped gating looks exactly like a
clean repo. Five cases, and the last two are the controls that make the first
three mean anything: a branch push must still run `make check`, and the
documented `REALMID_SKIP_PREPUSH=1` bypass must still work.

The suite earned its keep on its first run: two cases were GREEN-by-accident
because the test tags were named `zz-test-go/v9.9.9`, which does not match the
hook's `go/v*` rule — so they took the "unrecognised tag" path and returned 0.
An unrecognised tag being *reported* rather than silently accepted is what
exposed it; that branch exists because a new publish lane arrives as a tag form
nothing has a rule for.

**What is NOT fixed, and cannot be here.** The two class-C failures are the npm
publish, which is failing `404 Not Found - PUT https://registry.npmjs.org/@realm-id%2fsdk`.
A 404 on PUT is npm's answer when the token cannot write to the scope. `NPM_TOKEN`
was last set **2026-06-19**, it published successfully on 2026-09-14, and it
fails today — consistent with a granular token's 90-day expiry, though that is
inference from the secret's timestamp and the npm token page is what would
settle it. No local gate can answer "is this credential still valid"; the check
that catches it is the one that already did — **confirm the registry after
publish, because a green publish workflow is not publication, and a red one is
not a rollback.**

## 2026-09-18 (partner-facing bug batch) — five bugs a partner could hit, and five filed bugs that no longer existed

A TODO sweep produced "30 open bugs". That number was classified from TODO
PROSE, never re-verified against source, and it was materially inflated: of the
first six candidates, one P1 was already fixed and released, one was a
documented deliberate design, and one was already guarded. Five survived
per-item verification and ship here; five entries describing bugs that no longer
exist are closed in the same batch, because a stale entry costs the next reader
the whole verification pass again.

Each fix carries its RCA below.

### RCA 1 — `starter_roles` could not be sent, and the SDK still typed it

- **Symptom.** `PlatformCreate.starter_roles` and
  `platforms.seedStarterRoles()` were on the `web-admin` surface with doc
  comments describing what they provisioned. Neither could succeed.
- **Root cause.** ADR-101 (issuer `v0.113.0`) made RealmID own the role set.
  `admin` became part of the floor, `viewer` was deleted, and nothing was left
  to opt into. The issuer answers `400 starter_roles_retired` for ANY non-empty
  `starter_roles` (`internal/httpapi/realm_roles.go`, `validateStarterRoles`),
  and `POST /platforms/{id}/starter-roles` was DELETED, not deprecated — a 404,
  pinned by `issuer/test/integration/starter_roles_test.go`.
- **Why it wasn't caught.** The issuer side was verified; the SDK side was not
  in the same blast-radius sweep. `platforms.test.ts` had zero starter-role
  coverage, so no test went red when the surface it exercised stopped existing.
  A method that can only 404 is invisible to a suite that never calls it.
- **Fix.** Removed the field, the `StarterRole` union, `seedStarterRoles()` and
  the `index.ts` re-export. Source-breaking, hence `web-admin 0.19.0`. A
  removal rather than a deprecation because there is no correct call to make.
- **Prevention.** Three tests, of which the load-bearing one is a
  `@ts-expect-error` on `starter_roles`: re-adding the field makes the
  suppression unused, which `tsc` reports as an error. The gate goes red on the
  surface coming BACK, not on it being called.

### RCA 2 — `web-admin` discarded 43 of 76 error codes

- **Symptom.** `last_owner` reached a console `catch` as `conflict`;
  `platform_not_found` as `not_found`. A partner branch written against the
  documented code never fired.
- **Root cause.** `transport.ts` carried its own `KNOWN_CODES` — a hand-written
  array of 33 entries — against an `ErrorCode` union of 76. `mapErrorResponse`
  silently falls back to `statusToCode(status)` for anything it does not
  recognise, so the specific remedy was lost with no error anywhere.
- **Why it wasn't caught.** Nothing FAILS. There is no signal at all: the
  request succeeds in throwing, the error is a `RealmError`, and only the code
  is wrong. This is the workspace's recurring shape — a guard whose SUBJECT
  LIST is maintained by hand stops covering its subject silently. The gap had
  GROWN while the item sat filed, from 27 missing to 43.
- **Fix.** `@realm-id/sdk` exports `ERROR_CODES` (values, not just the type)
  and `web-admin` derives its set from it. One list, not a copy.
- **Prevention.** A drift test that asserts the EFFECT, not the membership: it
  drives every code in `ERROR_CODES` through the real transport on HTTP **418**
  — whose status fallback is `server_error`, so `error.code === code` can only
  be true because the code was recognised, never because the fallback agreed.
  It fails when `ERROR_CODES` is empty or implausibly short (the anti-vacuity
  floor), and it has a negative control on an unregistered code.
  **Mutation-checked**: planting `.filter(c => c !== "last_owner")` turns it red
  with `last_owner → server_error`. A gate only ever seen green is a gate not
  known to work.
  ts keeps two lists in one file (the union and `KNOWN_CODES`), but they cannot
  disagree — `scripts/taxonomy-parity.py` reads both from source on every
  `make check`.

### RCA 3 — `membership_not_found` was in no taxonomy

- **Symptom.** The issuer emits `membership_not_found` (404) at three sites in
  `internal/httpapi/me_memberships.go`. Every SDK flattened it to `not_found`.
- **Root cause.** It was never registered in `ts/src/errors.ts`, `go/errors.go`
  or `ErrorCode.java`.
- **Why it wasn't caught.** `taxonomy-parity.py` checks the three languages
  against EACH OTHER. A code missing from all three is perfect parity. The
  gate's blind spot is exactly a shared omission — which is the same reasoning
  that script's own header gives for why "all three agree" is not evidence of
  intent.
  Worse, ts's `MembershipActionCode` union (`memberships.ts`) listed the code by
  NAME, so the SDK told partners to branch on something it then discarded — the
  `last_owner` shape again.
- **Fix.** Registered in all three (ts `0.52.0`, go `0.60.0`, java `0.49.0`).
  Documented, like `platform_not_found`, as never distinguishing "not yours"
  from "never existed".
- **Prevention.** No new gate closes a three-way shared omission; what would is
  deriving the taxonomy from the ISSUER's emitted codes, which is filed rather
  than smuggled in here. The `MembershipActionCode`-names-it-but-`ErrorCode`-
  does-not asymmetry is now impossible for this code specifically.

### RCA 4 — Go's MFA rule validation failed OPEN

- **Symptom.** `Middleware()` with an unenforceable `MFAProtectedPaths` logged
  an error and built the middleware anyway. The process comes up healthy and
  the step-up gate protects nothing.
- **Root cause.** `Middleware()` returns a single value and cannot report an
  error, so the check was written as a log-and-continue backstop.
- **Why it wasn't caught.** `middleware_stepup_test.go` covered all four
  `ValidateMFARules` cases — the VALIDATOR was correct and tested. Nothing
  tested what the middleware DOES with the verdict. The tests asserted the
  call, not the effect.
- **Fix.** `MiddlewareE(opts) (func(http.Handler) http.Handler, error)` refuses,
  returning a nil middleware and the error naming the rule's index, method and
  path. `Middleware()` delegates to a shared builder and keeps its exact
  behaviour — non-breaking, and a valid rule set produces the same middleware
  from both. **Not** a breaking signature change on `Middleware()`: that would
  make every existing caller re-wire to get a fix they may not need, and the
  fail-open backstop is still strictly better than no check for a caller that
  cannot take an error.
- **Prevention.** Four tests, paired: `MiddlewareE` refuses and names the rule /
  builds a valid set; `Middleware` still builds AND still logs at ERROR /
  says nothing on a valid set. The last is the control — a log line emitted
  unconditionally would satisfy the third while telling an operator nothing.
  **Mutation-checked**: making `MiddlewareE` ignore the verdict turns the
  refusal test red.

### RCA 5 — `completeSignIn` swallowed an OIDC error return

- **Symptom.** On `?error=access_denied`, `completeSignIn()` returned `null` —
  the same value it returns for "this page load is not a callback at all".
- **Root cause.** `readCallback` requires a `code`, so an error return fell
  through it and out the bottom of the function. The SDK modelled one of the
  two ways a provider redirect can come back.
- **Why it wasn't caught.** `null` is a legitimate return. There is no failure
  to observe from inside the SDK, and the consumers that hit it did not report
  it — they worked around it. `ui/web/src/AuthGate.tsx` hand-rolled the whole
  path, with a comment stating that the SDK only knows `?code&state`.
- **Fix.** Detect the error return BEFORE the short-circuit, clear the pending
  PKCE record, strip `error`/`error_description`/`error_uri` from the address
  bar (left in place, a reload replays the refusal forever), and throw a
  `RealmError` with the new code `oidc_provider_error`: `message` is the
  user-facing sentence, `body` carries the raw pair for logs.
  `describeCallbackError` moved into the SDK with it, because leaving the
  message map in each app is what produced the workaround in the first place —
  and a bare `AADSTS50011` rendered in a dialog is not a message.
  The `ui/web` workaround is deleted in the SAME pass. Shipping the SDK fix
  while the app still pre-empts it would mean the SDK's throw is never reached
  and the fix reads as working while doing nothing.
- **Prevention.** Nine tests, including the control that a non-callback load
  still returns `null` — without it, a `completeSignIn` that refused every load
  would pass.

### The five stale entries, and why they were closed

Each was checked in source, not in prose:

1. **`sdk/go/TODO.md` 🔴 "`MFAVerify` returns a claim-blind token"** — FIXED and
   RELEASED. Commit `870d75c` (2026-09-03) wires `mintProductRoles` into
   `MFAVerify`; `git tag --contains` puts it in `go/v0.57.0` onward, live in
   `go/v0.59.0`. It also fixed a FIFTH lane (`OTPLogin`) the report never named,
   and replaced the hand-maintained "three call sites" comment with an
   AST-derived guard. Every line number in the entry was wrong.
2. **`sdk/TODO.md` "two envelope unwrappers"** — NOT a bug. `envelope.ts` says
   in terms that both rules are deliberate and must not be collapsed;
   `transport.ts` matches BFF-SPEC's sole-key rule; `envelope.test.ts`
   deliberately pins the divergence. Re-scoped to the real residual:
   `unwrapData`'s sibling-dropping on paginated bodies is undocumented at its
   call sites.
3. **`issuer/TODO.md` "SDKs discard the list envelope"** — FIXED both sides
   (`sdk/go/pagination.go`, `sdk/ts/src/pagination.ts`, `ui/web/src/Sources.tsx`).
4. **`issuer/TODO.md` federation `CREATE OR REPLACE`** — already guarded by
   `internal/migrations/federation_claim_index_guard_test.go`.
5. **`issuer/TODO.md` `microsoft.go` email preference** — downgraded P1 → P3,
   not closed. The nOAuth path is blocked at every consumer
   (`contact_resolver.go` refuses on `!EmailVerified`; `service.go`;
   `provision_candidates.go`). Defence in depth, not a live takeover.

**The lesson, recorded because it will recur.** A TODO's defect description is a
timestamped CLAIM, not a finding. Five of the ten items examined here were
false, and every one of them read as authoritative. Re-verify against source
before scheduling — and when a claim turns out stale, closing it is part of the
fix, not follow-up work.

### Also in this batch

`web/BFF-SPEC.md` § `GET /providers` now documents `tenantId` (response root)
and `nickname` (each provider row) as OPTIONAL, with what ABSENT means — for
`tenantId`, "the server did not resolve one", never "no tenant", since a
realm-root origin legitimately has none. Both were typed in `@realm-id/web` and
named nowhere in the spec, so a BFF author implementing from the document alone
would have shipped neither. Documentation-shaped, so it rides along as a doc
change rather than a fix.

**Deliberately NOT in scope:** `issuer/` bugs, which are a separate release
train — the `users.invitation_id` FK is verified real and stays filed.

## 2026-09-14 (`web-admin` transport) — a `content-type` on a bodyless GET cost a second CORS preflight

`realmFetchAsHttpClient` seeded every request's headers with
`content-type: application/json`, unconditionally — GETs included, where no
body is ever serialised. The header described nothing on those requests, and
the cost was not zero.

**Why it mattered.** A cross-origin GET carrying `content-type` is not a simple
request: the browser preflights it, and the preflight cache is keyed partly on
`access-control-request-headers`. `@realm-id/web`'s own transport omits the
header, so the *same* `GET /me` issued through the two transports could not
share a cache entry — one console page load paid two preflights for one URL.
This was found while removing the duplicate `/me` on the `ui/web` side; the
dedupe there collapses the pair, and this removes the reason the pair was
doubly expensive even when the two calls are legitimate.

**Decision: emit the header only when `req.body !== undefined`** — keyed on
*exactly* the expression the body serialisation two lines below already uses
(`req.body === undefined ? undefined : JSON.stringify(req.body)`), so a later
change to one cannot silently disagree with the other. The alternative
considered — keying on the method (`POST`/`PUT`/`PATCH`) — was rejected for
that reason: it is a second, independent statement of "does this request carry
a body", and it is wrong for a bodyless POST. The third of the three new tests
pins that case specifically.

**Blast radius: none for a request that carries a body.** A POST/PUT/PATCH with
a body is byte-for-byte what it was. The only observable change is a header now
absent where it previously described nothing.

## 2026-09-07 (changelog) — `go 0.58.1` was documented as a release and never tagged

`CHANGELOG.md` carried a full `## go \`0.58.1\`` section for a version that was
never released. `git tag -l 'go/v0.58*'` returns `go/v0.58.0` alone, and
`proxy.golang.org` answers **404** for `v0.58.1` — checked against `v0.58.0`
and `v0.59.0`, both **200**, as positive controls, because an empty proxy
result is not on its own proof of absence. A partner following this file would
have run `go get github.com/Realm-ID/sdk/go@v0.58.1` straight into that 404.

**No rule was broken and no gate failed.** `67b6cf3` bumped `const Version` to
`0.58.1` *because* `scripts/tag-hygiene.sh unreleased-go` correctly refused a
doc-comment change under the already-released `go/v0.58.0`. `e9e0e23` bumped it
again to `0.59.0` the next day and shipped that. The intermediate version was
superseded before its tag was ever cut. Both gates did exactly what they were
written to do — this is the seam between them, not a failure of either.

**Decision: retitle and keep, do not delete.** The heading now reads NEVER
RELEASED and points at `0.59.0`, where the doc fix actually shipped. Deleting
the section would leave a silent hole between `0.58.0` and `0.59.0`, which is
precisely the shape `scripts/changelog-hygiene.sh` exists to prevent; this file
records what happened to the tree, including the versions that did not survive.

**The asymmetry, written down so it is not rediscovered.**
`changelog-hygiene.sh` enforces one direction — a *published* version must have
an entry. That is the direction that had bitten: three packages silently lost
history. The reverse — *an entry must name a version that was actually
released* — is unguarded.

**And the obvious gate for it would be wrong**, which is why the rule is
recorded rather than a bare "add a check" filed. "Every `## go X.Y.Z` heading
has a `go/vX.Y.Z` tag" fires on every pre-release commit, because writing the
entry legitimately precedes cutting the tag. The rule that holds is: *an entry
may be untagged only if its version equals the current `const Version` in
`go/realmid.go`* — one pending release is allowed, any older untagged entry is a
hole. It is `go/`-specific, where the tag IS the release; ts and java publish
through a workflow, so their tags are triggers and the same rule would be
measuring something else.

**BUILT the same day** as `changelog-hygiene.sh go-tagged`, wired into the
`changelogs` CI job beside `order` — whether an entry names a real release is a
property of the file at all times, not only at publish — and into
`preflight-check.sh`.

Three design points earn their keep:

- **An acknowledged phantom passes.** A heading saying NEVER RELEASED is the
  acknowledgement. Without this escape the gate is permanently red on a
  correctly-handled case, and a permanently red gate gets deleted — or "fixed"
  by deleting the entry, which is the one remedy the check's own message tells
  you not to apply.
- **Zero `go/v*` tags is an ENVIRONMENT error, not a tree of phantoms.**
  `actions/checkout` fetches no tags by default; without this the gate would
  invent a violation for every entry at once. The job pins `fetch-depth: 0`, and
  a regression there now fails loudly instead of silently.
- **`--self-test` proves it FAILS on a planted phantom**, not merely that it
  passes today. Six cases, including the shallow-checkout and
  zero-headings refusals. It found a bug in itself immediately: written as
  `_run; rc=$?` under `set -e`, the harness died at the first deliberate
  failure — the only case that mattered.

Cosmetic, found in passing: `tag-hygiene.sh`'s `die_usage` prints
`usage: $0 {annotated|annotated-prepublish|go-immutable} <tag>` and omits
`unreleased-go`, which is a real mode (line 237).

## 2026-09-06 (CI, `web`) — RCA: a gate that was red from the day it was written, and a local check that said otherwise

**Symptom.** `Realm-ID/sdk`'s CI has been failing on `main` since
2026-09-05T19:47 — three consecutive runs, every one on the job
`Web (tsc + node --test, per package)`, every one with the same 30 errors:

```
src/transport.ts(35,60): error TS2307: Cannot find module '@realm-id/sdk'
  or its corresponding type declarations.
```

all in `@realm-id/web-admin`. It has never been green. It was red on the run
that introduced it.

**Root cause — three facts that are individually fine and jointly fatal.**
`web/packages/admin` declares `"@realm-id/sdk": "file:../../../ts"`, and that
package's `exports` resolve `.` to `dist/index.js` / `dist/index.d.ts` and
`./internal` to `dist/internal.*`. Then:

1. `ts/dist/` is **gitignored**, so it does not exist in a fresh checkout.
2. `npm ci` **symlinks** a `file:` dependency; it does not build it.
3. `ts/`'s build runs under **`prepublishOnly`**, which fires on publish — not
   on install.

So on any clean tree the type declarations `admin` imports simply are not on
disk, and `tsc` is right to say so. Nothing in `.github/workflows/ci.yml` built
`ts/` at any point: the `ts` job typechecks in-place with `--noEmit` and emits
nothing, and the `web` job went straight from `npm ci` to `npm run typecheck`.

**Why it was not caught before it landed.** This is the part worth keeping.
`make check` ran the *same two commands* (`preflight-parity.sh` even asserts the
command strings match CI verbatim) and passed — on a developer's machine, where
`ts/dist/` was sitting there from an earlier build. An **untracked artifact**
was the entire difference between green and red, and the local gate had no way
to know it was depending on one. A local gate that passes only because of a
build output CI never has is worse than no local gate: it does not merely fail
to catch the bug, it actively asserts the opposite. Command-string parity with
CI is not environment parity, and this is the second time that gap has bitten
this workspace.

**Fix.** Build `ts/` before the web typecheck, in both places:

- `.github/workflows/ci.yml`, `web` job: a `Build ts/` step ahead of `npm ci`,
  with `cache-dependency-path` widened to cover `ts/package-lock.json` too.
- `scripts/preflight-check.sh`: build `ts/` when `ts/node_modules` is present;
  when it is not AND `ts/dist/index.d.ts` is absent, **skip with the reason and
  the exact command**, rather than letting the typecheck emit 30 misleading
  `TS2307`s that read like a source bug.

**Verified, not assumed.** Reproduced in `node:20` against a tree with
`ts/dist`, `ts/node_modules` and `web/node_modules` all removed — i.e. exactly
what CI checks out. As written: exit 2, **30** `TS2307`. With `ts/` built first:
typecheck exit 0, `npm test` 12 pass / 0 fail. The local gate was then re-run
with `ts/dist` deleted and now rebuilds it and passes, where before this change
it would have reproduced CI's failure with CI's confusing message.

**Prevention.** The general rule, not the specific case: *a local gate must not
be satisfiable by an artifact the repo does not track.* Every `file:` workspace
dependency whose `exports` point into a gitignored build directory has this
shape, and `sdk/` has one today (`admin` → `ts`) with `web/` free to grow more.
The build step is now the thing both gates share, so a future package that
depends on `ts/` inherits the fix rather than rediscovering the bug.

**Not a regression from the `0.59.0` work.** The `web` job predates it; the
`0.59.0` commit is simply the newest run to have inherited the failure.

## 2026-09-06 (go, later) — the page size ts and Java always had, and the E2E half Go never had

**Problem.** `tests/sdk-e2e/` had a `ts/` half and a `java/` half and no `go/`
half, so the one SDK whose releases cannot be withdrawn was the one with zero
coverage against a live issuer. A Go module tag is immutable and
`proxy.golang.org` serves it the instant it is pushed — the reason `go/v0.57.0`
is permanently burned — while ts and java both gate BEFORE their publisher runs.
The suite that found three real wire defects had never once run against Go.

Writing the Go half surfaced a second thing, which is the part worth recording:
**`ListSessionsRequest` had no page-size field.** ts takes
`listSessions(jwt, {limit})`; Java takes it through `Paginated` opts; Go took
only `UserID` / `UserBearer` / `OnBehalfOfIP`. So Go's `next_cursor` loop was
the only one of the three that could not be exercised below the server default
of 50 — forcing a page boundary would have cost fifty-one logins — and that loop
is precisely where ts `0.36.0`'s silent first-page truncation lived.

**Options.** (a) Write the Go paging case with 51 logins. Real, and slow enough
that it would be the first case someone deletes. (b) Skip the case in Go and
note the asymmetry. A skip is not a pass, and this suite exists because a green
half gets read as evidence for both. (c) Add `Limit` to `ListSessionsRequest`.

**Decision — (c).** It is a parity alignment with SPEC §7 ("every list endpoint
returns a paginated iterator"), not a new capability: the query parameter was
already the issuer's, and the other two SDKs already sent it. Additive and
backward-compatible — `Limit <= 0` sends nothing and the server applies its own
default, which is exactly the behaviour every existing caller gets today. It
does NOT bound the iteration; `ListSessions` still walks to the end.

**Tradeoff, accepted.** A field added to make a test possible is a smell worth
naming out loud. It is defensible here because the capability was missing in the
SDK's own contract, not merely in the test's reach: a Go partner rendering a
paged session table had no way to ask for a page, and would have discovered that
the same way the test did.

**The Go half's other deliberate asymmetry** is recorded in
`tests/sdk-e2e/README.md` rather than repeated here: Go's `IntegrationsClient`
authenticates every verb with the realm PLATFORM token, so its install cases
need no ops-owner login, where the ts and java halves must sign one in. Copying
the ts shape would have tested a code path the Go SDK does not have.

## 2026-09-06 (preflight) — a `Makefile`, so 61% of this repo's CI failures stop being a push-time surprise

**Problem.** `CI-FAILURE-AUDIT-2026-09-05.md` (root of the umbrella repo)
measured this repo at 35 failed / 169 runs — tied for the worst share in the
workspace — and found the pattern behind it: 86% of all cross-repo CI failures
fire on `push`, not `pull_request`, because `.git/hooks/` is empty and there is
no `Makefile` anywhere. CI is the FIRST place any gate runs, on a repo that
pushes straight to `main`. This repo's own worst offenders, by failure count:
`go/ has not changed under a released version` (8), `Publish @realm-id/sdk
(ts)` (6, needs the network — out of scope here), a changelog missing its
entry (5 + 3 across npm/maven/go modes), `The three taxonomies agree` (3),
`Typecheck` (2), `The tag has not been re-pointed since publication` (2,
release-time, immutable by then), `gofmt` (1). Every one of those except the
npm publish itself is fully determined by the working tree.

**Decision.** Add `make check` / `make release-check` / `make install-hooks` /
`make self-test`, a tracked `.githooks/pre-push`, and reuse the three existing
hygiene scripts (`tag-hygiene.sh`, `changelog-hygiene.sh`,
`taxonomy-parity.py`) rather than re-implement any of their logic.

- **`make check` mirrors `.github/workflows/ci.yml` ONLY** — the push/PR gate
  — not the publish workflows, whose gates fire at tag-push time and belong to
  `release-check` instead. It covers: workflow/Makefile command parity
  (new, see below), taxonomy parity, changelog order, `tag-hygiene.sh
  unreleased-go`, `gofmt`, `go build`/`go vet`/`go test`, and ts
  `typecheck`/`test`. **`java/`'s gradle job is deliberately excluded** — its
  dependency resolution can need the network on a cold cache and there is no
  way to tell that apart from a warm one without just trying it, which would
  violate `check`'s own no-network contract. Run it by hand:
  `cd java && ./gradlew test --no-daemon`. Runtime measured at 5-8s.
  `ts/node_modules` missing is a loud SKIP (install needs the network), not a
  silent pass — `PREFLIGHT_ALLOW_SKIP=1` is required to let a skip through,
  per the SPEC's skip rule.
- **`make release-check LANGUAGE={go|ts|java} VERSION=x.y.z`** runs the
  pre-tag preconditions for ONE language, via a new `scripts/release-check.sh`
  that itself calls `changelog-hygiene.sh` and `tag-hygiene.sh` rather than
  duplicating their rules. The three languages are genuinely different checks,
  not one flattened rule: **Go's tag IS the release** — `proxy.golang.org` may
  serve it the instant it is pushed, so the sole assertions available
  beforehand are "the const already reads this version" and "this tag does not
  already exist, locally or on origin" (the remedy, if it does, is the next
  patch version — never a re-point; `go/v0.58.0` is burned exactly this way).
  **ts/java publish from a step AFTER the tag push**, so the same
  already-exists check is about not wasting a version number, not about an
  irreversible fact — a lightweight ts/java tag caught before that publish
  step is still fixable by delete-and-recut.
  The Makefile variable is named `LANGUAGE`, not `LANG` — this shell already
  exports `LANG` as a locale (e.g. `en_IN.UTF-8`), and `make`'s command-line
  assignment overriding the environment means an omitted `LANG=` would
  silently read the locale string as the argument instead of failing the usage
  check. Verified against this box's actual `LANG` before naming it.
- **`scripts/preflight-parity.sh`** — new, wired as the FIRST gate in `check`.
  Several of `check`'s go/ts steps are not thin wrappers around a script; they
  replicate command bodies that are written inline in `ci.yml` (the `gofmt`
  block, "Build + vet", the ts steps). Per the SPEC's anti-duplication rule, a
  second copy of logic that can drift needs its own drift detector — this
  workspace has already been burned once by a private second copy of a seed
  list making tests and prod run different catalogs. The parity script asserts
  each literal command string appears in both `ci.yml` and
  `scripts/preflight-check.sh`; it does not assert step order, only that the
  two files still agree on what each gate actually runs.
- **`scripts/release-check.test.sh`** — new, run by `make self-test`, per the
  checker-tests rule (`scripts/todo-ranking-hygiene.py` shipped with a defect
  that read "file absent" as "item closed" and turned three pushes red on a
  finding that was not true; a new verdict-rendering script needs tests before
  anyone relies on its verdict). Sources `release-check.sh`'s functions rather
  than shelling out, and runs them in a subshell where a failure path calls
  `exit` — sourcing plus a bare `exit` would otherwise kill the whole test
  runner instead of failing one assertion. Exercises the field readers
  (including the "no top-level match, even when a nested field of the same
  name exists" case) and local tag-existence, against throwaway fixtures, never
  against this repo's real trees.
- **Did not touch any `.github/workflows/*.yml`** — a parallel `ci/
  workflow-hygiene` PR is open across other repos in this pass; a workflow
  edit here would conflict with it.

**Verified, not merely asserted.** `make check` passes clean on `main` at
`67b6cf3` in ~5-8s (taxonomy parity, changelog order, `unreleased-go`, gofmt,
go build/vet/test, ts typecheck + 347 passing unit tests).
`release-check LANGUAGE=go VERSION=0.58.1` confirms `go/realmid.go`'s current
const, the absent `go/v0.58.1` tag, and the changelog entry all agree.
`release-check LANGUAGE=ts VERSION=0.51.0` and `LANGUAGE=java VERSION=0.48.0`
both correctly REFUSE, because `ts-v0.51.0` and `java-v0.48.0` already exist —
those are the currently-published versions, not the next release, which is
exactly the "don't spend an already-spent version number" case the tag check
exists for.

## 2026-09-05 (docs, branch cleanup) — a collision that cannot happen, a seam narrower than documented, and a stale UNRELEASED banner

Four documentation defects and one branch delete. No behaviour changed; every
edit is prose over a surface that already shipped.

**1. `userId` cannot COLLIDE two humans — only split one.** The
`IdentityResolvedEvent.userId` doc comment said a mirror keyed on `sub` alone
"will split or collide humans across orgs", in all three languages and in
`docs/design/pre-mint-hook.md`. The split is real: `sub` is the per-tenant
`users` row id, so one human in two orgs has two. **The collision is
unrepresentable.** The issuer's `users` is ONE global table with
`id UUID PRIMARY KEY` (`issuer/internal/migrations/baseline.go:217`) and a row
id is never rewritten, so no two principals can ever share a `sub`;
`users_tenant_id_id_uidx` exists only as the composite-FK target, not as a
partitioning of the id space. The distinction is not pedantry — it decides
whether a partner writes defensive de-duplication they will never need. The
comments now say which failure is possible and state why the other is not.

**2. On refresh the hook is the MIDDLEWARE's seam, and SPEC did not say so.**
§4.1.7 rule 1 read "fires on the login lanes AND on refresh" flatly. The
refresh-lane firing lives in the refresh-enrichment step, whose ONLY caller is
the middleware — verified: Go `middleware.go:590` is `enrichRefreshMint`'s sole
non-test caller, TS is `middleware.ts:288`, Java `RealmFilter.java:319`. A
partner brokering §4.2's `token()` from its own endpoint gets no hook on that
lane **and no error** — the mint just carries whatever it was passed. Go makes
this structural (unexported); TS and Java expose it on `AuthClient` already
marked `@internal`. The login lanes are genuinely unrestricted, and the rule now
draws that line. A partner reading only the old sentence would have built a
refresh-time mirror seeding that silently never runs.

**3. The credential-bootstrapped vacuity is TOTAL, not first-mint-only.**
Rule 5 said the hook is vacuous on the credential-bootstrapped and
token-exchange lanes. True, but readable as "so it fires on the NEXT mint
instead" — and there is no next mint: those lanes are issued no refresh token at
all (ADR-089, `issuer/internal/authsvc/service.go:529,607,674`). For such a
principal the hook never fires, ever. Stated explicitly rather than left to be
inferred correctly.

**4. The SPEC header warned about a release that had already happened.** It
pinned go `v0.52.1` · ts `v0.45.0` · java `v0.42.0` and carried "⚠️ This
revision describes an UNRELEASED surface (ADR-102/103/104/105)". Those shipped
in go `0.53.0` · ts `0.46.0` · java `0.43.0` on 2026-09-01, four days and six
releases earlier; §12's matrix was staler still (`go/v0.49.0`). A stale
UNRELEASED banner is worse than none — it tells a partner not to plan against a
surface they can already `go get`. Header and matrix now read off `git tag`,
which the header's own rule already demanded, and the browser-package line off
each `package.json`.

**Branch delete — `origin/ci/workflow-hygiene` (`834fdf7`), recorded here
before removal.** Its three commits were `834fdf7` (pin gate must not flag
first-party reusable workflows), `1909625` (`OnIdentityResolved`, superseded on
`main`) and `acfac43` (SHA-pin/actionlint/pipefail/timeouts/concurrency).
Nothing is lost: its `.github/workflows` tree is BYTE-IDENTICAL to
`origin/ci/workflow-hygiene-clean` (`170d434`, what PR #2 points at) — `834fdf7`'s
pin-gate fix is folded into that commit — and its 52 branch-only lines outside
`.github/` are all OLDER revisions of what `main` now carries (`version =
"0.47.1"`, `"version": "0.50.1"`, pre-hook `AuthClient` constructors, the
`JwtPeek` silent-degrade comment `main` replaced with a refusal, SPEC `§4.1.5`
vs `§4.1.7`, this log at 91 entries vs 92).

⚠️ **A first pass read the branch as 212 branch-only lines and nearly called it
unique work.** That count includes `.github/`, which `-clean` preserves
verbatim; the deletion-relevant figure is the 52 outside it. Diff a branch
against what SUPERSEDES it, not only against `main`, before concluding anything
is lost.

## 2026-09-05 (`OnIdentityResolved`) — the hook a partner could not build for themselves, and the two things everyone called it that were false

**Problem.** A partner resolves their authorization claim inside
`Config.Scopes` by reading their own local `users` row, which their reconciler
writes inside `OnAuthSuccess`. The mint runs first, so a brand-new user's first
login resolves against a row that does not exist yet and receives a
**scope-less token**. They repaired it with an extra `/auth/token` round trip
after the reconciler — on every login, permanently, in their auth path.

**The cause is OUR contract, which is why they could not fix it.**
`ScopeResolver.Resolve` is documented side-effect-free (`go/scopes_handler.go:28-33`)
*because* we retry it — `productRolesAttempts = 3`, backoff `{50ms, 150ms}`
(`go/product_roles.go:74,76`). Seeding from `Resolve` would run their write up
to three times per mint. They owned no earlier seam.

**Two false beliefs were removed before anything was designed, and both would
have produced worse work.**

1. **"Just document a guarantee that `Config.Scopes` runs after `OnAuthSuccess`."**
   Investigated first, on the owner's instruction, precisely because it would
   have been nearly free if true. **It is false on every lane, in all three
   SDKs.** On login/OTP/password/MFA-verify the mint happens *inside* `Auth.*`,
   which returns before the middleware fires the hook; on refresh the
   scope-resolving re-mint is an explicit statement *above* the hook block
   (`go/middleware.go:590` then `:598`). Had we written that guarantee on the
   assumption it "probably already holds", the partner would have deleted a
   working repair and shipped scope-less tokens to production.
2. **"A pre-mint hook."** The partner's name, and ours until the design pass.
   **The first mint IS `POST /auth/login`**, and identity and tenant are only
   knowable from its response. There is no seam before the first mint on any
   lane. The real seam is before the DERIVED-CLAIMS mint, which is what
   `OnIdentityResolved` names. Shipping the partner's name would have baked a
   factually false claim into a public API in three languages.

A third correction, smaller but the same shape: **`OnAuthSuccess` is Go-only
AND middleware-only** (zero hits for `authsuccess` in `ts/src`, `java/src`,
`web`; absent from Go's own direct-client path). So this was never "extend an
existing hook to two more languages" — it is a new three-language surface, and
it had to work without the middleware.

**Decision — the seam, and what it buys.** `mintProductRoles` and
`enrichRefreshMint`, configured on `Config` / `RealmConfig` / `Realm.Builder`,
**never on middleware options**. That single choice means **zero middleware
changes in any language** and direct-client support for free.

**THE CRUX: the hook's error refuses the mint, unconditionally, with no
fail-open knob.** The objection to weigh was real — this looks like handing a
relying party a veto over authentication for a whole realm. Two verified facts
dissolved it:

- **The veto already exists.** A failing `Config.Scopes` already fails every
  login on that realm (`go/scopes_handler.go:114` → `go/auth.go:658` →
  `go/auth.go:561`). This adds no new class of failure.
- **It cannot fail an authentication, only the DELIVERY of a session.**
  `LoginMintError` hands the session back rather than discarding it
  (`go/auth.go:562-565`); the issuer-side session already exists.

Against the two house precedents: the **seat-guard** shape applies (do not
proceed on an unknown), and the **revocation fail-open** shape does not — both
of its arguments fail here, because this is not "never worse than the status
quo" (there is no status quo to preserve) and it makes no datastore a hard
dependency of anything that did not already depend on it.

Owner rulings, 2026-09-05: **fires on refresh as well as login** — all three
middlewares require `tenant_id` on the refresh route and none has a
tenant-choice route, so in a BFF deployment the refresh route IS the
tenant-choice route, and login-only would have shipped a known hole in exactly
the deployment class that asked for this. **No fail-open knob** — a partner
expresses fail-open by returning nil, and adding a knob later is additive while
removing one is breaking. **No SDK-imposed deadline** — we do not bound
`ScopesHandler` today, so bounding only the new hook would be theatre.

**The guarantee is stated as what it is.** "Once per derived-claims resolution",
never "once per authentication": it is **vacuous on the credential-bootstrapped
and token-exchange lanes**, which resolve no derived claims at all, and the
spec says so rather than implying coverage it lacks.

**Tests — the defect that let this ship is a testing defect, and it is closed.**
No Go test configured both `Scopes:` and `OnAuthSuccess:`; the two features were
exercised in disjoint universes, so their relative ORDER was untested in both
directions. All three languages now carry a causal test that fails when the fire
site moves below scope resolution, and **all three were mutation-verified** by
actually moving it. Go additionally demonstrated the limit of the static guard:
under that same mutation the AST co-occurrence check **stayed green**. It proves
both things are called; it can never prove which ran first. Keep both; neither
substitutes for the other.

**Corrections to the record made here.**
- `SPEC.md` §4.1.2 claimed the handlers are wired as a Go functional option and
  a TS `TokenManagerOptions` field. The code has never done that — `Config` in
  Go (rationale at `go/realmid.go:112-116`), `RealmConfig` in TS. `sdk/TODO.md`
  says "SPEC.md is law" and root `CLAUDE.md` says "code wins"; they collide
  exactly here, and **the SPEC was corrected to match the code**, not the
  reverse. The new section is **§4.1.7**, not §4.1.5 — that number was already
  taken, and a first attempt at this edit created a duplicate.
- A build agent inferred that the branch this work was committed on was the
  dispatcher's coordination choice for the feature. **It was not.** The branch
  belonged to an unrelated CI-hardening effort running across 17 repos; the
  reconciliation onto `main` is recorded in that commit's own message.

## 2026-09-05 (role-template seat checks, override_seated) — owner ruling: an SDK must not report an error whose stated remedy is unreachable through it

Follow-up to the entry directly below. That work scoped OUT sending the
issuer's `?override_seated=true` query parameter, on the grounds that it is a
new parameter surface, not error-taxonomy registration. Flagged rather than
silently added.

**Owner's ruling: add it to all three SDKs.** Rationale for the record: client
parity with a shipped endpoint — an SDK that surfaces `role_template_seated`
and describes its remedy in a doc comment, while giving the caller no way to
send that remedy, is worse than not documenting the remedy at all (the same
shape as the `last_owner` and permission-doc-comment defects catalogued
2026-09-04 — a promise the SDK itself cannot keep).

### The one thing this must NOT do

`role_template_seat_check_failed` (503) stays UNCONDITIONAL. Adding
`overrideSeated`/`OverrideSeated` gives the caller a way to ASK for the
override; it must not read as a way to ESCAPE the 503 — the seat count itself
could not be taken, so retrying with the flag set changes nothing server-side.
Every doc comment added below says so explicitly, right next to the flag,
not only in the original error registration.

### Convention per language — followed each client's own existing pattern, not a new one

- **go**: `RolesClient.Delete` already takes a trailing `opts ...RoleDeleteOpts`
  variadic for exactly this shape (`migrate_to`). `RoleTemplatesClient.Update`
  and `.Delete` gained the identical convention — a new `RoleTemplateWriteOpts`
  struct with one field, `OverrideSeated bool`, appended as a variadic
  parameter. **Non-breaking**: every existing two-argument call to `Update`
  and every one-argument call to `Delete` still compiles unchanged, because a
  trailing variadic accepts zero arguments.
- **ts**: `RolesClient.delete` already takes a trailing `opts?: { migrateTo?:
  string }`. `RoleTemplatesClient.update` and `.delete` gained a trailing
  `opts?: { overrideSeated?: boolean }` in the same shape. **This DOES change
  `update`'s signature** (it had no opts parameter before), but additively —
  a third optional parameter breaks no existing two-argument call.
- **java**: `RolesClient.delete(String)` delegates to
  `delete(String, String migrateTo)` with `null` meaning absent.
  `RoleTemplatesClient` gained `update(String, RoleTemplatePatch, boolean
  overrideSeated)` and `delete(String, boolean overrideSeated)` overloads; the
  existing two-arg `update` and one-arg `delete` now delegate to them with
  `false`. **No existing call site breaks** — both original signatures are
  still present and unchanged in behavior.

### The wire-value decision: omit, never send `false`

Checked the issuer's parsing before choosing a wire shape (per the brief):
`override_seated` is accepted ONLY as exactly `true` (case-insensitive,
trimmed); anything else — `false`, empty, absent — is treated as absent. So
there is no meaningful "explicit false" to put on the wire, and all three
SDKs omit the parameter entirely unless the caller passes `true`. This is
recorded as a comment beside the flag in all three languages, not only here,
so a future edit does not "helpfully" start sending `override_seated=false`.

### Evidence

Each language's test suite proves both directions — the parameter reaches the
query string when requested, and is absent (not `=false`) when it is not,
including the explicit-`false` case in go and ts:

- go: `TestRoleTemplates_UpdateSendsOverrideSeatedOnlyWhenSet` (three subtests:
  omitted / explicit false / explicit true) and
  `TestRoleTemplates_Delete{Sends,Omits}OverrideSeated…`. Confirmed RED first
  (`git stash` on `roletemplates.go` alone → `undefined: RoleTemplateWriteOpts`
  / non-variadic call errors), then green. Full suite green, `go vet` clean.
  `go/0.57.2` unchanged — no new tag was cut for this ruling, so the existing
  bump covers it; the CHANGELOG entry was extended, not reopened.
- ts: four new tests in `role-templates.test.ts` (`update`/`delete` ×
  present/absent). Confirmed RED first (stashing `role-templates.ts` alone
  left the test's regex unmatched against a bare URL). Full suite 334/334
  green, `tsc --noEmit` clean. `@realm-id/sdk` `0.50.1` unchanged.
- java: `updateSendsOverrideSeatedOnlyWhenRequested` and
  `deleteSendsOverrideSeatedOnlyWhenRequested` in `RoleTemplatesClientTest`,
  reading `HttpExchange.getRequestURI().getQuery()` directly — the same seam
  `IdentityProviderConfigClientTest` already uses for query assertions.
  Confirmed RED first (compile failure: "actual and formal argument lists
  differ in length" against the pre-change 2-arg/1-arg signatures). Full
  `./gradlew build --offline` green. `dev.realmid:sdk` `0.47.1` unchanged.

No new version was consumed by this ruling in any language — each
CHANGELOG.md entry already open for today's registration work was extended
in place, per the brief's instruction not to reopen a version that already
carries an entry.



Issuer v0.121.0 added `role_template_seated` (409) and
`role_template_seat_check_failed` (503) to `PATCH`/`DELETE
/platforms/{id}/role-templates/{templateId}`. They are not interchangeable:
the first is a recoverable conflict (`?override_seated=true`, audited); the
second is unconditional — the seat count itself could not be taken, so no
parameter rescues it, and building a retry loop around it can never succeed.

The obvious move was to mirror `last_owner`'s 2026-09-04 registration:
add both codes to each language's general `ErrorCode` union / `knownCodes`
map, the way `last_owner` now makes `err.code === "last_owner"` work directly
everywhere. Checked against the tree before doing it, and that would have been
wrong for THIS pair. `role_template_exists`, `role_template_not_found`,
`role_template_identity_immutable`, `role_templates_unavailable` and
`role_authoring_retired` — the entire existing role-template error family —
are registered in **none** of the three general taxonomies, in any language,
and that is consistent across go/errors.go, ts/src/errors.ts and
java/ErrorCode.java, not an oversight in one of them. Instead:

- **Go** has a SECOND, domain-scoped mechanism: `roletemplates.go`'s
  `mapRoleTemplateErr` wraps the raw code in a sentinel (`errors.Join(ErrSentinel,
  re)`), so `errors.Is(err, ErrRoleTemplateExists)` works without the code ever
  reaching the general taxonomy. `ErrRoleTemplateSeated` /
  `ErrRoleTemplateSeatCheckFailed` were added the same way, alongside the
  existing sentinels, with a doc comment on each stating the override
  distinction.
- **TS and Java have no such mechanism for this family at all.** A caller reads
  the raw code from `error.details.server_code` (ts) /
  `exception.getDetails().get("server_code")` (java) — proven by the existing
  `role_authoring_retired` tests in both languages, which read exactly that
  path and predate this change. The two new codes were documented in JSDoc /
  Javadoc on `RoleTemplatesClient.update`/`.delete` with the same override
  distinction, and covered by new tests asserting they arrive via that same
  fallback — which they already did, since nothing about the generic
  unknown-code handling needed to change. **No functional change in ts or
  java for this reason** — only in Go, which has a sentinel to add to.

**Ruling for a future session**: when a new code joins the
`role_template_*` family, do not register it in the general `ErrorCode`
taxonomy in any language. Add a Go sentinel in `roletemplates.go` and document
the code on the ts/java role-templates clients; that is the established,
cross-language-consistent treatment for this family, and it differs from how
`last_owner`, the pagination codes, and the ADR-082/083 integration codes are
handled — those DO belong in the general taxonomy. The distinguishing question
is whether the existing siblings of the new code are already there.

Go: `TestRoleTemplates_ErrorsMapToSentinels` extended with both cases (RED
first — confirmed `undefined: ErrRoleTemplateSeated` / `ErrRoleTemplateSeatCheckFailed`
before adding them), full suite green. `go/0.57.1` → `0.57.2` per the
"first PR touching `go/` after a release bumps the const" rule (`0.57.1` was
already tagged). ts: two new tests in `role-templates.test.ts`, full suite
330/330 green, `tsc --noEmit` clean; `@realm-id/sdk` `0.50.0` → `0.50.1`.
java: same treatment as ts (Javadoc on `RoleTemplatesClient.update`/`.delete`,
two new tests in `RoleTemplatesClientTest` reading
`getDetails().get("server_code")` — the exact seam `ErrorEnvelopeTest` already
exercises for `role_owner_only`), full suite green (320 tests);
`dev.realmid:sdk` `0.47.0` → `0.47.1`.
Neither tagged nor published — CHANGELOG entries only, so a later release
carries real history instead of a gap.

## 2026-09-04 (changelog gate) — `has_entry` matched a version anywhere in a heading's prose, not as its own subject

**Problem.** `sdk/scripts/changelog-hygiene.sh`'s `has_entry` (the check the
app-repo changelog gate's own filing had described as "handles this
honestly") used an unanchored pattern, so `## v0.10.0 — bump the web SDK to
0.9.0` satisfied `has_entry … 0.9.0` — the *previous* release's version,
mentioned only in prose. Found while porting the same fix into the app-repo
copies of this script (root `DECISIONS.md` 2026-09-04, changelog hygiene) and
checked directly against this file rather than trusted from that filing's
claim.

**Fix.** Anchored `has_entry` so the version must be the heading's own
subject, not merely present in it. Two more defects fixed on inspection, both
already fixed in the app-repo copies and confirmed genuinely present here too:
a heading naming a version with no content beneath it before the next heading
now fails ("heading is not an entry"), and `## ` heading scanning is now
fence-aware (`fenced_headings()`), since this repo's own `CHANGELOG.md`
quotes a `## ` line inside a fenced code block documenting its own heading
grammar.

**Verified.** All 3 publish-gate modes (`npm`, `maven`, `go`) plus `order`
run green against the current tree (go 0.57.1, ts 0.50.0, java 0.47.0,
web 0.7.0, web-admin 0.17.0, web-bff-realmid 0.6.0, web-react 0.5.1) — every
package's entry is its own heading with real content. No changelog gap found;
nothing edited to make it pass.

## 2026-09-04 (gaps) — three things were missing in the one way nothing detects: the code was correct and the description was not

**Context.** Building ADR-107 and answering an integrator's questions turned up
three defects that share a shape. None is a bug in behaviour. In each, the code
does exactly what it says, and what it says is either absent or describes a
property the caller does not get. Every one passed every test anyone had.

**1. Java never had ADR-041's `RevocationCache`.** go and ts shipped it with
that ADR; Java shipped nothing. So a Java partner had no stop-the-bleed between
logout and the access token's stateless expiry — 900s by default — and no
signal that the capability was absent.

What makes this worth recording is *why it stayed invisible for that long*.
Nothing failed. No interface was missing from a place anyone looked, because the
interface was missing from every place. And `TokensClient.isRevoked` sits one
package away doing a different job (the SPEC §6.7 cache of a token the caller
already holds), so a glance at the Java surface reads as "revocation: present".
It surfaced only because ADR-107's D2 argued that widening this interface would
"break ts and Java at runtime, silently" — an argument about a thing that was
not there. **A rationale asserting a fact about a language nobody had checked is
how the gap survived its own review.**

Decision: port it, and assert the CONSULTATION rather than the cache. The tests
were mutation-checked — stubbing the verifier's branch to `false` fails
`revokedJtiIsRejected` and `revocationCacheOutageFailsClosed`. A published
interface the verifier never reads would be **worse** than the honest absence,
because absence at least does not read as protection.

**2. `last_owner` was promised by doc comments and declared by no taxonomy.**
The issuer returns it on both owner-protection paths. Two SDK doc comments name
it. `knownCodes` / `KNOWN_CODES` / `ErrorCode.java` did not, so
`mapErrorResponse` fell back to the status and every caller got a generic
`conflict`.

Found because a partner said their handler "had no `last_owner` case", and had
recorded it as evidence of a MISSING upstream protection. The protection exists
and fails closed (`httpapi/tenants.go:1715` and `:1767`). What was missing was
any way to know — and a doc comment describing a code the SDK then flattens is
worse than silence, because you write the branch, test it against a mock, and it
never fires in production.

⚠️ **`scripts/taxonomy-parity.py` structurally cannot catch this class.** It
compares the three languages to each other, and all three were equally missing
it. That gate's own header says agreement is what a shared oversight looks like;
this is the first case where its own blind spot was the thing that bit. A gate
against the ISSUER's emitted codes would catch it, and does not exist.

**3. Three ways to hold a correct API wrong.** All from the same integrator,
all where the signature is right and the documentation oversells it:
`LivePermissionResolver` keyed off the token's own claims (two operands, the
second a function of the first's source); `capAllows` being a ONE-operand check
on human sessions, since `permissions_cap` is minted in exactly one place and a
non-key session never carries one; and an ADR-097 compatibility ramp keyed on
"is `scope` empty", which is dead code until the day it decides everything.

The `capAllows` one is the sharpest. Its doc comment leads with "BOTH operands
must say yes" — true of key-derived tokens and false of the human sessions most
partners point it at. The required-parameter trick makes the insecure
one-operand form inexpressible and does nothing about the second operand's
provenance; that is a real limit of the design, now written down as one rather
than left to be discovered.

**Tradeoff accepted.** All three shipped in the ADR-107 release rather than
waiting, because two of them are corrections to text a partner is reading right
now, and the third closes a security capability Java never had. The cost is a
release carrying work from two unrelated efforts, which the changelog separates
into two entries rather than blurring.

**What did NOT get fixed.** The suspension carve-out stands: only `deactivated`
is guarded, so suspending the sole owner still succeeds and can leave a tenant
with no administrator. It is now documented in the served spec instead of being
silently reachable. Changing it is a behaviour change and belongs to whoever
owns that decision, not to a documentation pass.

## 2026-09-04 (ADR-107) — the cache could only say "this TOKEN is dead", and the question was "this PERSON changed"

**Context.** Three partners have asked for the same thing and each built the
same workaround: a hand-rolled `user → live jtis` index in Redis, so a demoted
admin's access token can be killed before it expires. The window is
`access_ttl_seconds`, **900s** by default, and inside it a just-demoted admin
can call `POST /users/{id}/role` and re-promote themselves.

The SDK already ships `RevocationCache` (ADR-041). It looked like the answer and
is not: it is a **jti denylist**, and it serves logout for exactly one reason —
the user presents their own token, so the SDK holds the jti at the moment it
needs to deny it. An admin demoting a colleague holds neither that colleague's
token nor its jti. **Demotion is not a missing feature of that cache; it is
structurally inexpressible on a jti key**, whatever the interface is called.

**Options.**

1. *Widen `RevocationCache` with a subject method.* Rejected. Partners have
   their own implementations behind it. Adding a method breaks Go at compile
   time — loud, and recoverable — and breaks **ts and Java at runtime,
   silently**: a duck-typed object simply lacks the method, demotion never
   fires, and nothing is observable. A cache that reports nothing is a failure
   this workspace has now recorded three times.
2. *Publish a revocation feed from the issuer.* Rejected for v1: an issuer
   round-trip on the hot path of every authenticated request, to close a window
   that a local marker closes just as well.
3. *A second, subject-keyed cache beside the first.* **Chosen.**

**Decision.** A new `AuthorityCache`, keyed by `sub`, storing a `notBefore`
timestamp; `RevocationCache` untouched and still serving logout. One partner
method, `notifyAuthorityChanged({subject, intent})`. A new `token_stale` 401.
The client refreshes once and replays.

**What the design is actually built against, and it is not the 900s window.**
The obvious implementation stamps "stale as of now" from the *partner's* clock
and compares it against `iat`, stamped by the *issuer's*. Two seconds of forward
skew and the freshly-minted token fails the same check → refresh → fail →
refresh, from every replica, aimed at the mint endpoint. **That loop is a worse
outcome than the window it closes.** So two guards, and they are the
load-bearing part of the change rather than a hardening pass: the marker is
stamped at `now − 30s` (erring early costs one harmless extra refresh and can
never put the marker in the issuer's future), and a forced refresh is honoured
**at most once per token** — a second `token_stale` on a token that refresh
itself produced is a hard failure. Every SDK carries both, with a test that
reproduces the loop and asserts the second mint does not happen.

**Tradeoffs accepted.**

- **A timestamp, not a flag**, because a flag cannot self-heal: it would reject
  the REFRESHED token too, locking the user out for the entry's whole TTL and
  turning a routine demotion into an outage. The test that matters most in this
  change is the one asserting the refreshed token passes the marker that caused
  the refresh.
- **`sub` is per-MEMBERSHIP on this platform, not per-person.** That is a
  feature — demoting someone in org A leaves their org B token alone, the right
  blast radius, for free — but it now leaks into an API a partner calls by hand,
  and a partner passing an identity id propagates nothing at all. Docs say it in
  the same breath; "disable this human everywhere" is out of scope for v1 and is
  one call per membership.
- **Demotion does not evict the session**, so the notify method takes an
  explicit intent rather than inferring one. A method that guessed would
  eventually guess "log them out" on a routine role edit.
- **Out-of-band changes stay stale for up to `access_ttl_seconds`** — the
  console, the CLI, a partner's own back-office. Stated as a limit rather than
  left to be discovered, and **that** is the number to quote publicly, not the
  ~0 on notified paths.
- **Multi-replica partners must run a shared backend.** Unavoidable given a
  partner-local cache, and it cannot even be made loud: the SDK cannot detect a
  second replica. The in-memory default is silently wrong there.
- **A new 401 enters the wire contract.** Old clients that collapse every 401 to
  "sign out" will sign users out on *promotion* until they upgrade — which is
  why all four surfaces ship together and why the code is announced before
  release, not after.

**A premise of the ADR was wrong, and it is recorded rather than quietly
fixed.** D2 argues the widening would break "ts and Java at runtime, silently".
Measured with `/usr/bin/grep` over `java/src/main`: **Java has no
`RevocationCache` at all** — it was never implemented there, so there was
nothing to widen and nothing to break. The conclusion survives (two keys, two
lifetimes, two questions), but the argument over-claimed by naming a language it
had not checked. The finding is worse than a bad citation: Java partners have no
stop-the-bleed on logout either, which ADR-107 does not close. Filed in
`TODO.md`.

**Nothing in the issuer changes.** That is the point of the shape: the partner
platform implements none of the mechanism.

## 2026-09-03 (derived claims, lanes) — the guard that was a COMMENT found three call sites; the guard that is a PARSER found five

**Context.** ADR-107 (issuer `docs/adr/107`) cannot ship its promotion half
until every mint carries `product_roles` and `scope`: a forced refresh that
does not re-resolve them hands back a token exactly as stale as the one it
replaced. So this was a prerequisite, not a follow-up.

### RCA

**Symptom.** `AuthClient.OTPLogin` and `AuthClient.MFAVerify` (and
`MFAVerifyOTP` through it) returned a session whose token carried **no
`product_roles` and no `scope`**. For an ADR-097 partner that token is read as
"no granted authority" and their own gate denies the holder everywhere — on the
MFA lane, immediately after the user passes a second factor.

**Root cause.** `mintProductRoles` was called from the lanes someone had
enumerated, and the enumeration lived in a code comment:
`middleware_derived_claims_test.go` opened with *"three call sites — Login,
CompleteLogin, PasswordLogin"*. That sentence was accurate when written. Two
lanes were added afterwards and the comment was not, so every existing test
stayed green while the surface it described stopped matching the code.

**Why it wasn't caught.** Every test asserted the CLAIM ("a login carries
`product_roles`") on a lane that already worked. None asserted the SET. The
file even warns about this — *"an assertion that a login carries the claim
passed throughout the entire life of the bug"* — and then pinned the lane list
in prose two paragraphs above.

**Fix.** `go/derived_claims_lanes_test.go` derives the subject list from the
package AST: every function returning a `*Session` must REACH
`mintProductRoles` (reachability, so a delegating lane like `MFAVerifyOTP`
counts), with an exemption map that is deliberately empty. `OTPLogin` and
`MFAVerify` now mint; `MFAVerify` also gained the tenant/user normalisation
every other lane already did, without which the handler would have had no user
id to resolve against. Ported behaviourally to ts and java, and the prose lane
list is deleted rather than corrected.

**Prevention.** The set is computed. A sixth lane fails the guard on the day it
is written. Same rule as the issuer's `TestRoleWriteSitesAreReviewed`.

**The finding worth keeping.** The defect report — written by a partner's
engineers off a careful reading of the same three-call-sites comment — named
**one** lane. The parser found **two**. Neither the report nor the comment was
careless; both were hand-maintained lists, and the second lane was invisible to
anyone who trusted the first. *That* is the argument for deriving a subject
list, not tidiness.

**Non-vacuity, checked in both directions.** All four Go tests, all three TS
tests and all three Java tests were run against the PRE-FIX source and confirmed
FAILING — on a copy of the tree, never by reverting the shared checkout. The
guard also refuses to run if it parses no files or finds fewer than four lanes,
so a broken walk fails as a broken walk rather than as a pass.

**Also corrected here.** `TODO.md` carried this item as "Not started" while the
refresh half of the same seam was already shipped and tested in all three
languages. A stale TODO in that direction costs a rebuild of working code; it is
replaced with its closed state. A partner reported the MFA lane and have not yet
been told it is fixed, nor that a second lane was found beside it.

## 2026-09-03 (pagination, later) — the two input codes, and proof that a re-packed tarball does not propagate

**Follow-on to the entry below**, once the issuer's stricter pagination
validation landed.

**Two codes, not one, and they are registered.** `invalid_cursor` and
`invalid_limit` (both `400`) are now in all three taxonomies. Two rather than
one because the caller's correction differs — `invalid_cursor` means RESTART THE
WALK, `invalid_limit` means FIX YOUR CONSTANT — and the repo's taxonomy is
already per-cause. Registration is the whole point: an unregistered code reaches
`RealmError.Code` only via the envelope siblings, so a Go caller would read a
bare `bad_request` while ts and Java saw the precise string. `go/v0.52.0` shipped
four ADR-101 codes missing from the taxonomy and callers could not branch on
them; each language now also has a test asserting the code ARRIVES, not merely
that the constant exists. `scripts/taxonomy-parity.py` holds at 73/72/73 with
its one pre-existing reviewed exception.

**The `limit=0` hazard was checked at the WIRE, and all four languages were
already safe.** The concern was real: `limit=0` is now a `400` where it was
previously absorbed into the default of 50, and Go's `PageOpts.Limit` is an
`int` whose unset value IS zero. But every transport guards it — Go on
`opts.Limit > 0`, TS and web-admin on `v !== undefined && v !== null && v !==
""`, Java on `e.getValue() == null` plus an empty-string check. Verified by
capturing the actual serialised URL rather than reading the code: a bare
`.page()` produces `/sources?platform_id=…`, `/tenants/t1/service-accounts`,
`/tenants/t1/users/u1/user-api-keys` and `/platforms/…/api-keys` — no `limit`,
no `cursor`. Tests now pin this per language across all four converted methods,
and each includes a non-vacuity assertion (the `platform_id` that IS sent), so
"no limit in the query" cannot pass because no query was built at all.

*An explicitly-supplied `limit: 0` still goes on the wire in TS and Java and
will now `400 invalid_limit`.* That is deliberate and left alone: the caller
asked for something meaningless and gets a coded refusal naming the fix. Go
cannot distinguish it from unset and omits it, which is the only thing an `int`
field allows.

**The correction worth recording: re-packing a tarball at the same filename does
NOT propagate, and I proved it the hard way.** `@realm-id/web-admin` `0.14.0`
had not been published anywhere, so re-packing it with the new codes looked
safe. It was not. `ui/web` pins by filename AND npm honours the lockfile
`integrity`, so after `npm install`, `npm install --force`, and deleting
`node_modules/@realm-id/web-admin` entirely, the INSTALLED bundle still lacked
both codes — npm kept serving the old content from its content-addressed cache.
This is `reference_vendored_sdk_drift` reproducing exactly, and "the version was
never published" is not an exemption: the pin is enforced against the FILENAME
and the hash, not against a registry. The fix is the rule as written — bump to
`0.15.0`, new filename, re-vendor.

The verification method changed as a result: the check is now `grep` of the
INSTALLED `node_modules/.../dist`, not of the packed tarball. The packed tarball
was correct at every point above while the installed one was stale, so checking
the artifact you just built proves nothing about what the app compiles against.

## 2026-09-03 (pagination) — four list methods threw the envelope away, and the doc comments promised otherwise

**Problem.** Three consecutive issuer releases added real SQL pagination —
S4 `GET /sources`, S5 service-accounts, S6
`GET /tenants/{tid}/users/{uid}/user-api-keys` — and every field they added was
discarded before an SDK caller could read it. `SourcesClient.List` returned
`out.Items`; the TS twin returned `raw?.items ?? []`; Java built an `ArrayList`
off `raw.get("items")`. A caller could neither page nor DETECT truncation, so
from any consumer's point of view the three releases were invisible and the
lists silently stopped at one page. All three languages' doc comments still said
they returned **"every"** source / service account / key, which those releases
had made false.

**The sweep found a fourth, and that is the finding that matters.** The report
named three endpoints; `apiKeys.list` (`GET /platforms/{id}/api-keys`) had the
same defect, and its own doc comment already SAID so — *"the issuer returns a
paginated `{items, next_cursor, total}` envelope"* — immediately before throwing
it away. A fifth copy lived in `web/packages/admin/src/api-keys.ts`, which
deliberately overrides the bundled client, so fixing `ts/` alone would have left
`ui/web` on page one. Four endpoints across three releases is not three
accidents; it is the shape of the list surface, which is why the fix is at the
surface (`Page`/`Paginated`) and not per method. The next paged endpoint now
inherits the honest behaviour instead of the defect.

**Decision — the pager, not the array.** All four now return the existing
per-language pager rather than a slice, matching what `tenants`, `origins`,
`invitations`, `federationBindings`, `driftReviews` and `contactVerifications`
have returned for releases: Go `*Paginated[T]` (`.Page(ctx, opts)` + `.All(ctx)`
as `iter.Seq2`), TS `Paginated<T>` (`AsyncIterable` + `.page(opts)`), Java
`Paginated<T>` (`stream()` + `page(opts)`). Nothing new was invented — the
convention already existed and these four were the outliers.

**`has_more` is added to the envelope in all three languages, and it is the
terminator.** Swagger marks it required on exactly these newer schemas and says
it is not derivable from `items`: a page that fills to the limit may or may not
be the last, and `total` is an estimate on some endpoints. It is also now what
STOPS the page walk, ahead of `next_cursor` — a server answering a stale
non-empty cursor with `has_more: false` has said stop, and before this
`next_cursor` alone could loop or over-read.

- **Absent is not false.** `has_more` is newer than the envelope, so the wire
  carries three states. Where the key is missing the SDKs derive the flag from
  `next_cursor`, which is exactly right for every pre-`has_more` endpoint — they
  emit a cursor precisely when another page exists. Resolving that once at the
  edge (Go's `pageEnvelope.page()`, TS's `readPage`, Java's `PageReader`) means
  `Page.hasMore` is a plain bool every caller can trust, rather than an
  `Option` every caller would mis-handle.
- **No `omitempty` on the way out.** `has_more: false` is a real answer ("this is
  the last page"); an absent key is not.

**Tradeoffs, taken deliberately.**

- *This is a breaking public API change on four methods per language.* It is a
  compile error with an obvious fix, against a silent wrong answer. SPEC §7 §
  `listSessions` records the same call being made for `0.40.0` and the same
  reasoning: a compile error beats the same call quietly returning a different
  number of rows.
- *The per-endpoint tolerances are gone* — `decodeUserAPIKeyList` and
  `decodeAPIKeyList` (both languages) accepted a flat array and, for api-keys, a
  legacy `{api_keys}` envelope. SPEC §7 locks the wire and the shared readers
  reject anything else with a `server_error`; a tolerance that only two of
  sixteen list endpoints had was the thing letting them drift from the rest.
  A malformed body now surfaces as an error instead of reading as "this user has
  no keys", which is a different and misleading fact.
- *`ServiceAccountList` (Go) is kept and marked deprecated* rather than deleted,
  so an existing type reference still compiles.

**Guard: a decode → RE-ENCODE round trip, in each SDK.** This is the specific
test this class of bug needs, and the reason is on the record. A decode-only
assertion ("the field arrived") passes whether or not the field is carried
onward — which is precisely how `go/v0.53.0` deleted `credential_methods` from
discovery: the BFF DECODED discovery into an SDK type and RE-SERIALISED it, and
every layer's own suite was green because nothing spanned the trip. So each
language gained a public re-encoder (`Page.MarshalJSON` via struct tags in Go,
`writePage` in TS, `PageWriter` in Java) and a test that round-trips a full
envelope and asserts every wire key survives, plus one pinning `has_more: false`
as an explicit false rather than a dropped key. The Java assertion compares
through JSON **text**, not two in-memory trees: Jackson distinguishes `IntNode`
from `LongNode`, which is a decoding artefact and not a wire difference — the
first version of that test failed on exactly that and would have been noise.

**SPEC first, then the fan-out.** §7 now documents `has_more`, the
absent-derives-from-cursor rule, the terminator precedence, "a list method
returns the PAGER, never a bare array", and the round-trip requirement. Per the
repo convention, the spec moved before the code.

**Deliberately NOT done.** No error-taxonomy entry for the stricter
`limit`/`cursor` validation being built concurrently in `issuer/` — that code
string is not settled and inventing one would put a wrong constant in three
published SDKs. Nothing here blocks adding it. No version bump on `ts`/`go`/
`java` and no publish; `web-admin` alone went `0.13.0` → `0.14.0` because
`ui/web` pins it as a vendored TARBALL BY FILENAME, and re-vendoring changed
content under an unchanged version is the pin-masks-the-fix trap that produced a
live Microsoft-login bug once already.

## 2026-09-01 (derived claims) — the handler ran on three lanes and all three were logins

**The problem.** A partner asked one narrow question — does `scope` survive a
refresh that does not re-request it? — and the answer was no. Tracing the fix
found the larger defect underneath it: `mintProductRoles` had exactly three call
sites, `Login`, `CompleteLogin` and `PasswordLogin`, and **all three are login
lanes**. Nothing resolved on refresh. `Token` forwards only what its caller
passes, and `middleware.go` refreshed with `{RefreshToken, TenantID,
CustomClaims}`.

So `product_roles` — a claim a partner had adopted and shipped that same day —
was dropped one access-TTL into every BFF-fronted session, silently, as an
absence rather than an error.

**Why it survived review.** `product_roles.go` states the correct contract in
writing: *"It runs on EVERY mint, refresh included, and nothing caches."* The
contract was right; one lane did not honour it. Nothing compared the two, and
every test asserted the claim on a LOGIN — which passed throughout the entire
life of the bug. **The lane was the subject, and no test had the lane as its
subject.**

**Decision 1 — one mechanism for both claims, not a `Config.Scopes` beside a
broken `ProductRoles`.** Shipping the scope handler alone would have satisfied
the partner's request and left the live defect standing next to it. The two
claims answer different questions (`scope` is granted authority, `product_roles`
is a name) but they have the same freshness requirement, so they get the same
seam.

**Decision 2 — resolve AFTER the mint on the refresh lane, and pay a second
round trip.** A handler needs a user id; the refresh lane holds a refresh token
and the subject lives in the access token it does not have yet. So: mint → read
the subject locally with `peekJWTUserFields` (no network) → resolve → re-mint.
*Rejected:* peeking the subject off the EXPIRING access token to save the trip.
It reads a token we are explicitly not verifying — its expiry is the reason we
are there — and assumes the caller still holds it.
**Confirmed by the partner the same day, with a better reason than ours:** their
BFF runs in COOKIE MODE, refreshing with `credentials: 'include'` and no
`Authorization` header, so at that point the expiring access token is not in hand
at all. The rejected option is not merely more expensive for a cookie-mode BFF —
it is **impossible**, because there is no `sub` to read. That is likely the
common partner shape rather than an edge case, which retires the option rather
than trading against it. A refresh is not on a human's
critical path the way a login is, so the round trip is the cheaper mistake.
The cost is opt-in: with no handler configured the lane still mints exactly
once, and **a test asserts the COUNT**, because a body assertion would let the
extra call creep back in unnoticed.

**Decision 3 — an error refuses the mint rather than minting without the
claim.** This matters more for `scope` than for `product_roles`: a token minted
without granted authority reads as "denied" to every gate, so a transient blip
in a partner's role store would become an authorization outage that our logs
record as a clean `200`. Same rule `ProductRolesError` already stated.

**Decision 4 — do not harmonise the nil/empty rules.** `product_roles` and
`scope` key on emptiness; `role_permissions` keys on nil, because an empty
non-nil list is a real instruction the issuer answers with a `403`. Three claims
on one request with two different rules looks like an inconsistency and is not.
It is now stated in the handler doc, the changelog and a test.

**What the partner's report got wrong, and why it mattered.** They cited
`auth.go:924` as being inside `Token`. It is inside `PasswordLogin`. Their
conclusion — that `Token` does not resolve — was right, but checking the
citation rather than accepting it is what exposed that *no* lane resolves on
refresh, turning a future blocker into a live defect. Verifying a claim you
agree with is worth the thirty seconds.

**Cost.** The go SDK moves `0.53.1` → `0.54.0`. ts and java must follow or the
parity claim is false.

### Java port (`0.43.1` → `0.44.0`) — three forks Go did not have

The semantics are the Go ones, unchanged. What needed deciding was Java-shaped.

**J1 — `enrichRefreshMint` is PUBLIC, because Java has no cross-package
internal.** Go's is unexported and `middleware.go` sits in the same package.
`RealmFilter` lives in `dev.realmid.sdk.middleware` and `AuthClient` in
`…​.auth`, so the seam had to be published or duplicated. Publishing it is the
better of the two: a partner running their own refresh lane (rather than our
filter) needs exactly this call, and hiding it would have re-created the very
gap this fixes — a resolution path reachable only from code we wrote.

**J2 — a THIRD private JWT peek, not a JWT library.** `TokensClient` peeks
`jti`+`exp`, `PlatformTokenManager` peeks `iss`; both are private methods on the
class that needs them and neither was reachable. `JwtPeek.subject` is
package-private in `…​.auth` and uses Jackson, already an `api` dependency.
Consolidating all three is worth doing and is NOT worth doing inside a fix for a
live defect — it is filed, not done here.

**J3 — additive only, because in Java a breaking change hides in a
constructor.** `UserAPIKeyWrite`'s canonical constructor did exactly that in a
recent release. So: `AuthClient` gains a 5-argument constructor and KEEPS the 3-
and 4-argument ones, `Realm.Builder` gains `scopes(...)`, and no record
component moved — `TokenRequest` already carried both `scope` and
`productRoles`. Nothing here is source- or binary-breaking.

**Not ported, deliberately: `TokenManager`.** Go leaves its equivalent alone and
so does Java. It is the single-identity daemon lane — one refresh token held
out-of-band, no browser, no session — and the derived claims belong to the
human-session lane the middleware fronts. A partner who wants them there calls
`enrichRefreshMint` themselves. Saying this out loud matters: an unexplained
asymmetry between two refresh paths is exactly what the next reader would
"fix" in the wrong direction.

**The Java RED was lane-specific and was confirmed before any implementation.**
Eight of eleven new assertions failed, and the two that carry the whole point
failed with the message they were written to print: *"the product_roles handler
was never called on the REFRESH lane"* and *"the scopes handler was never called
on the LOGIN lane"*. The three that were green from the start are the
absence-and-cost guards (`noHandlerMintsExactlyOnce`,
`emptyOrNullResultMintsNoClaim` ×2) — they exist to catch the FIX over-reaching,
not the bug, so green-before-and-after is their correct history.

## 2026-08-31 (ADR-102/105) — `login` mints now, and the parity hole that made it possible to get wrong

Four ADRs land in the SDKs together (102, 103, 104, 105). Two of them change the
SHAPE of the SDK rather than adding to it, and those are what this entry is
about.

**ADR-102 D10 makes `login` MINT, and it is a changed entry point rather than a
new one.** A `loginAndMint` alongside the old `login` would have been
non-breaking — and would have left the default wrong. Every consumer who never
knew to re-mint would keep the role-blind token, which is the exact failure the
ADR exists to remove. C0.1's bar says favour the paved path over the
additive-but-ignorable one, so `login` moves and the change is announced.

**The multi-tenant branch does NOT mint, and the reason is a silent failure
rather than a preference.** The handler is `(tenantId, userId) -> roles`; on a
login that resolves several tenants there is no tenantId to pass it. The
tempting shortcut is `selectTenant`, which every SDK already has — and it falls
back to `tenants[0]` when nothing is preferred, so wiring the branch through it
would mint for an ARBITRARY org and resolve THAT org's roles. Not an error: a
wrong answer. Every SDK's test therefore chooses `t2` and not `tenants[0]`, so an
auto-pick is visible rather than coincidentally right.

⚠️ **The parity hole had to be closed FIRST, and finding it is the reason this
entry exists.** `Session.NeedsTenantChoice`, `SelectTenant` and
`TenantRef.MFARequired` existed **only in Go**. D10's multi-tenant branch depends
on all three — it is precisely the surface that tells "unminted because MFA"
apart from "unminted because several tenants" — so TS and Java could not have
implemented D10 correctly without them. A hand-mirrored surface with a hole in it
is how the hole survived four SDK releases; the fix is to port them, and the
lasting fix is that the drift tests must be RUN with a sibling `issuer/` present
or they skip and report nothing. They were run that way here: TS 8 passed / 0
skipped, Java 268 tests / 0 skipped with the 4 drift cases among them.

**D11's error handling is the same house rule three times over.** A failing
handler retries (3 attempts, ~50ms then ~150ms) and then REFUSES the mint. It
does not mint an empty claim, because "this principal has no product roles" is
indistinguishable from the truth for a principal who genuinely has none — a
silent under-grant that surfaces as a 403 storm in the PARTNER's product with a
200 in our logs. ADR-097 D3 turned a silently dropped claim into a 400 for this
reason; `otpsvc.Issue` fails the whole call rather than reporting success on an
undelivered OTP. And the failure is a distinct SDK error wrapping the partner's,
never a `RealmError`: "your role handler failed 3 times" and "RealmID refused
your mint" are different incidents and must not look alike in their logs.

**The retry policy is what makes side-effect freedom a CONTRACT.** Retrying is
only legal because the handler is specified as a pure read, so every language's
doc comment says it is called an unspecified number of times per mint and must
not write, bill, audit or emit. A partner who logs "role resolved" inside it will
see triple entries and be right to call it a bug.

**Where the handler is wired differs by language, and one of them departs from
ADR-102 D3's letter.** D3 said "Go functional option per `WithRefreshSink`". In
this SDK `WithRefreshSink` is a *TokenManager* option because TokenManager takes
options; `Realm` does not — it takes a `Config` struct, and every other
realm-level hook (`Revocation`, `Clock`, `Logger`, `HTTPClient`) is a field on
it. The precedent that matters is the one for a REALM-level hook, so
`Config.ProductRoles` is the field. TS follows its config object and Java its
`Realm.Builder`, both as written.

**Java returns a new Session where Go and TS mutate one.** `Session` is a
`record`; the contract is identical and only the idiom differs, which is worth
saying out loud because the cross-language SPEC otherwise reads as if all three
mutate.

**ADR-105 deletes `orgScope`/`orgIDs` from four surfaces, and zero rows is not
zero surface.** Prod held 0 `user_api_keys` rows when it was measured, which is
what makes this a deletion rather than a deprecation — but the SDK TYPES break
regardless, and Java's is source-breaking on the canonical `UserAPIKeyWrite`
constructor. The `capped`/`uncapped` factories, which is what every caller should
already be using, are unaffected. The `OrgScope` constant class is deleted
outright rather than deprecated: a constant for a mode the server no longer has
is a value that can only produce a 400.

**One ADR-100 property went with it, and it had to be decided rather than
inherited.** The empty-intersection refusal stays a 403 and the narrowing still
happens — but the error's per-org PROPERTY is gone. It named the org because the
narrowing was per-org and the identical request would succeed against a different
tenant, and with one org per key there is no other org to point at. Keeping the
sentence would have advertised a "try another org" recovery that does not exist.

## 2026-08-31 (publish, later) — the tags were re-cut after all, and the reason I predicted a red run was wrong

**Supersedes the entry below on its central claim.** That entry says the tags
stayed put and recorded the tag/artifact delta as permanent. Both tags were
subsequently re-cut, with the user's approval, onto `2c5bf1e` — the commit the
artifacts were actually built from. `ts-v0.45.0` and `java-v0.42.0` now name
their own artifacts. `go/v0.52.0` was never moved and never will be.

**What re-running the publishes actually did.** `publish-npm` skipped every
package as designed (`already published — skipping` for ts, core, react,
bff-realmid, admin). `publish-maven` was the interesting one.

**The prediction was wrong, and it was wrong twice.** It was stated that
re-pushing `java-v0.42.0` would re-upload coordinates Central already holds,
Central would reject the duplicate, and a permanently red run would attach to a
tag whose release had succeeded — the argument `verify-go-release.yml`'s header
makes about gates people learn to ignore. That was asserted from reading the
workflow, not from testing it. Then, when the run went green, it was suggested
that the artifact may have been REPLACED, which was the opposite error.

**Measured.** The re-cut tag points at `2c5bf1e`, which PREDATES the guard
commit, so the re-run executed the OLD unguarded step. Gradle reported
`:signMavenPublication`, `:publishMavenPublicationToMavenCentralRepository` and
`:releaseRepository` all executed and `BUILD SUCCESSFUL`. And every file under
`dev/realmid/sdk/0.42.0/` still carries its original `2026-08-31 13:35`
timestamp — zero files stamped after the 15:24 re-run. Central accepted nothing
and rejected nothing. Immutability held; the deployment was a silent no-op.

**So the guard is kept for a weaker reason than it was added for**, and both the
workflow comment and the changelog now say so. It does not prevent a failure. It
converts a silent no-op into one logged, deterministic line, and avoids spending
a build-sign-upload cycle on an outcome that depends on the Portal's tolerance
for a republish — which is not a contract worth relying on in either direction.

**The lesson is the session's own, applied to itself.** Twice today the
conclusion came from reading an artifact — a changelog line, a workflow file —
rather than from exercising the thing. That is the same failure as the SDK tests
that asserted `role_id` was sent and stayed green while the call 400'd in
production. Reading the code tells you what it says; only running it tells you
what it does.

## 2026-08-31 (publish) — the changelog gate fired before any registry saw an artifact, and the tags stayed put

**Problem.** `go/v0.52.0`, `ts-v0.45.0` and `java-v0.42.0` were pushed to release
the breaking `integrations.install()` fix. The Go tag verified and published; the
other two failed within seconds at `changelog-hygiene.sh`. The root
`CHANGELOG.md` carried the entry, but `ts/CHANGELOG.md`, `java/CHANGELOG.md` and
`web/packages/admin/CHANGELOG.md` did not — and the gate checks the per-package
files, which is the whole reason it exists (three packages lost history to that
silence before it did).

**The gate's placement is the decision that paid off here.** It runs BEFORE the
publish steps, so nothing reached npm or Central: the failure was a docs commit
away from fixed, not an immutable-artifact problem. `go/v*` has no such luxury —
there the tag IS the release — which is why its equivalent check is a
post-publish verification with "ship the next patch" as its only remedy.

**Options weighed for the re-release.**

1. *Delete the remote tags and re-cut them at the changelog commit.* What the
   `publish-npm.yml` header explicitly sanctions ("a lightweight tag here is
   still fixable... because no registry has seen the artifact yet").
2. *`workflow_dispatch` from `main`.* Both workflows support it; it checks out
   the default branch and SKIPS the annotated-tag check by design, because a
   dispatch has no tag to check.

**Decision: (2).** Not on merit — (1) is the tidier provenance — but because
deleting a remote tag was refused by this environment's permission layer, and
working around a denial to get a tidier tag is not a trade worth making. The
dispatch published from `main`, one commit ahead of the tags.

**Tradeoff, stated so nobody re-derives it from a confusing `git show`.**
`ts-v0.45.0` and `java-v0.42.0` point at `ebd4b40`; the artifacts on npm and
Central were built from `2c5bf1e`. The delta is **the three changelog files and
nothing else** — no source, no `package.json`, no `build.gradle.kts`. The
published versions are what the tags name. If the tags are ever re-cut, move
them forward to `2c5bf1e`; never re-point a `go/v*` tag, which the proxy has
already cached.

**Verified, on the registries rather than on the green tick.** npm serves
`@realm-id/sdk` `0.45.0` and `@realm-id/web-admin` `0.12.0`; the published
`web-admin` tarball bundles `@realm-id/sdk` `0.45.0` and its compiled
integrations module contains **zero** occurrences of `role_id` — the absence
asserted, not just the presence of `permissions`. The Go proxy serves `v0.52.0`
carrying `const Version = "0.52.0"`.

## 2026-08-31 (integrations) — the test asserted the wire shape, so the wire shape could rot

**Problem.** `integrations.install()` sent `role_id` in go, ts and java while the
issuer has required a `permissions` list since ADR-101 D7. The call answered
`400 permissions_required` in production, in every language, and no one noticed.

**Why no one noticed is the point.** The SDK tests asserted the request body was
`{integration_id, role_id}`. They were green throughout. A test written against
the implementation ratifies whatever the implementation does — so when the
server moved, the test moved with the client and away from the truth. This is
the same shape as the mailer that sent nothing for two weeks while its tests
asserted `Send` was called.

**Decision.** Fix the wire shape in all three languages, and change what the
tests assert: `permissions` present AND `role_id` absent. The absence assertion
is the load-bearing half — a client sending both fields would satisfy a
presence-only check while still being wrong.

**Also decided: register the codes, do not just add sentinels.** An unmapped code
collapses to `bad_request`/`forbidden`, so a sentinel without registration
exists and never fires. Three of the four codes had no sentinel anywhere;
`install_grants_nothing` additionally turned out to be a MINT refusal that the
docs had filed under install.

**Kept deliberately.** `role_not_service_typed` and `role_not_installable` are
dead — the issuer emits neither — but the symbols stay, documented as dead.
Deleting an exported symbol is a second breaking change that buys nothing.

**Scope note.** `web-admin` bundles its own `@realm-id/sdk`, so it shipped the
same broken call and its wiring test passed *because* it resolved against the
stale vendored copy. Fixing `sdk/ts` alone would have left the published
`web-admin` broken and green. It was re-vendored in the same pass.

**Not established.** Whether any partner actually hit this. Failed installs
write no audit row (the audit is emitted after the refusal returns), so the
database cannot answer it; only the Cloud Run request log can. Queued in the
umbrella repo's TODO with that limitation stated, because the obvious query
returns zero and reads as "nobody was affected".

## 2026-08-31 (docs, still later) — the partner guide's siblings had never been audited at all; one had never once been true

**Problem.** The partner-guide audit (previous two entries) covered ONE of the
seven partner-facing documents. Its six siblings — `integration-guide.md` the
largest — had never been checked against the code, and `sdk/CLAUDE.md` already
warned the two big guides overlap unreconciled. Audited claim-by-claim against
the issuer source and the four SDK trees, the drift split into three kinds:

- **The platform moved.** `integration-guide.md` still taught opt-in BFF mode
  (`require_bff_login` — ADR-088 deleted the key and made the escort
  unconditional), partner role authoring as a MANDATORY bootstrap step
  (ADR-101: `403 role_authoring_retired`; the fix names scopes), a
  `default_invitation_role: "viewer"` example (`viewer` is gone),
  role-based integration installs (ADR-101 D7: a stated `permissions` list),
  owner-by-invitation (`owner_not_invitable`; owner is REQUIRED inline on
  tenant create), identifier mutation and invite-time collision checks as
  roadmap (both shipped — `updateContact`, `409 identifier_collision`), and
  email/phone/display_name as token claims (never minted; `mfa_at`/`scope`/
  `token_class`/`permissions_cap` are). `dual-token.md` classified the platform
  token by `scope: "platform"` (moved to `token_class`, ADR-097).
  `operations.md` pinned a compatibility matrix ~37 releases stale and carried
  a private-repo link for a doc that has lived beside it since 2026-08-28.
- **Never true.** §8.3's rate-limit table (per-key throttles, admin-REST
  per-realm budgets, numeric limits) matches nothing in the issuer, which has
  exactly ONE limiter: per-IP 5 req/s burst 20 on the public auth surface.
  Same class: `invitation_exists`, `tenant_locked_session`,
  `missing_platform_token`, `unknown_origin` (codes that exist nowhere),
  `realmid.Identifier{Phone:}` / `ErrInvitationExists` / `realmid.WithClaims` /
  `*realmid.Verifier` / `realm.identity.me()` / `@realm-id/sdk/browser`
  (symbols and subpaths that exist nowhere), and a "test issuer shipped with
  the SDK" that is not shipped.
- **The SDKs lag the issuer, and the docs were teaching the lag as truth.**
  All three `integrations.install()` clients still send ADR-101's retired
  `role_id` body, which a current issuer answers with `400
  permissions_required`. The docs now teach the issuer contract with an
  explicit lag warning; the SDK fix is filed in `TODO.md`.

**Decision.** Same rule as the partner guide: fix forward, never silently —
every correction states what changed and when, so a partner holding an old
copy can diff their mental model; a claim that was never true says so.
Customer names that had leaked into this PUBLIC repo's examples were
anonymized in the sections already being rewritten. Every fix was verified
against the enforcing source (issuer request structs and gates, the four SDK
trees), not against another document.

**Not changed.** What verified clean stayed: `middleware.md` (defaults, 412
translation, glob rules — all match `middleware.ts`/`.go`/`RealmFilter`, one
MFA-freshness paragraph updated), `error-reference.md`'s verifier and
auth-flow tables (every code present in `go/errors.go`), `dual-token.md`'s
TTL/caching/logging claims (match `platform-token-manager` and the issuer's
1..900 s bound), §8.6's audit taxonomy and 400-day retention, §9.5's cap
model, and the §4.5 sessions note (already fixed 2026-08-21). The
overlap-reconciliation of the two big guides remains open in `TODO.md` — this
audit made them agree with the CODE, not yet with each other in structure.

## 2026-08-31 (docs, later) — the full audit: the partner guide had drifted from the code wherever the code had moved

**Problem.** The `scope`-on-login defect (previous entry) was found by accident,
so the whole of `docs/partner-integration-guide.md` was audited line-by-line
against the issuer source and the three published SDKs on the working
assumption that it was not alone. It was not. The drift clustered exactly where
the platform had moved since the guide's "current as of v0.39.0" stamp:

- **§6 documented the wrong SDK.** The `realmid.Client` / `realmid.Verifier`
  tables described the issuer repo's *internal* SDK — a private import path,
  an `AuthenticateUser` that calls the deleted `/auth/user-token`, an
  `Introspect` the issuer has never exposed over HTTP, and `StaticKeys` /
  `RevocationChecker` / `CacheTTL` options the published
  `github.com/Realm-ID/sdk/go` does not have.
- **§4(a) put `custom_claims` on `/auth/login`**, where the field has been
  inert since its 2026-07-01 sunset, and never mentioned the
  `access_token_custom_claim_keys` allowlist — which defaults to empty, so the
  documented flow would 400 (or no-op) for every partner who tried it.
- **§7.2/§7.3 told migrating partners to pass `starter_roles`**, which
  ADR-101 turned into a hard `400 starter_roles_retired` on realm create —
  step 1 of the migration checklist was an outage.
- **§6.4/§6.5 pre-dated ADR-091**: it taught that an owner-bound api key
  mints a service-class credential (now `400 invalid_user_for_api_key`), that
  the create request's `scope` is cosmetic and its echo always lies (both
  fixed — `400 scope_mismatch`, echo authoritative), that a WIF session is
  implicit-all realm-admin and `mapped_role` restricts nothing (inverted:
  D1 deleted the `scope=platform` short-circuit, the mapped role IS the
  session's authority), and that a WIF-bootstrapped `platform_api` session
  can mint keys (that role deliberately lacks `platform_api_keys:manage`; the
  rotation channel is a `platform_mgmt_api` binding).
- **§8 denied two shipped features** — action-gated MFA (ADR-027, shipped as
  the OTP primitive the same file documents in §6) and automatic domain
  re-verification (ADR-094's worker) — while §6's "not-yet-in-SDK" list named
  four surfaces that are all wrapped, and the X-User-Token table said ts/java
  "not yet" for a surface that shipped 2026-08-02.
- **Four code samples would not compile**: `Token:` for `ProviderToken`,
  `OTPIssueRequest`/extra `tenantID` arg for `IssueRequest`, a `RealmID` field
  `OTPLoginRequest` does not have (twice, Go and ts), plus a CLI verb
  (`api-keys delete`) the CLI does not accept (`revoke`).

**Why it mattered.** This is the document partners integrate from, and most of
these are fail-at-the-partner-shaped: a 400 on realm create mid-migration, an
uncompilable first example, a security posture (WIF blast radius) described as
worse than it is and a mint path described as more permissive than it is.
Every fix was verified against the source that enforces it — the issuer's
request structs, gates and seeded role tables, and the three SDKs' exported
surfaces — not against another document.

**Decision.** Fix prose forward, never silently: where the old text taught a
now-closed behaviour, the correction says what changed and when, so a partner
holding an old copy can diff their mental model. Version claims
(go `0.49.0` / ts `0.42.0` / java `0.39.0` for the scope mint, ADR-089
handling, ts `0.33.0` / java `0.32.0` for `withUserToken`) were checked
against `CHANGELOG.md` and kept. The currency stamp now names the audit date
and issuer version instead of pretending v0.39.0 vintage with one refreshed
section.

**Not changed.** Everything that verified clean stayed in its own voice —
§4.1/§4.2's cap-vs-scope model, the §6.7 refresh-rotation rules, §7.3 import
mechanics, the error-code and TTL tables (all confirmed against
`internal/httpapi` and `internal/realm`), and the §6.6 shared-logic inventory,
whose every named symbol exists in the three SDKs.

## 2026-08-31 (docs) — the guide told partners to send `scope` on a route that never read it

**Problem.** `docs/partner-integration-guide.md` §4 ("Your product's roles live
in your system") ended its worked example with
`realm.auth.login({ ..., scope: scopes, rolePermissions: scopes })`. No SDK has
ever accepted `scope` on `login` — it is absent from Go's `LoginRequest`, from
ts's `LoginRequest`, and from the body ts actually builds — and the issuer's
`loginReq` has no `Scope` field either, only `tokenReq` does. §4.2 of the same
guide documents the correct route. So the guide contradicted itself across 240
lines, and the half a partner reads first was the wrong half.

**Why it mattered more than a typo.** The failure is silent and it is
fail-open-shaped from the partner's side: a TypeScript partner gets a compile
error, but a JavaScript one, or anyone copying the shape onto a raw HTTP call,
gets a `200` and a token with no `scope` claim. Their `ScopePolicy` gate is
default-deny, so every gated route then refuses every user — a confusing outage
rather than a security hole, but one debugged at the far end from the cause.
This is the `signup_mode` / `allowed_domains` shape the issuer's `v0.108.0`
`Warning: 299` header exists to announce, and that header is the only thing
that would have surfaced it.

**Decision.** Correct the snippet to the two calls the design actually
requires — `login` to validate the credential and resolve the memberships, then
`/auth/token` with the refresh token, the selected `tenant_id` and the scopes
from the partner's own role→scope map. Add a note stating the ONE-route rule and
its structural reason (the ADR-041 escort runs on `/auth/token` for every
refresh class, so a user cannot self-assert a scope), and stating the
consequence nothing said out loud before: **the token `/auth/login` mints
carries no `scope` claim at all**, so a backend must re-mint before the user
does anything.

**Also disambiguated.** `rolePermissions` IS accepted on both routes, which is
probably how the two got conflated. It is a different operand for a different
mechanism — ADR-100 narrowing of a user API key's `permissions_cap`, honoured by
`grant_type=user_api_key` alone and inert on every other grant. Passing the same
list as both, as the old snippet did, is ADR-097's "conflating any two of the
three permission-shaped things" in one line of sample code.

**Not changed.** The rule itself. `scope` stays off `/auth/login` — the escort
argument is the reason it is safe to take a partner-asserted scope at all.

## 2026-08-30 (docs) — the two things the SDK can only hand a partner as prose

**Problem.** The dogfooding refactor moved a pile of shared logic out of
RealmID's own console and BFF and into the published SDKs. A partner does not
benefit from a surface they cannot find: nothing in `docs/` named the role
predicates, `ProxyStatus`, `ParseClaimsUnverified`, the envelope readers,
`withStepUpRetry`, or the new web/web-admin resources. And two items could NOT
be shipped as code at all, which is a different problem from "not done yet".

**Decided (1): refresh-token rotation is DOCUMENTED, not shipped (REVIEW B2).**
`api/internal/middleware/refresh.go` holds an algorithm every partner BFF needs
identically — one-time refresh tokens whose reuse revokes the chain (ADR-031),
so: SETNX single-flight per session with a 5s crash-guard TTL, a 5s in-lock
debounce, a 60×50ms poll for the lock loser, and — the part nobody derives —
`context.WithoutCancel` around the mint+persist so a page reload aborting the
XHR cannot leave the session holding a spent token ("reload twice and it signs
me out", RCA 2026-07-01). Shipping it as an interface-based helper in `sdk/go`
was rejected, not deferred: the storage is the partner's, the concurrency is
subtle, and this exact code is on a live prod path where a refactor's blast
radius is every session. A wrong port is worse than no port. It is now
`partner-integration-guide.md` §6.7, written from the implementation rather than
from an idealised version of it, with the tenant-switch variant (no debounce,
poll-then-lock, and the new `sub` on the switched JWT) called out separately
because it is the more exposed path.

**Decided (2): staff-only surfaces get a partner-facing WARNING, not a
removal (REVIEW C2).** The ADR-048 aggregates (`realm.Admin` / `realm.admin`,
SPEC §7.5) and `PlatformNotesClient` are gated server-side on base-realm staff:
a partner can only ever get `403`. They stay in the published packages — the
SDKs are symmetric across runtimes and the RealmID console consumes the same
artifacts partners do — so the fix is that the docs say so out loud, in
`partner-integration-guide.md` §6.6 and beside SPEC §7.5's own text. `notes` had
already moved behind the `@realm-id/web-admin/internal` subpath (W2); this is
the half that reaches a reader.

**Decided (3): the reference BFF's six deviations are FILED as ADR-worthy, not
converged (REVIEW C3).** `api.realmid.dev` not following `BFF-SPEC.md` means the
canonical code path in `@realm-id/web` — the one every spec-following partner
takes — is the path RealmID itself never exercises, so the better-tested path is
the non-canonical one. Converging it breaks `ui/`, the CLI and any partner on
the `bff-realmid` preset; amending the SPEC makes the adapters permanent. That
choice is an ADR, and making it inside a release about something else would
bury it. Recorded in `sdk/TODO.md` § Known contract debt and stated in
partner-visible terms in `web/BFF-SPEC.md` § Reference implementation.

**Also settled while here.** `BFF-SPEC.md` never told a PARTNER's BFF that a
relayed error must preserve BOTH envelope levels — the issuer nests the gate
payload inside `error` (GoFr merges the `Response()` map), while a BFF emitting
its own gate puts it beside `error`. Now normative, in § Conventions, with the
code-less GoFr 401 named in the same place. That TODO item is closed.

**Not done, deliberately.** The two other findings from the review pass —
`web/packages/*` having no CI runner, and `parseStepUp` re-reading the 412
instead of routing through `parseErrorEnvelope` — were already filed in
`TODO.md` earlier the same day. They are left as-is rather than re-filed; a
second copy of an open item is how a list stops being trusted.

## 2026-08-30 (contract) — one key, two levels: settling the SDK error contract before publish

**Problem.** The envelope fix earlier today (`938483b`) left two divergences
standing, both filed rather than settled. Both are BREAKING to change once a
partner consumes them, and every SDK here is unpublished, so "later" meant
"never, at a cost".

1. The preserved non-canonical error code landed under a DIFFERENT key per
   language: go `Details["code"]`, ts + java `details["server_code"]`.
2. On the nested envelope shape ts and java collected only the siblings BESIDE
   `error`; go collected the ones INSIDE it too.

**Decided (1): `server_code`, everywhere; go moves.** Not taste — three checks,
in order. `SPEC.md` and `web/BFF-SPEC.md` name NEITHER key, so the spec could
not settle it and had to be written afterwards (it now has, §3.3). Then: which
name is load-bearing for a consumer that already shipped? `server_code` is read
by `@realm-id/web-admin`'s `isCode()`, `@realm-id/web`'s `membershipActionCode()`
and two console screens (`Sources.tsx`, `ServiceAccounts.tsx`), and is recorded
as the contract in `ui/DECISIONS-ARCHIVE.md`. The go write, by contrast, was
added hours earlier and sits under `## Unreleased` — no partner has ever seen
it, and its only readers are this repo's own `detailCode`/`specificCode`. So one
side of the divergence had four shipped consumers and the other had none.
Renaming the one with none is the whole decision.

The secondary reason is that the two names are not synonyms. `details` carries
envelope siblings VERBATIM, so `details.code` already means "the body literally
stated a top-level `code`". Overloading it to ALSO mean "the SDK preserved
something" made one key answer two questions; `server_code` keeps the synthetic
value distinguishable from the transcribed one. `detailCode` reads `server_code`
first and still falls back to `code`, so a `RealmError` assembled by something
other than `ParseErrorEnvelope` keeps working.

**Decided (2): all three SDKs collect BOTH levels — and this one was LIVE.**
The tempting reading is that nesting is a legacy shape nothing emits. It is the
opposite. GoFr's `createErrorResponse`
(`gofr.dev/pkg/gofr/http/responder.go`) merges every key an error's `Response()`
map adds into ONE object and renders it under the top-level `error` field. The
issuer's `sessionLimitErr.Response()` and `mfaGateError.Response()` merge their
payloads into exactly that map. So **every issuer gate payload is nested**:
`mfa_challenge_token`, `methods`, `reason`, `max_age_seconds`,
`revocation_token`, `active_sessions`. `issuer/test/CODE_GAPS.md` UI-002 records
the observed body verbatim. A ts or java partner talking to
`auth.realmid.dev` — directly, or through a BFF that relays the upstream body —
got an EMPTY details map on a step-up, i.e. a challenge with no token to answer
it. The reference BFF's own `writeStepUpChallenge` emits the beside-`error`
form (ADR-096 D9), which is why the console never saw this and why the defect
could sit behind a green suite.

Collision rule: **nested wins**, matching go's existing collection order, so a
body carrying both never resolves differently depending on which language read
it. The envelope's own `code`/`message`/`error` are never copied into `details`.

**Two findings the fix surfaced, both fixed here.**

`@realm-id/web`'s `withStepUpRetry` — the named consumer of this payload — does
NOT go through `parseErrorEnvelope`. `parseStepUp` hand-reads the 412 and read
only the top level, so fixing the parser alone would have left the actual
step-up wrapper broken against the issuer while every envelope test went green.
It now reads both levels with the same precedence.

And `@realm-id/web`'s parity gate against `@realm-id/sdk` stayed GREEN through
both divergences. The gate is real — it runs both implementations over a shared
fixture table — but the TABLE is hand-maintained, and it contained no
nested-payload body and no legacy-message body. A drift gate is only ever as
wide as its subject list; this is the same failure shape as every other
hand-maintained check list in this workspace. Five fixtures added, and the gate
now goes red on either regression. The deeper problem is filed, not fixed: that
gate has no CI job at all (`sdk/TODO.md`), so it is a local-session guard.

**Tradeoff accepted.** `details` gains keys on refusals that previously dropped
them, so a caller iterating `details` sees more than before. That is strictly
more truthful and no key changes meaning; the alternative — an opt-in — would
mean shipping the empty-details bug as the default.

**Not done.** `BFF-SPEC.md` still does not tell a PARTNER's BFF that relaying an
issuer error must preserve both levels. Filed in `sdk/TODO.md`.

## 2026-08-30 (envelope) — a code the union does not name is still contract

**RCA (bug fix).**

- **Symptom.** `role_owner_only` — the 403 ADR-101 D6 introduces, and the code
  the release currently being prepared is FOR — reached an SDK caller as a plain
  `forbidden`, with no way to tell an owner-only seating refusal from any other
  403 on the request. Found independently by two agents in one day: the `sdk/go`
  reviewer and the `api/` BFF consumer, which shipped a ~15-line `envelopeStated`
  helper that re-read the body itself purely to work around it.
- **Root cause.** Every SDK narrows a body's `code` to its own canonical union.
  That narrowing is right — a caller should not have to match an open string set
  — but the discarded original was then written NOWHERE on the nested envelope
  shape. Go's sibling sweep skipped the key `code` unconditionally; Java's
  `fromWire` returned null and the sweep excluded `code` too. The union is a
  CONVENIENCE over the wire, not a replacement for it, and the code that made it
  one was three lines of `continue`.
- **Why it wasn't caught.** The existing Go test covered the case where the
  specific code sits at the TOP level beside a canonical nested one — a shape
  the sibling sweep preserved for free. The shape the issuer actually emits for
  D6 puts the specific code INSIDE `error`, and no test named it. Go's doc
  comment had promised `Details["code"]` since the function was extracted, so
  prose and code disagreed for the entire life of the function and only the
  prose was read. Java had no envelope test at all: its mapper is private and
  every existing test drove it through a client that happened to use canonical
  codes only.
- **Fix.** All three SDKs, on BOTH envelope shapes. A stated code the union
  cannot carry is preserved verbatim — Go `Details["code"]` (what its doc
  promised and what `detailCode` reads), TS `details.server_code` (already
  correct, unchanged), Java `details["server_code"]`, matching TS. A code the
  union CAN carry still lands on `Code` alone and is deliberately NOT duplicated
  — copying it would make `detailCode()` answer for every canonical refusal and
  change what the existing sentinel mappers match on. Three adjacent defects in
  the same seam were fixed with it, because leaving them would have meant the
  BFF workaround could not be deleted: Go and TS and Java all ignored a nested
  legacy `{"error":{"error":"<msg>"}}` string (message silently became the bare
  status text — the exact regression RCA 2026-07-01 exists about), and Java's
  flat branch was gated on a present `code`, so the CODE-LESS GoFr middleware
  401 — the second of the two shapes this seam exists to handle — lost its
  message entirely.
- **Prevention.** The rule is now pinned from both sides in each language: a
  test that the uncanonical code survives, AND a test that a canonical one is
  not also copied. That second one is not ceremony — the mutation that preserves
  every stated code SURVIVED the first Go test set, and adding it turned five
  Go / two TS / four Java mutations into 11 caught out of 11. The
  cross-language KEY divergence (`code` in Go vs `server_code` in TS and Java)
  is real and deliberate — Go's is verbatim-sibling semantics that `detailCode`
  already reads, and moving either is a breaking change to a published SDK —
  and is filed in `TODO.md` for the wave-5 contract pass rather than papered
  over here.

**The second half: `StatedErrorCode`.** Preserving the uncanonical code was not
enough to delete the BFF workaround, and finding out why is the more useful
half of this entry. `ParseErrorEnvelope` NARROWS — that is its job, and a client
wants it — so a stated `forbidden` and a code derived from a bare 403 are the
same value on `Code`. The BFF does not want the narrowed code; it wants to know
whether the upstream stated one AT ALL, because a body that states none gets the
BFF's own `upstream_error`, which `ui/` branches on. No amount of fixing the
narrowing surface answers that question. So the reading moved into the SDK as
its own exported function rather than the BFF keeping a private copy: the
alternative — copying a canonical code into `Details` as well — would have made
`detailCode()` answer for every canonical refusal and changed what the existing
sentinel mappers match on, which is a real behaviour change bought for tidiness.

**Consequence for `api/`.** `envelopeStated` is deleted; the BFF's
`upstreamError` is now `ParseErrorEnvelope(...).Message` plus
`StatedErrorCode(body)`, and holds no envelope knowledge of its own. Its
`upstream_error` fallback is unchanged, so nothing the SPA reads moves. That
helper was the evidence: a consumer re-implementing the thing it imported is the
SDK telling you its contract is incomplete.

## 2026-08-30 (web) — the console's step-up wrapper was always partner code, and the notes client never was

**Problem.** Two opposite boundary errors in the browser packages. Going out:
`ui/web/src/api.ts` carried ~340 lines of self-declared "SDK gap shims" — the
ADR-094 SSO domain flow, ADR-057 federation bindings, ADR-092 D5 membership
self-service, the pre-session revocation flow — each of which any partner
integrating RealmID has to re-write, and `ui/web/src/stepup.ts`, whose own
header says "that is the pattern partners will copy" while living in a file no
partner can import. Coming in: `@realm-id/web-admin` shipped
`PlatformNotesClient` against the issuer's `/admin/platforms/{id}/notes`, a
base-realm staff-only route that returns `403` to every partner who is this
package's entire audience.

**Decisions.**

1. **The step-up wrapper moves to `@realm-id/web` with the prompt as a
   CALLBACK, not module state.** The console's version registers one prompt in
   a module-level variable; two realms on one page would fight over it, and a
   library cannot own that global. The four behaviours it has to reproduce are
   each silent when broken — misclassifying the session-limit `412` swallows a
   gate that has its own flow; reusing the presented bearer logs the user out on
   a SUCCESSFUL verify; dropping the bearer from the verify writes the proof on
   the wrong tenant and re-prompts forever; replaying through the wrapper rather
   than the raw fetch turns one refusal into a loop. So each got its own test
   AND its own mutation: six mutations, six different tests red. A suite where
   one assertion covers four behaviours would have passed three of them.

2. **`isRoleAssignableTo` and `isRoleSeatable` are re-exported SEPARATELY, and a
   test asserts the split survives.** Wave 1 split them for a reason — the first
   mirrors the server exactly (no name guards), the second adds what a picker
   needs. Re-exporting them through one name, or aliasing one onto the other,
   silently starts offering `owner` in every role picker. The test that catches
   it is the `owner` case itself, asserted in both directions.

3. **`PlatformNotesClient` moves to a `/internal` subpath, not to the bin.**
   Deleting it would break RealmID's own console for no gain; leaving it on the
   root entry point advertises an API the audience cannot call. A subpath export
   with no stability promise says both true things at once. `createOpsAdmin` is
   a superset of `createAdmin` so the console changes one import, not thirty.
   This is a BREAKING change for `@realm-id/web-admin` consumers and is the
   reason this is `0.10.0` rather than `0.9.2`. The ADR-048 aggregates
   (`admin.admin.*`) stay on the root surface deliberately — they are in SPEC
   §7.5 — but the partner docs must say staff-only (W5, C2).

4. **`@realm-id/web` keeps ZERO runtime dependencies, and pays for it with
   parity TESTS.** `@realm-id/sdk` owns `unwrapData`/`parseErrorEnvelope` and
   the membership code taxonomy, and it is itself dep-free and browser-safe, so
   a dependency was genuinely available. It was declined because `ui/web` pins
   these packages as vendored tarballs BY FILENAME, and adding a runtime dep to
   core changes that chain in the middle of a five-wave refactor. The
   alternative to a dependency is not a silent copy: the sdk is a devDependency,
   and both implementations are run over the same fixture table (23 bodies × 7
   statuses for the envelope, set equality for the taxonomy) with the parity
   assertion refusing to pass on an empty table. Two mutations confirmed it —
   drifting `unwrapData`'s sole-key rule and dropping one membership code each
   turned the gate red. Filed in `TODO.md` as a decision to revisit once the
   vendoring chain is settled, because a parity test is a gate, not a fix.

5. **`ActiveSession` stopped being declared twice.** `@realm-id/web` owns the
   row as `RevocableSession` and `@realm-id/web-admin` re-exports it under the
   old name. The two declarations had already drifted by one field
   (`device_name`), which is the whole argument in miniature.

**Tradeoff accepted.** `admin.ssoDomains` and `admin.federationBindings` are
bound to the admin's `realmId` like every other `/platforms/{id}/…` resource
rather than taking a platform id per call, so a console targeting another
platform constructs a second admin (`useAdminForRealm`, which already exists).
Consistency with the eight resources already shaped that way beat matching the
shim's signature.

## 2026-08-30 (go) — a proxy is not a client, and the four things it re-implemented were all subtle

**Context.** W1a of the SDK dogfooding refactor. The reference BFF
(`Realm-ID/api`) is the most exercised RealmID integration in existence and it
is a PROXY, not a typed client: it holds sealed issuer tokens, forwards raw
bodies, and relays raw error responses. Every partner BFF is shaped the same
way. Four things it had to hand-roll — because the SDK exposed only the typed
client path — plus the role predicates that were born in the console.

**Why these four and not the whole BFF.** Each is a PURE function whose wrong
version fails SILENTLY. That is the selection rule, and it is why the refresh
rotation (concurrency, Redis, live prod path) is deliberately left alone and
documented instead:

- **`ParseClaimsUnverified`** — hand-rolled twice in the BFF (`subjectFromJWT`,
  `mfaAtFromJWT`), split/base64/unmarshal each time. The interesting content is
  not the parsing, it is the DOC COMMENT: reading a claim without checking the
  signature is sound *because of provenance* — the token was minted by the
  issuer and has lived sealed server-side since — and unsound the moment someone
  points it at a client-supplied string. That reasoning existed in one BFF's
  comments and nowhere a partner could read it. A test asserts the warning is
  still in the file, because for a function like this the comment IS the control.
- **`ProxyStatus`** — preserve `Details` or the SPA's session-limit modal and
  MFA prompt get an empty object and the user sees a dead button. **We changed
  one thing on the way**: the BFF classifies `*RealmError` first and timeout
  second, but the SDK transport wraps a cut context as a `*RealmError` with code
  `network` and no HTTP status — so the documented "timeout → 504" was
  effectively unreachable and those requests answered 500. Timeout is now
  classified FIRST. This is a behaviour change for wave 3 to notice, not a
  transcription.
- **`ParseErrorEnvelope`** — the issuer speaks two error shapes and the
  code-less GoFr-middleware 401 is the one guards forget. The SDK already read
  both, inside an unexported function reachable only by going through a typed
  client. A proxy holding a `[]byte` and a status could not call it, so a fourth
  copy got written in `handlers.go`.
- **`MFARule` + `WhenJSONField`** — this one is not a gap, it is a FORK: two Go
  implementations of SPEC §10.4 in the same org, and the SDK's was the one
  missing the body narrowing and the config validation. The narrowing exists for
  a single real shape — `PATCH /tenants/{id}` is both "rename" and "deactivate",
  and gating both trains people to click through the prompt, which is how a
  step-up stops being a control. The ROUTE LIST stays partner data (ADR-096 D2);
  only the model moved.

**The role predicates, and the drift test that is the actual deliverable.**
`ConfersAuthority` (ADR-101 D6) and `IsRoleAssignableTo` (ADR-081) existed in
the issuer and in the console, in no SDK, in any language. Two design points:

- **`ConfersAuthority` needs NO list.** It reads the ACTION off the
  `resource:action` string, which is exactly how the issuer derives it from the
  ADR-074 catalog — so a permission RealmID adds tomorrow is classified
  correctly with no edit here. A malformed entry fails CLOSED (conferring). The
  predicate cannot drift because there is nothing to maintain.
- **The two lists that CAN drift are checked against the issuer's own source.**
  `humanOnlyPermissions` and `systemUnassignable` are parsed out of
  `internal/realmrole/{assignable,store}.go` with `go/ast` and compared. A
  hand-maintained mirror with a comment saying "keep this in sync" is the exact
  failure this workspace has been burned by repeatedly; the console file's
  comment made that promise and was already false about `required_mfa_methods`.
  The check also asserts the issuer still derives authority from
  `p.Action != "read"`, and that its assignability gate has NOT reinstated a
  per-role MFA floor — the ADR-101 interlock, since the SDK deliberately omits
  that check.

**The limitation, stated rather than hidden.** `Realm-ID/sdk`'s CI clones only
this repo, so the cross-repo check has no issuer to read there and cannot run.
It does not report a pass it did not earn: it logs `DRIFT CHECK DID NOT RUN` in
capitals and the gap is filed in `TODO.md`. It runs for real where the two
checkouts are siblings — every local session, and any CI that checks out both.
Making it unconditional needs a CI change in a repo this work package does not
own; a gate that goes permanently red in the only CI that runs it gets deleted,
which would be worse than one that is honest about when it abstained.

**Not done, deliberately.** The BFF's `api/internal/stepup` package still
exists and is still what runs in production — wave 3 does that swap, and it must
reproduce the D4 *refuse* what it cannot challenge behaviour, which lives in
`passthrough.go` and is not part of the policy model moved here.

## 2026-08-30 (ts, later) — a drift gate that is green while the set it guards is wrong

**The defect.** `NON_ASSIGNABLE_ROLES` (the private `SYSTEM_UNASSIGNABLE` as
shipped hours earlier) held `owner` and `platform_api`. The issuer's
`realmrole.NonAssignableRoles` holds a third: `platform_mgmt_api`, the ONLY
identity permitted to mint `platform_api`'s key (ADR-091 D3). A human holding it
is a credential-issuance path outside the ADR-076 owner pointer — precisely what
ADR-101 D6 exists to close — and `isRoleSeatable` was offering it. The set was
ported from `ui/web/src/roleAssignability.ts`, which has the same gap, so the
console has been offering it too.

**Why this matters more than the fix.** The entry above ships a drift gate and
argues, at length, that a hand-maintained copy without one is the failure mode
the whole refactor exists to remove. That gate was GREEN across this defect. It
compared two of the mirrored sets — the ADR-074 catalog and
`HumanOnlyPermissions` — and said nothing at all about the third. It was also
mutation-tested, and the mutations only ever touched the two sets it covered.
"I wrote a drift test" is not "the set is covered", and a gate that is green
while the thing it guards is wrong is worse than no gate, because it is quoted
as evidence. `sdk/java`'s gate found this; ours could not have.

**Decision: compare EVERY set, and by set EQUALITY.** Not membership — an EXTRA
entry has to fail as loudly as a missing one, because a set that has grown a
name the issuer never had silently removes a legitimate choice from every
picker. Now compared against the live issuer source: `NonAssignableRoles`,
`AssignableKinds`, and the ADR-094 `tenantdomain.IsValidMethod` /
`IsValidStatus` vocabularies, alongside the two already there.

**`PrincipalKind`, `SSODomainMethod` and `SSODomainStatus` became const arrays
with the union derived from them.** A bare TypeScript union is invisible at
runtime, which is another way of saying it cannot be drift-tested at all — the
type system erases exactly the thing the gate needs to read. Deriving keeps the
type identical and makes the vocabulary a value.

**The Go map reader is anchored on the VARIABLE NAME.** `store.go` declares
`ProtectedRoles` beside `NonAssignableRoles` with an identical
`map[string]bool` type and a different meaning — "cannot be disabled or
deleted" versus "a person can hold it" — and `member` is in the first. A reader
matching on the type would swap them and empty every picker, so there is an
explicit assertion that `member` never appears in the parsed result.

**Still uncovered, and said out loud rather than left implied.**
`MembershipActionCode`'s nine codes are all really emitted (verified against
`internal/httpapi/`) but the issuer declares them inline at ~20 call sites, so
there is no vocabulary to parse. And the gate compares the SETS the predicates
read, not the predicate LOGIC: the ADR-091 `is_system` exemption and the
ADR-101 absence of an MFA floor are unit-tested, so they would not go red if the
ISSUER changed its mind. Both filed in `TODO.md`.

**Verification.** Red first on both halves. Then three mutations, each caught:
removing `platform_mgmt_api` from the SDK set (red), adding a bogus extra entry
(red — the equality half, which a membership check would have passed), and
pointing the reader at `ProtectedRoles` (red, on the `member` guard). 270 pass /
0 fail / 0 skipped; typecheck, build, taxonomy-parity and changelog-order green.

## 2026-08-30 (ts) — the picker predicate and the server predicate are not the same predicate

**Context.** W1b of the SDK dogfooding refactor: the TypeScript half of the
ADR-081 / ADR-101 D6 predicate port (the WHY of the port itself is the entry
below, written with the Java half — not repeated here), plus the envelope
primitives and the types wave 2 builds transport on.

**The console rule and the server rule are DIFFERENT, and collapsing them was
the trap.** `ui/web/src/roleAssignability.ts` calls one function
`isRoleAssignableTo` and folds four rules into it: the ADR-081 assignability
predicate, the ADR-081 §2.3 human-only floor, a hardcoded
`{owner, platform_api}` exclusion, and a `disabled` check. Only the first two
are `requireRoleAssignableToKind`. The issuer refuses `owner` on the ownership
pointer and `platform_api` on the API-key path — different endpoints, different
errors — and rejects a disabled role as an assignment target elsewhere again.
Shipping one function that means all four would give partners a mirror that can
never be drift-tested against anything, because nothing on the server has that
shape. So: `isRoleAssignableTo` is the EXACT server mirror and is what the drift
gate checks; `isRoleSeatable` adds the two console guards and is what a picker
should call; `rolesAssignableTo` filters with the latter. Naming the seam is the
point — reaching for the server predicate in a picker offers `owner`.

**The console mirror was also missing ADR-091's `is_system` exemption.** The
issuer stopped applying the human-only floor to RI-managed roles when ADR-091
gave `platform_api` realm-control permissions on purpose; without the exemption
the bot role is unassignable to the bot it exists for. The console copy never
learned that. It is a read-time picker so nothing visibly broke — which is
exactly why a hand-maintained copy with no gate rots quietly.

**`confersAuthority` takes the served catalog, closing the divergence Java
filed.** The Go SDK and Java classify a well-formed non-catalog key by its
action while the issuer, which can test catalog membership, calls it conferring.
Rather than embed a catalog copy (the drift-by-copy failure one level down),
`confersAuthority(role, { catalog })` accepts the list `roles.listPermissions()`
already serves and then answers EXACTLY as the issuer does, unknown keys
included. Omit it and you get the action-derived answer. The drift test proves
the two agree on all 31 catalog entries, so the option only ever matters outside
the catalog.

**The role shape is DERIVED from `RoleObject`, never mirrored.**
`AssignableRole = Pick<RoleObject, "name"> & Partial<Pick<RoleObject, …>>`. The
console declared a parallel `AssignableRoleLike` instead, which is the specific
reason ADR-101 removing `required_mfa_methods` produced no compile error and a
dead MFA check sat in a live picker: there was nothing for the compiler to
compare against. Deriving makes the next wire change a type error.

**The drift gate binds twice, and says so when one half cannot.** A pinned
snapshot of the ADR-074 catalog runs everywhere, including a standalone
`Realm-ID/sdk` checkout, and proves the SDK's colon-derived action equals the
issuer's `Action` field for every entry. A second half re-reads the live issuer
source and fails if the snapshot has gone stale. Half two cannot run in this
repo's CI, which checks out one repo — so it emits a diagnostic naming what did
not run, and `REALMID_DRIFT_STRICT=1` turns that into a failure for any runner
that can reach the source. A gate that silently degrades to nothing is the thing
being fixed here; one that announces its own blind spot is not.

**`unwrapData` / `parseErrorEnvelope` become SDK exports, and `http.ts` is their
first consumer.** Four TypeScript copies of the GoFr envelope existed
(web-admin transport, `ui/web/src/api.ts`, `ui/web/src/stepup.ts`, and this
SDK's private `mapErrorResponse`). Exporting without also rewiring `http.ts`
would have made five. There are THREE error shapes, not one, and the third — the
code-less 401 GoFr's own middleware returns for a bad bearer, before any handler
runs — is the one every hand-rolled copy forgets, which is why a retry guard
keyed on a code silently never fires on it. Folding `http.ts` onto the shared
parser also gained it web-admin's `details.server_code` preservation: a code the
`ErrorCode` union does not yet name is still the only thing that tells a caller
which remedy applies, and dropping it turns a specific refusal into a generic
403.

**The membership codes are their own type, NOT additions to `ErrorCode`.**
`membership_not_found` is emitted by the issuer and absent from all three SDK
taxonomies; adding it to TypeScript alone would break
`scripts/taxonomy-parity.py`, which exists precisely to stop one language
drifting. So `MembershipActionCode` (ADR-092 D5) is a separate, narrower union
and the three-language taxonomy fix is filed rather than smuggled. The codes are
contract; the sentences are not — the user-facing strings stay in the
application, because they are product voice and localised, and two consoles will
legitimately phrase `owner_cannot_leave` differently.

**`Permission` becomes `CatalogPermission`, alias kept.** The ADR-074 catalog is
a SERVED contract, so its entry type belongs in the SDK rather than hand-rolled
in `ui/web/src/UserApiKeys.tsx`. The bare name `Permission` reads as "a
permission string" next to `permissions: string[]`; the old name stays as a
deprecated alias so no consumer breaks.

**Verification.** Red first — all three new test files failed before any
implementation existed (233 pass / 3 fail), then 265 pass / 0 fail / 0 skipped,
`tsc --noEmit` clean, `npm run build` clean, and `scripts/taxonomy-parity.py`
still exit 0. The drift gate was mutation-checked: drifting
`HUMAN_ONLY_PERMISSIONS` and drifting the pinned catalog each turned it red on a
different assertion.

## 2026-08-30 (later) — the predicates were written in the console; the issuer is where they are true

**Problem.** `confersAuthority` (ADR-101 D6) and `isRoleAssignableTo` (ADR-081)
existed in exactly two places: the issuer, which enforces them, and
`ui/web/src/roleAssignability.ts`, which is RealmID's own console. Every partner
rendering a role picker has to re-derive both or watch every save come back
`403 role_owner_only` / `400 role_not_assignable_to_kind` — the ADR-090 /
issuer v0.84.0 bug class the console file's own header cites. `RoleScopes`
shipped three-language the same week these were born in a single console.

**Decision.** Ship both as pure predicates in `sdk/java` (`RolePredicates`),
ported from the AUTHORITATIVE Go — `internal/realmrole/{permissions,assignable}.go`
and `internal/httpapi/role_assignable.go` — rather than from the console copy.

**Written WITHOUT a per-role MFA floor, deliberately.** ADR-101 removed
`required_mfa_methods` from the role wire. The console mirror still declares and
CHECKS it, which is inert but false to its own stated contract; porting from the
console would have carried a dead check into three more languages.

**Fail closed on anything unparseable.** A permission is `resource:action`; an
entry with no colon (a legacy free-form string, ADR-074 § Storage) or a null
entry counts as CONFERRING. An entry we cannot read must never be assumed
harmless — the same direction the issuer takes when it classifies every string
outside its catalog as mutating.

**One divergence from the server, stated rather than hidden.** The issuer also
treats a well-formed but NON-CATALOG key (`widgets:read`) as conferring, because
it can test catalog membership. This SDK embeds no catalog copy on purpose —
`roles().listPermissions()` serves it live, so a static copy would be the
drift-by-copy failure one level down — so it classifies such a key by its
action. The case is only reachable for a legacy row (write validation rejects
unknown permissions with `unknown_permission`), and erring toward OFFERING there
is caught by the server, which is the enforcement point.

**A copy needs a gate, or it is the failure mode it was written to fix.**
`RolePredicatesDriftTest` reads the issuer's Go source and compares the
human-only floor set, the `Action != "read"` derivation, the ADR-091 `is_system`
exemption, and the ABSENCE of an MFA floor. It refuses to swallow unparseable
input: a marker it cannot find is a failure, never a pass. Its limit is honest
and filed — `Realm-ID/issuer` is a separate private repo, so the gate runs where
a checkout is on disk and ABORTS with instructions where one is not. That makes
it a local verdict, not a CI one, until the checkout is wired in (`TODO.md`).

**Aligned to the siblings where they had already landed, not re-decided.** The
go and ts ports appeared mid-task; `SYSTEM_UNASSIGNABLE` gained
`platform_mgmt_api` (go had it, and `realmrole.NonAssignableRoles` confirms it —
ts is missing it, filed in `TODO.md`), a null role went from conferring to
conferring-nothing to match both, and the catalog-aware `confersAuthority`
overload mirrors ts's `opts.catalog`. Java keeps go's single-predicate shape
rather than ts's `isRoleAssignableTo`/`isRoleSeatable` split; three languages
with two shapes is filed, not silently resolved by inventing a third.

**Verification.** Red first (the suite did not compile), then green; then five
mutations — fail-open on a colon-less entry, the human-only floor removed, and
the floor set drifted from the issuer — each caught by a different test.


## 2026-08-30 (ADR-101) — the role→scope map is the half that makes the other half worth having

**Problem.** ADR-097 shipped the route→scope half of SDK-side authorization in
three languages: given a token, may this request proceed. The role→scope half —
given the roles a user holds in the partner's product, what scopes should their
token carry — was described in ADR-100 D9 and never built. ADR-101 then removed
the fallback: a partner can no longer author a `realm_roles` row, so "put your
product roles in RealmID" stopped being an option at all.

**Decision.** Ship `RoleScopes` in all three languages, deliberately as a plain
map/record rather than a class or a builder. It is configuration; it should be
readable in a diff; and the entire design intent is that it lives in the
partner's repo as data, next to the roles it describes.

**Fail-closed, and silent — the one judgement call.** A role the map does not
know contributes NOTHING rather than raising. The alternative locks users out of
the partner's product because of a config gap: a role added to their database
before their deploy would fail every login by that user. Refusing a login is a
much worse failure than issuing a token with fewer scopes, which is refused at
the gate with a comprehensible error. `Validate` exists precisely so the gap is
caught at startup instead — and its messages name the map ("role scopes: …"),
because a boot log reader needs to know which of the two scope maps to open.

**Sorted and de-duplicated, not incidentally.** The result is compared, logged
and sent on the wire. An order that depends on map iteration makes two identical
grants look different in a diff, and two roles commonly confer the same scope.

**Three fields left the wire, and the shape is smaller rather than emptier.**
`required_mfa_methods` and `can_invite_roles` are gone from the role object and
both bodies. Keeping them as permanently-empty arrays was rejected: a field that
is always `[]` reads as a capability that exists and nobody uses, which is worse
documentation than its absence. In Java this changes two record arities, which is
a compile error for callers — deliberately, because the alternative is a silently
ignored argument.

**Tradeoff accepted.** A breaking release in all three languages, in the same
cut as the issuer. The SDKs ship FIRST (the ADR-100 D19 order), so a partner can
adopt the new shape before the server stops accepting the old one.

## 2026-08-28 (`realm_id`) — a type-only field, and the pin for it was checked by nothing until it was

`@realm-id/web-admin` `0.9.1` adds `MeMembership.realm_id?: string`, mirroring
issuer spec `0.34.0`: the realm a membership's TENANT LIVES IN, which
`platform_id` does not name on an admin tenant (that one is the realm being
ADMINISTERED; the tenant lives in the base realm, ADR-015).

**Why only this package.** SPEC §13 forces all three language SDKs to move
together for a change that breaks the wire. This one is additive, and more to
the point `go/`, `java/` and `ts/` do not model `GET /me`'s profile shape at
all — grep finds `MeMembership` in exactly one file in this repo. `SPEC.md`
itself specifies the `/me/*` ACTION endpoints and not the profile response, so
the spec is unchanged and there is nothing for the other three to mirror.
Bumping them would publish three no-op releases and make the next reader think
the profile shape lives there.

**Optional, and not for tidiness.** The browser reaches `/me` through a BFF that
DECODES and RE-ENCODES it. A BFF that has not declared the field drops it even
when the issuer sent it, so a client can hold a current SDK and still see
`undefined`. `?` states that honestly; absent means unknown, never "no realm".

**The finding worth more than the field.** The obvious way to pin a type-only
addition is an object literal in a test file. In this package that literal was
checked by NOTHING: `tsconfig.json` excludes `src/**/*.test.ts`, and the runner
is `node --test --import tsx`, which strips types without checking them — the
exact hazard `ci.yml` warns about three lines above the typecheck step, still
open for the test files themselves. A mutation proved it: renaming `realm_id` in
`types.ts` left both `tsc --noEmit` and the suite green.

So `typecheck` now runs a second pass over `tsconfig.test.json`, which includes
the tests. Re-mutated afterwards: three `TS2561`/`TS2551` errors, gate live.

**What that does NOT fix, and it is bigger than this change.** `ci.yml` has jobs
for `go`, `ts` and `java` and NONE for `web/packages/*`. Neither the typecheck
nor the suite of this package runs in CI at all, so the gate above is only as
good as someone running it locally. Filed in `TODO.md`.

## 2026-08-28 (latest) — the enforcement half shipped in three languages and the mint half in none

**Problem.** ADR-097 gave partners an SDK-enforced route-authorization layer —
`ScopesFrom` / `ScopeAllows` / `ScopePolicy` / `ScopeFilter`, shipped in go, ts
and java across `0.47.0` / `0.40.0` / `0.37.0`. That layer evaluates the token's
`scope` claim. **No SDK could put a `scope` on the wire.** The issuer had
accepted the field on `POST /auth/token` the whole time and swagger documented
it, so the feature was reachable only by a partner who bypassed the SDK and
hand-rolled the mint call.

It was found by an integrator, not by us, and the shape of the miss is worth
naming: **we shipped the half of a feature that has tests and skipped the half
that has a caller.** The enforcement layer is pure predicate logic and trivially
unit-testable; the mint half is one field on one request, and nothing in three
suites noticed it was absent, because a body-builder test asserts what the body
contains and never what it lacks.

**Decision 1 — a list in every language, not the wire's string.** The wire is a
single space-delimited string (RFC 6749 §3.3). We could have mirrored that
exactly: `Scope string`. We took `[]string` / `string[]` / `List<String>` in all
three instead.

The reason is not ergonomics. **A space inside one entry is not a parse error on
the wire — it is a silent authority change.** `"orders read"` reaches the issuer
as TWO scopes, and `strings.Fields` splits it without complaint. Mirroring the
string makes the SDK a faithful conduit for a bug the caller cannot see. Taking a
list lets the SDK refuse the entry at the call site, which converts an invisible
privilege change into an error with a stack trace. It also matches the sibling
field `RolePermissions`, which is already a list in all three.

**Decision 2 — validate the charset client-side, never the bounds.** These look
like the same kind of check and are not.

The RFC 6749 §3.3 scope-token charset is **fixed by specification**. A copy of it
in the SDK cannot drift from the issuer's copy without the RFC changing, so
checking it locally is safe forever. The per-realm bounds —
`max_permission_strings`, `max_permission_string_len` — are **realm
configuration**, readable and writable per realm. A client-side copy of those
would drift the first time an operator raised a limit, and would then refuse
requests the server would have accepted: an SDK that is wrong in the direction of
denying legitimate work. So the charset is enforced here and the bounds are the
server's alone.

**Decision 3 — keyed on emptiness, which is the inverse of the field beside
it.** `RolePermissions` is null-keyed: an empty supplied list is a real
instruction there ("this role confers nothing in this org"), and the issuer
answers it with a 403 naming the org, so folding empty into absent would silently
mint the unnarrowed cap.

`scope` is the opposite. `parseScope` trims and returns nil for `""`, so an empty
scope and an absent one are the *same request* — a `"scope": ""` on the wire
could not mean anything. Keying it on nil would put a field on the wire with no
possible meaning. **Two adjacent optional list fields with opposite emptiness
semantics is a genuine hazard**, so both are commented at the call site in all
three languages with the reason, not just the rule.

**Decision 4 — refuse before the request leaves.** The validation runs as the
first statement of `token()`, before headers are resolved and before the platform
bootstrap. A refusal partway through would still have spent the refresh token,
and refresh tokens rotate — so a client-side validation error would have logged
the caller out. That is a worse outcome than the bad scope.

**Tradeoff accepted.** Callers who deliberately want to send a pre-joined string
now cannot. That is the point; the raw `POST /auth/token` remains available and
is documented in the partner guide for anyone who needs it.

**Verification.** Each language got the same three test shapes — the field
reaches the wire space-delimited and in order, empty and absent both omit the
key, and each unsendable entry class is refused with the request never
dispatched. **All three suites were mutation-checked with four mutations each
(drop the field, never refuse, join with a comma, key on nil), and all twelve
were caught.** The first ts mutation run reported blank counts because the dot
reporter emits no summary line; a blank is not a zero.

**Also in this change, same root cause of "documented, never checked":**

- **Four changelog headings named versions that were never tagged** (go
  `0.45.0`/`0.46.0`, ts `0.37.0`–`0.39.0`, java `0.35.0`/`0.36.0`). The partner
  followed them and got 404s. A version number in a changelog is a promise
  someone plans against; ours were written from the version the release train
  *intended* to cut. Corrected against `git tag`, each mapping verified by symbol
  presence and absence at the surrounding tags rather than assumed.
- **`SPEC.md`'s header was pinned to the same phantom train**, so the document
  telling partners which SDK it described named three tags that do not exist.
- **`SPEC.md` never documented `scope` at all**, which is part of why nobody
  noticed no SDK sent it.
- **The ts `test` script was a hand-maintained list of 30 filenames.** A new test
  file is silently never run — the failure mode where a green tick means "did not
  look". It is a filesystem glob now. The list was accurate on the day; that is
  luck, not a design.


## 2026-08-27 (latest) — ADR-100 in four SDKs: making the illegal state unrepresentable in four different type systems

**Problem.** A user API key's authority was expressed by the ABSENCE of a
field. `{ "label": "x" }` — the body every one of these SDKs produced when the
caller named no permissions — minted a key carrying the holder's FULL authority.
That shape was ALSO the only way to ask for an unrestricted key deliberately, so
no server-side check could refuse the accident without refusing the intent. The
fix has to be on the wire, and therefore in every client at once.

**Decision.** `uncapped` is required, and — the part that actually matters —
each SDK expresses "the caller did not say" in its own idiom rather than
defaulting.

- **TS**: `uncapped: boolean`, no `?`, spread UNCONDITIONALLY through a single
  `writeBody()`. A conditional spread is the file's own idiom for every
  neighbouring field, and `false` is exactly what it drops.
- **Go**: `Uncapped *bool` with **no `omitempty`**. Pointer so nil is
  distinguishable; no `omitempty` so nil marshals to JSON `null` and reaches the
  server, which answers `400`. Either half alone would have re-hidden the state.
- **Java**: `UserAPIKeyCreate.of(label)` **deleted**, not adapted. It passed four
  nulls and produced the illegal body; the compile error is the deliverable.
  `capped(label, perms)` and `uncapped(label)` replace it — two factories for two
  states, and no third.
- **web-admin**: nothing, by design. It re-exports and owns no types, and the
  one existing create-body assertion was the right place to pin the new field.

**Options weighed.** A server-side default of `uncapped: false` was rejected:
every existing caller would silently start minting keys that mint nothing, and
the failure would surface at token-exchange time in a different repo. A separate
boolean COLUMN alongside the array was rejected in the ADR for the same family
of reason — two encodings for one idea drift.

**Tradeoff accepted.** Four breaking SDK releases at once, plus a Java
positional record widening that breaks direct `new UserAPIKey(...)` calls. It is
affordable exactly once: prod holds zero user API keys and always has, so no
partner is minting today. That window closes the first time someone does.

**Also deleted: `scopes.remove`** (TS and web-admin; go and java never wrapped
it). Not reduced to one mode — deleted. Retiring a scope is self-healing once
the partner supplies `role_permissions` at every mint: stop emitting the string,
map no route to it, and a stale cap entry never survives an intersection again.
Removing the endpoint also settles the storage CHECK, because nothing is left
that can write an empty cap. Its five tests went with it, and the realm-id-default
test that happened to drive `remove` was re-pointed at `rename` rather than
dropped — it was never about removal.

**What is deliberately NOT cleaned up.** Every SDK still denies on a
PRESENT-but-empty `permissions_cap` claim, a state the issuer can no longer
produce. Each of those assertions now carries a comment saying so, at both ends,
because the next reader will otherwise correctly identify it as dead code and
tidy it away — and it is not dead: it is what a garbled or hostile claim off the
wire lands on, where the only safe reading is "capped to nothing".

## 2026-08-25 (latest) — a changelog can be present and unreachable: the order gate, and the entry that never got its number

**Problem.** `scripts/changelog-hygiene.sh` landed on 2026-08-24 after three
packages silently lost changelog history, and it gates exactly one thing: the
version being published has a `## ` heading. That says nothing about where the
heading SITS. Found by hand on 2026-08-25 while verifying the backfill it
enabled: `ts/CHANGELOG.md`'s `0.36.0` (2026-08-06) sat between `0.29.0` and
`0.28.0`, six releases out of descending order.

**Why that is the same defect and not a cosmetic one.** A reader scanning a
descending changelog stops at the first heading below the version they want. A
heading in the wrong place is therefore invisible in exactly the way a MISSING
heading is — *present and unreachable reads the same as absent* — which is the
fault the script's own header describes at length. It is also why the seven-entry
backfill could only be spot-checked by `grep`: there was no gate to run.

**Decision: an `order` mode, and it runs in `ci.yml`, not in the publishers.**
Placement is the substantive call. The three existing modes fire at publish
time, so `java/CHANGELOG.md` would be order-checked only on a Maven release and
a misplaced heading could sit for weeks. Order is a property of the file at all
times, so it belongs on every push.

**The root `CHANGELOG.md` is deliberately NOT checked, and that was measured
rather than assumed.** Its headings name up to three languages at once
(`… go 0.47.0 · ts 0.39.0 · java 0.37.0`), so there is no single version to
order by — and **15 of its 64 headings carry no date either**, so date order is
not available as a fallback. There is no total order to assert over that file.
Asserting one anyway would mean inventing a rule the file has never followed,
and a gate that fails on correct input teaches people to bypass it — worse than
no gate. Written into the script so the next reader does not "fix" the omission.

**It found a second defect the same minute, one degree worse than the first.**
`ts/CHANGELOG.md` ended with `## Unreleased` — below `0.14.0`, at the bottom of
the file. It is not unreleased: it is a released entry that never got its
number. Identified as **`0.13.0`** on three agreeing pieces of evidence: the
monorepo `CHANGELOG.md`'s *"Go + TS — token manager + refresh_invalid + api-key
DTO (2026-05-28)"* names the release `ts-v0.13.0`; `0.13.0` is absent from the
file, whose lowest entry is `0.14.0`; and the block already sat directly beneath
`0.14.0`, exactly where `0.13.0` belongs.
**One thing does not agree and is left standing rather than smoothed over:** the
draft cites SPEC v0.7.0 while the released entry cites v0.8.0 — a draft written
before the SPEC bump and finished in the other file. The heading takes the
number and date from the released entry; the prose is NOT rewritten to match,
because that would be inventing a record instead of recovering one. The
uncertainty is stated in the entry itself.

**`## Unreleased` is accepted only as the FIRST heading**, which is the
convention it belongs to. Anywhere else it is precisely what it was here.

**Mutation-verified**, not merely observed green: restoring the pre-fix
`ts/CHANGELOG.md` makes the gate name `0.36.0` at its exact line and the
`0.29.0` it sits below.

**A latent defect in `ci.yml` was verified and fixed on the way.** The taxonomy
job's comment says *"`set -e` is deliberately OFF for the run itself"* and then
writes only `set -uo pipefail` — which does not clear the `-e` that a `run:`
step's `bash -e {0}` shell already has in force. Verified, not reasoned:
`bash -e -c 'set -uo pipefail; false; rc=$?; echo reached'` prints nothing. So
on every drift that job has ever detected, the summary it exists to write was
skipped. The gate still failed correctly, which is why nothing ever showed. The
comment described the intent; the code did the opposite. `set +e` added to both
that step and the umbrella's new one.

## 2026-08-25 — changelog backfill + the DECISIONS.md index/archive split, re-pointed at the real problem file

**Problem 1.** `ts/CHANGELOG.md` was missing entries for `0.29.0`–`0.35.0`
(seven releases) and `java/CHANGELOG.md` was missing `java-v0.34.0`, both
recorded as open items in `TODO.md` since `scripts/changelog-hygiene.sh`
closed the mechanism that let it happen (2026-08-24) but did not backfill
history.

**Resolved.** All eight entries backfilled from their release commits
(`ffa935c`, `a512679`, `b6c9ad0`, `52f4eb1`, `398c3ef`, `5f44408`, `1b5e1c0`
for ts; `1b5e1c0` for java), cross-checked against the matching entries
already present in `../CHANGELOG.md` — which had the full cross-language
writeup for every one of these releases, so nothing here is invented. The
stale "Gap notice" blockquote in `ts/CHANGELOG.md` is removed with it.

**Problem 2.** `TODO.md` carried an item asking for an index + archive split
on `DECISIONS.md`, last measured at 2,261 lines. Re-measuring before acting
found two things wrong with the item itself: the number had drifted to 2,480,
and — the bigger miss — `issuer/DECISIONS.md` was 11,565 lines / 198 entries
the same day, 4.6× larger, and named in no item anywhere. The filed file was
not the problem file.

**Resolved.** Both files now carry the `decision-log`-skill treatment: a
one-line-per-entry index under the H1 (archived entries link into
`DECISIONS-ARCHIVE.md`), and an archive split by date. `sdk/DECISIONS.md`
→ 1,285 lines main / 1,274 archive lines (22 entries kept, from
2026-08-25 back to 2026-07-27; 39 archived). `issuer/DECISIONS.md` →
3,183 / 8,598 (46 kept back to 2026-08-08; 152 archived). Entries were
**moved, never reworded** — verified two ways per repo: every original `## `
heading present in exactly one of the two post-split files (sorted-list
diff), and every entry's body text byte-identical to the pre-split original.
No entry lost; a link into the old single file still resolves via the index.

**Not changed:** `sdk/TODO.md`'s own item text is corrected in place rather
than closed-and-refiled, per the file's convention (`> ~~...~~` blockquote
carrying what was verified).

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

## 2026-08-25 (later) — the web-admin suite tested a build artifact, and three mutations proved it

**Found while closing a TODO that turned out to be false.** `sdk/TODO.md` said
`web-admin` needed `scopes.remove` to match `scopes.rename`. It did not:
`web/node_modules/@realm-id/sdk` is a **symlink to `../../../ts`**, so
`web-admin` re-exports the ts `ScopesClient` and `remove` arrived with ts
`0.40.0`. The item was filed from the shape of the `rename` release rather than
from the package — the same "verify the artifact, not the workaround's absence"
lesson this repo has now recorded three times.

**What was genuinely missing was a test.** No test in this package went through
`createAdmin` at all, so a handle that dropped `scopes`, passed the wrong realm
id, or lost the `/api` prefix would have shipped green — and `0.8.20`'s
changelog asserts exactly that wiring.

**Then the new tests failed to fail.** Three deliberate mutations to
`ts/src/scopes.ts` — remove's path repointed at `/rename`, `dry_run` moved from
query to body, `on_empty` dropped — **all left the suite green**. The cause is
the `exports` map: `@realm-id/sdk/internal` resolves to `dist/internal.js`, so
this suite tests a **build artifact**, and nothing kept it current. `dist/` was
hours stale, so the mutations were never in the code under test.

This is `stack.sh test` running against an unrebuilt api image (issuer
`DECISIONS.md`, 2026-08-25) one layer over, in JS. **Fourth instance of the same
family in two days: the guard is fine and the RUNNER reports success for work it
never did.** The recurring tell is that green costs nothing to obtain.

**Decision — `pretest` rebuilds the dependency, rather than a documented "run
`npm run build` in ts first".** A written prerequisite is a hand-maintained
subject list with one entry, and this workspace's standing finding is that those
decay. Verified by re-running the M1 mutation with **no manual build**: 3 red,
exit 1; clean tree green.

Also rejected: pointing `exports` at `src/`. It would make the tests honest and
the PUBLISHED package wrong — consumers get `dist/`, so testing `src/` would
stop testing what ships.

Five tests, each mutation-verified (M1 remove-path → 3 red · M2 dry_run
query→body → 1 · M3 on_empty dropped → 1 · M4 realm-id default → 1 · M5 dry_run
always sent → 4). web-admin 58 pass / 0 fail; the `web` workspace green
throughout.

## 2026-08-25 — the host `npm test` was broken by the workaround written to work around it

**Symptom.** `npm test` in `sdk/ts` failed on the macOS host with *"You installed
esbuild for another platform"* — **0 pass / 30 fail, on a clean HEAD**. The tree
held `@esbuild/linux-arm64` and nothing else, while the lockfile lists every
platform as an optional dependency. Measured 2026-08-24; the suite is 221/0 in
Docker, so a green CI and a red laptop disagreed about the same commit.

**Root cause.** A container `npm ci` ran over the **bind-mounted host tree**, so
the linux binary replaced the darwin one. The tracker recorded this as
compose damage and prescribed *"shadow `node_modules` in compose, as the
2026-07-27 `ui/web` rollup fix did"* — and **that shadow was already in place**:
`tests/docker-compose.test.yml`'s `sdk-e2e-ts` mounts a named volume at
`/work/sdk/ts/node_modules`, and has since `dbeeb75`, the commit that introduced
the service. Its comment names this exact hazard. Compose could not have done it.

What did it is the recipe people reach for **when there is no compose service** —
the one the TODO itself published as the remedy:

    docker run --rm -v "$(pwd)":/w -w /w node:22-alpine npm ci && npm test

That bind-mounts the package with no shadow. **The documented workaround was the
defect**, and the prescribed fix was already shipped, so following the entry
would have produced no change and left the tree broken.

**Reproduced, not argued.** Host `darwin-arm64` → one run of the recipe above →
host `linux-arm64`. Then repaired and re-run under the new script → host stays
`darwin-arm64`, suite 221/0 in the container. Four measurements, both directions.

**Why it wasn't caught.** Nothing observes the host tree. The unit suite runs in
CI on linux, where a linux-only `node_modules` is correct, so the only surface
that can see the breakage is a developer's laptop — and the damage is silent at
write time and only surfaces on the *next* host run, by which point the container
run that caused it is far away. The dating is what closed it: `node_modules` and
`package-lock.json` share an mtime of 2026-08-24 19:11, inside the session that
ran the recipe.

**Fix.** `scripts/npm-in-docker.sh <package-dir> [npm args...]` — bind-mounts the
package, shadows `node_modules` with a per-package named volume, runs `npm ci`
into the shadow, then the requested npm command. The shadow now lives **wherever
an npm command meets a bind mount**, not only in compose, which is the property
that was actually missing. The host tree was reinstalled; `npm test` is 221/0 on
macOS again.

**Prevention.** The script replaces the recipe in `sdk/TODO.md` and
`ts/README.md`, so the written remedy is no longer the cause. It handles
SELF-CONTAINED packages only and **refuses the `web` workspace outright** rather
than half-running it: measured, `web` as a target fails web-admin's pretest with
`ENOENT /ts/package.json` (the sdk symlink points above the mount), then runs the
other three workspaces anyway and exits 254 — a partial run under a non-zero
code, the shape that gets skimmed as "noisy but passing". The web tree needs no
native binaries, so the host is the right place for it. A regression *test*
was considered and rejected: asserting "a container run leaves the host tree
alone" requires a docker-in-test harness to prove a property that is now
structural (there is no unshadowed mount left to exercise), and the guard would
cost more than the class it protects. Stated rather than skipped silently.

## 2026-08-24 (later) — the taxonomy claim was measured, and it was eight codes wrong

**Problem.** `sdk/TODO.md` asked whether `platform_not_found` should join the
`ErrorCode` taxonomy, and argued: *"Consistent across the three SDKs, so no
language is the outlier; that is why it reads as intentional and may be."*

**The premise was false twice over.**

1. **Consistency is not evidence of intent.** The three lists are hand-maintained
   from one SPEC, so a single omission propagates identically to all three.
   Agreement between them is exactly what a shared oversight looks like; it can
   never distinguish a decision from a miss.
2. **They were not consistent.** Measured: Go lacked six codes ts and Java had
   carried since ADR-071/072; ts and Java both lacked `mfa_registration_required`,
   which Go has had since ADR-061. Eight codes, in both directions.

The taxonomy also already held **six** entity-specific `*_not_found` codes, so
the alternative the item offered — "document that platform-scoped 404s normalize
deliberately" — was not a coherent rule either. It would have been an exception
by decree, with nothing for the next `*_not_found` to follow.

**Decision 1 — register it, and close the whole gap rather than the one code.**
Shipping `platform_not_found` "in lockstep" while eight codes stayed out of
lockstep would have been the ceremony without the substance.

**Decision 2 — `not_service` is NOT propagated.** ts and Java declare it; no
issuer handler emits it (the only near-match is the distinct
`role_not_service_typed`). A code with no producer is a phantom, and adding a
third copy spreads one. It is a reviewed exception in the parity gate, carrying
its reason, and removing it from ts/Java is filed rather than smuggled into a
release about something else.

**Decision 3 — accept the break, and name the migration.** A caller matching
`not_found` on a platform route now stops matching. That is behaviour-breaking
even though the change is purely additive to a union, so all three changelogs
say BREAKING and give the remedy — match both, which is already the idiom the
sibling codes use. Zero first-party consumers branch on `not_found` for a
platform route; the exposure is external partners, and the cost of leaving it is
a taxonomy nobody can reason about.

**What registration BROKE, and why the existing test mattered more than the new
ones.** A registered code lands in `RealmError.Code` and is never copied into
the envelope siblings; an unregistered one survives only in the siblings. Go's
`mapServiceAccountErr` and `mapSourceErr` read only the siblings, via
`detailCode` — so the day their codes became canonical they stopped matching,
and stopped **silently**: the call returns a bare `*RealmError` and
`errors.Is(err, ErrSourceNotFound)` goes false at every call site with nothing
logged. `TestServiceAccounts_HandleTakenMapsSentinel` caught it on the first
run. `integrations.go` had already hit this exact thing and fixed it inline with
a comment; that inline fix is now the named, shared `specificCode` helper, so
the next code to be registered does not re-earn the bug.

**Decision 4 — the gate is a separate CI job reading all three languages.** The
drift is invisible from inside any single language's suite, because each list is
individually self-consistent — which is precisely how it survived. The script
also checks Go's `knownCodes` map against Go's own const block (a second
hand-maintained list in one file, where a const that never reaches the map is
registered in name only), and refuses to pass when it parses implausibly few
codes: a regex that quietly stops matching would otherwise report perfect parity
across three empty sets. Five mutations; one found that the ts anchor matched
`ErrorCodeX` as a prefix and kept parsing a renamed union.

**Not done: `web-admin`.** Its browser transport keeps a **separate** 33-code
list against ts's 60, so the admin console still normalizes `platform_not_found`
— and 26 others. That is a bigger, older drift with its own release path
(a repack + re-vendor into `ui/`), and folding it in here would have hidden it
inside a release about something else. Filed.

## 2026-08-24 — the changelog gate derives its subjects, and refuses to check nothing

**Problem.** Three packages independently lost changelog history (`ts`
`0.29.0`–`0.35.0`, `web-admin` `0.8.13`–`0.8.17`, `java` `java-v0.34.0`). Two
TODO items proposed backfilling the entries. Backfilling is the wrong first
move: nothing failed when a release skipped its entry, so the next release skips
again and the backfill is re-earned. The mechanism goes first; the backfills stay
open and can no longer grow.

**Decision 1 — the subject list is the filesystem, never a list in the script.**
`npm` mode globs `web/packages/*` and adds `ts/`. This workspace has been burned
repeatedly by guards whose subject list was hand-maintained (root `TODO.md`, the
2026-08-02 sweep: three findings in one day, every one a check whose subjects
were enumerated by hand). The cost of deriving is that the gate sees packages the
publish workflow does not — which is the point, and is what it found: two
non-private packages, `@realm-id/web-firebase` and `@realm-id/web-google`,
versioned `0.4.0` and **404 on the npm registry across every version**, absent
from the workflow's `for pkg in core react bff-realmid admin` loop.

**Decision 2 — record "not published" in the package, not in the omission.**
Both are marked `"private": true` rather than special-cased in the gate. npm
itself then refuses to publish them, and the fact stops depending on a name
being missing from a `for` loop in a YAML file. They are genuinely superseded:
`realm.signIn(type)` in `@realm-id/web` reads the provider's public config from
`realm.providers()` and needs no adapter package. `web/README.md` had been
telling partners to install exactly one of the two — an `npm i` that 404s — and
its "Release status (2026-06-03)" block still claimed the whole `0.4.0` line was
unreleased. Corrected against the registry, not against the repo.

**Decision 3 — a missing CHANGELOG.md is a failure, not a skip.** Three web
packages had none at all. Treating that as "this package doesn't keep one" is
how fourteen published versions went unrecorded without ever looking wrong. All
three are seeded from their current version, each stating plainly where the
earlier history is (`git log`, and for `bff-realmid` the monorepo changelog's
own `web-bff-realmid/v0.3.x` headings). **Nothing is reconstructed from commit
subjects and presented as a record**, and the `bff-realmid` entries are NOT
copied out of the monorepo file — two copies of one changelog is the mechanism
that lost `web-admin` `0.8.13`–`0.8.17` in the first place.

**Decision 4 — `go` is gated even though its remedy comes late.** The module
publishes by tag push, so the check necessarily runs after release. Unlike the
`Version`-const check, that is acceptable here: prose is not immutable the way a
module hash is, so a red gate means "write the entry", never "re-point the tag".

**What the mutations were worth.** Seven were run; six confirmed the intended
check. The seventh found a defect in the gate itself: with the derivation
returning nothing, `set -u` aborted on the empty array *before* the "inspected 0
packages" guard could run — exit 1 with no diagnosis, in exactly the case that
guard exists for. A zero-subject guard placed after the loop it protects cannot
fire. Moved above it; both empty cases (no directories, all directories private)
now exit 2 with a distinct message.

## 2026-08-23 (later still) — SPEC §10.4's "backstop" claim is WITHDRAWN (ADR-096 D3)

§10.4 said: *"The server's `RequireMFA(pattern, opts)` registry is the backstop
for non-SDK callers."*

Under ADR-096 D2 that is not merely unimplemented, it is **impossible**: the
route→policy map lives in the enforcing backend, RealmID stores no list of a
partner's operations, and **you cannot back-stop a policy you do not hold**.

Corrected rather than left standing, because the sentence is load-bearing in the
wrong direction: the next reader designs against a guarantee that is not there
and ships an unenforced gate. The replacement says what the issuer registry
actually is — the gate for RealmID's OWN auth-surface operations, where RI is
the enforcing party — and points a non-SDK adopter at
`issuer/docs/partner-integration-guide.md` §5.1, which now carries the HTTP-level
contract they need.

No package version moves: this is a SPEC edit with no behavioural change in any
language SDK.

## 2026-08-23 (later) — tag hygiene extended to ts/java, and the one check that can actually prevent

Both residuals filed earlier today were decided by the repo owner and shipped:
`annotated-prepublish` wired into `publish-npm.yml` and `publish-maven.yml`, and
`unreleased-go` wired into the CI Go job.

### ts/java: the ORDERING mattered more than the decision

The filed question was whether to enforce annotation on `ts-v*` / `java-v*` at
all, given npm and Maven Central are immutable by policy so a moved tag costs
provenance rather than correctness. Answer: enforce.

Wiring it exposed something the question had not: **for these two, the check runs
BEFORE anything is published**, because the tag merely triggers a publisher. So a
lightweight tag is still the operator's to fix — delete it, re-cut with `-a`,
push. That is the exact opposite of `go/v*`, where the tag IS the release and the
only remedy is the next patch version.

Printing Go's remedy here would tell an operator to burn a version number for a
tag they could simply recut. Hence a separate `annotated-prepublish` mode whose
sole difference is the remedy it prints, with the caveat that a re-RUN after a
partial publish must not delete the tag. The check is the FIRST step in both
publish jobs so that the "nothing has been released yet" premise it states is
actually true.

### `unreleased-go`: a policy, adopted knowingly

`tag-hygiene.sh unreleased-go` runs on main and every PR: if `const Version` is
`V` and `go/vV` exists and `go/` differs from that tag, it fails and says to bump
the const before merging.

This is the only check in the repo that can prevent rather than report, and it is
aimed at the root shape of the 2026-07-05 incident — a tree changed, the version
did not, and the "fix" was to move the tag. The two tag-time checks cannot help
there: by the time either runs, the tag exists and the proxy may have served it.

**Its cost is a workflow policy and was accepted as one:** after a release, the
first PR touching `go/` goes red until someone bumps the const. That is not a
side effect to apologise for — the skipped bump is the defect. It was filed as a
decision rather than shipped with the earlier work precisely because it changes
how every Go PR merges.

Mutation-verified against the real tree rather than a fixture: declaring the
already-released `0.44.0` makes it fail and print the 12 files that have changed
since that tag. With today's unreleased `0.45.0` it passes, correctly, because
nothing is tagged under it.

`actionlint` and `shellcheck` clean; every mode exercised locally against the
real repository, since Actions is still down.

## 2026-09-06 — `sdk/web/packages/*` gain a CI runner (W1-A)

**What.** `.github/workflows/ci.yml` gains a `web` job: checkout, Node 20 (npm
cache keyed on `web/package-lock.json`), `npm ci` in `web/`, `npm run
typecheck` then `npm test`, both via the workspace root's existing
`--workspaces --if-present` scripts — same shape as the `ts` job (typecheck
before the suite, since `node --test` runs each file through `tsx`, transpile
only, no typecheck). `scripts/preflight-check.sh` gained the matching local
gate (loud-skip on missing `web/node_modules`, per the `ts` gate's own
pattern — a skip is not a pass) and `scripts/preflight-parity.sh` gained the
`web:` command pairs so a drift between the workflow and the local script is
caught the same way it already is for `ts`.

**Why.** `sdk/web/packages/{core,admin,bff-realmid,google}` each define a
`test` script and ran NOWHERE — not in CI, not in `make check` — despite
shipping to npm. `react` and `firebase` define no `test` script at all.

**Verified, not assumed.** Ran the new local path for real: `cd web && rm -rf
node_modules && npm ci` (this host's prior `web/node_modules` had a
linux-arm64 esbuild binary left over from an earlier Docker-bound session —
darwin-arm64 tsx/esbuild failed until reinstalled clean, the same class of
trap as the `ui/web` rollup-native-binary issue), then `bash
scripts/preflight-check.sh`: 209 tests across the 4 gated packages (core 90,
admin 96, bff-realmid 11, google 12), all green, typecheck clean across all 6
packages. Also verified fresh in `node:20-bookworm-slim` (mirrors
`ubuntu-latest`) to rule out any host-specific pass. `admin`'s `pretest`
(`npm --prefix ../../../ts run build`) resolves `tsc` even when `ts/`'s own
`node_modules` is absent, because `npm run`'s ancestor-`node_modules/.bin`
PATH augmentation reaches `web/node_modules/.bin/tsc` (hoisted by the `web/`
workspace) — confirmed by moving `ts/node_modules` aside and re-running; the
`web` job therefore needs only `web/`'s own `npm ci`, not a second one in
`ts/`.

**react/firebase — reported, not invented.** Per the plan's own instruction,
no placeholder tests were written for either package. Filed in `sdk/TODO.md`:
both ship to npm gated by nothing.

**Known conflict, left for a human.** `Realm-ID/sdk` PR #2
(`ci/workflow-hygiene-clean`) SHA-pins every action reference in `ci.yml`
(`actions/checkout@v7` → a pinned SHA, etc.) and adds a repo-wide
`defaults.run.shell: bash`. This change adds the `web` job using the
CURRENT unpinned `main` style (`actions/checkout@v7`, `actions/setup-node@v5`)
to match the job it sits beside. The new job is appended after `ts` and before
`java`, so the diffs should not textually conflict on merge — but whoever
lands PR #2 second will need to also pin the `web` job's two action refs, or
the pinning sweep will have missed a job that did not exist when it was
authored.

## 2026-09-06 — a swagger.yaml contract-parity gate, and why the taxonomy gate could never be one (W1-B)

**What.** New `scripts/contract-parity.py` (+ `scripts/contract-parity.test.py`,
run first, per the checker-tests rule) checks request/response field names and
required-ness for five HTTP operations, all three languages, against
`../issuer/docs/swagger.yaml` — the sibling checkout this umbrella workspace
treats as the authoritative HTTP contract. Wired into `make check`
(`scripts/preflight-check.sh`) and `make self-test` (`Makefile`). **NOT**
wired into `.github/workflows/ci.yml` — a different task (W1-A) is live on
that file this session, and this gate needs a sibling `issuer/` checkout that
plain CI (`actions/checkout` on `Realm-ID/sdk` alone) does not have; wiring it
into CI is filed in `sdk/TODO.md` as its own step (composite checkout of both
repos, or a spec artifact copied in).

**Why an across-SDK taxonomy check is not a contract check.**
`scripts/taxonomy-parity.py` compares the three SDKs' error-code lists AGAINST
EACH OTHER. That is a REAL and different question from "do the SDKs match the
server" — it can only ever catch one language drifting from its siblings, by
construction. It cannot catch all three SDKs sharing the same wrong belief
about the server, because there is nothing outside the three for that
agreement to be checked against. That is exactly what happened twice, per
`tests/sdk-e2e/README.md`: every SDK sent a retired `role_id` on
`integrations.install` (issuer required `permissions` since ADR-101 D7 —
every real call 400'd) and TS `listSessions` decoded `{sessions: []}` while
the issuer answers `{items, next_cursor, total}`. Three-way agreement was
maintained the whole time; it was agreement on the wrong thing. Closing that
gap needs a FOURTH party in the comparison — the spec — which is what this
gate adds.

**Scope, deliberately narrow.** Five flat-object contracts: the two the
documented defects touched (`integrations.install`, `integrations.register`),
`auth.listSessions`' response envelope, and two ADR-driven write bodies
(`roleTemplates.create` — ADR-101; `userApiKeys.create` — ADR-100, the
"absent cap meant no restriction" surface). Deliberately does NOT cover
`/auth/login`'s grant-type `oneOf` or `RealmConfigPatch`'s nested JSONB knob
groups — the hand-rolled indentation-based YAML reader (stdlib only, no
PyYAML, matching `taxonomy-parity.py`'s own no-new-dependency shape) can read
a flat `required: [...]` + `properties:` block correctly; forcing it through
a `oneOf` or a multi-level nested object without a real schema library would
either miss real drift or invent it. Widening the contract list one entry at
a time is `sdk/TODO.md`'s job, not a one-shot rewrite into a general parser.

**A missing spec fails LOUDLY (exit 2), never silently.** The spec lives in a
different repo (`issuer/docs/swagger.yaml`, a sibling checkout, not vendored)
— this workspace has repeatedly shipped a gate that went green by not
running (`sdk/TODO.md`'s guards-that-report-nothing lesson;
`todo-ranking-hygiene.py`'s "closure that had not happened"). `check` is
offline by the Makefile's own contract, so the checked-out file is the
source of truth, never the live `GET /.well-known/openapi.json`.

**Verified, not assumed — first run found NO drift** in the five contracts
checked: `python3 scripts/contract-parity.py` exits 0 against the real tree
(`ts`/`go`/`java` all match `swagger.yaml`'s required fields and property
sets, including the two previously-documented defects, which are already
fixed in all three languages). This is a real, checked finding, not an
assumption that the SDKs are clean — the negative test below proves the
mechanism would have caught it had it still been broken.
`scripts/contract-parity.test.py` — 11 assertions, including the load-bearing
negative case: a throwaway fixture reproducing the exact ADR-101 D7 shape
(spec requires `permissions`, a planted TS fixture sends `role_id` instead)
is asserted to report `drift=True` naming that field. A checker that always
says "PARITY" is a scarier bug than the drift it exists to catch.

**No baseline mechanism added.** The brief asked for one only if the first
run's true-finding volume were large enough to need triage; it was not (zero
findings), so none was built. If a future contract addition finds real drift
that cannot be fixed in the same pass, add `EXTRA_OK`-style documented
exceptions (see `taxonomy-parity.py`'s own `EXCEPTIONS` dict for the pattern:
printed every run, never silent) rather than skipping the contract.
