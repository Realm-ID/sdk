# Partner Integration Guide

> **Published here, in the PUBLIC `Realm-ID/sdk` repo, as of 2026-08-28.** This
> guide used to live in `Realm-ID/issuer`, which is private — so the page that
> answered partners' most common question was unreachable to every partner. An
> integrator told us. It is here now, and `Realm-ID/issuer` keeps a pointer
> rather than a second copy.
>
> **A note on the references.** This guide cites ADR numbers
> (`issuer/docs/adr/`), `issuer/docs/swagger.yaml`, and sequence diagrams that
> all live in that private repo. The citations are kept deliberately: they say
> exactly what decision a behaviour comes from, so you can hold us to it and ask
> for a specific document by number. **Ask and we will send you any ADR named
> here.** The two documents you never need to ask for are this one and
> [`SPEC.md`](../SPEC.md), both public.
>
> **Related, also public:** [`integration-guide.md`](./integration-guide.md) is
> the SDK-shaped walkthrough (bootstrap → backend → frontend → operations); this
> guide is the platform-shaped one (the model, claims, RBAC, migration). They
> overlap and are being reconciled; where they disagree, `SPEC.md` wins.
>
> **Current as of 2026-09-01 (issuer v0.116.0, spec 0.38.0)** — audited
> line-by-line against the issuer source and the three published SDKs on
> 2026-08-31, then updated for ADR-102/103/104/105 on 2026-09-01; the sections
> that had drifted say so inline.
>
> ⚠️ A currency line is a CLAIM, and this one has been wrong before by fourteen
> months. If the version above is behind `GET /.well-known/openapi.json`, treat
> every statement here as unverified and read the source.
>
> Audience: a backend engineer at a partner platform integrating with RealmID. Features deferred past v1
> (cross-platform authorization endpoints, per-realm invitation TTL)
> are called out inline and catalogued in **ADR-035** — see §9.7 for
> the current list.
> Since v0.4 the surface has moved on substantially — two-endpoint auth
> (`/auth/login` + `/auth/token`, ADR-051), contact-as-identifier
> (ADR-042), workload identity federation (ADR-057, §6.5), and
> first-login MFA self-enrollment (ADR-061, §5).
>
> **Authoritative contract:** `issuer/docs/swagger.yaml`. Sequence
> diagrams (including error branches) live under `issuer/docs/diagrams/`.
> (Per the ADR-053 repo rename, these moved from `Realm-ID/api` to
> `Realm-ID/issuer`; GitHub auto-redirects old links.) This guide indexes
> those and fills the partner-integration gaps the contract alone doesn't
> cover.

## Architecture summary (ADR-041, BFF login)

New realms default to **BFF (Backend-For-Frontend) login**: every
`/auth/*` call against your realm carries `Authorization: Bearer
<platform_token>` minted from your `rk_live_…` API key. A direct
browser → RealmID `/auth/login` with no platform bearer is rejected with
`401 unauthorized` (login *always* requires a platform token, ADR-047 §2);
the `bff_bearer_required` sub-code is what every `/auth/*` call returns
when the platform bearer is absent. Since ADR-088 (issuer v0.67.0) that is
unconditional — the old per-realm `require_bff_login` opt-in is gone,
along with the public-client model it enabled.

```
┌──────────────┐      ┌──────────────┐      ┌──────────────────┐
│   Webapp     │─────▶│ Partner API  │─────▶│ RealmID          │
│  (browser)   │ user │ (your        │ +    │ auth.realmid.dev │
│              │ JWT  │  backend)    │ Auth │                  │
│              │◀─────│              │◀─────│                  │
└──────────────┘      └──────────────┘      └──────────────────┘
                       │  - holds rk_live_… in secret manager
                       │  - SDK exchanges for platform JWT (cached ~4m)
                       │  - attaches platform JWT to every /auth/* call
                       │  - forwards user's access JWT in X-User-Token
                       │    on /auth/sessions/* and /auth/mfa/*
```

The SDK (`@realm-id/sdk` for TS, `github.com/Realm-ID/sdk/go` for Go)
handles all of
this transparently — partner code calls `realm.auth.login(...)` /
`realm.auth.token(...)` / `realm.auth.logout(...)` and the SDK attaches
the right headers. See §6 below.

> **Who talks to whom (owner ruling, 2026-11-02).** A partner's BFF never talks to the RealmID BFF
> (`api.realmid.dev`). Every BFF, RealmID's own and every partner's, talks only to the RealmID issuer
> (`auth.realmid.dev`). Every client (a browser app, a CLI, a sync agent) talks only to its own BFF.
> So a flow meant for partners is never a route on `api.realmid.dev`: it is an issuer route, or SDK
> logic running inside your BFF over issuer routes.

This is the entry point for any platform integrating with RealmID. It does not replace the ADRs or `design.md` — it indexes them and fills the gaps a real partner hits when wiring things up.

## 0. Getting started (one-time setup)

Operator-side bootstrap, once per environment (see ADR-028):

1. Point a fresh Postgres + Redis at the compose stack.
2. Run `cmd/realmid-seed` against the empty Postgres. The binary
   applies the baseline schema itself (`migrations.ApplyBaseline`)
   and then inserts the base realm + base admin tenant + signing
   key + bootstrap invitation + default `realm_clients` rows in a
   single deferred-FK transaction (ADR-037).
3. Capture the emitted lines:
   ```
   BASE_REALM_ID=<uuid>
   BASE_TENANT_ID=<uuid>
   BOOTSTRAP_INVITATION_ID=<uuid>
   ```
4. Copy `BASE_REALM_ID` into the main api process env as
   `REALMID_BASE_REALM_ID`. The api refuses to start without it
   (ADR-015 `validateBaseRealm`).
5. Start `cmd/realmid`. Accept the bootstrap invitation link via
   `app.realmid.dev` using Firebase to sign in; that creates the
   first `users` row for the operator.

From that point forward the operator can create platform realms
via the self-serve flow (§1 below + `docs/diagrams/platform-self-serve.md`).

---

## 1. The one-minute model

- You (the partner) get **one realm** per platform. A custom domain is
  **optional** (ADR-073): create the platform without one and it lives
  on its `<slug>.realmid.dev` hosted-login subdomain, with full
  login/JWKS/discovery/SSO; add a verified custom domain later via the
  realm-origins flow.
- Your users live in **tenants** inside your realm. One row per person per tenant (ADR-022).
- RealmID issues **JWTs**; your API verifies them using the SDK against RealmID's JWKS.
- You do **not** self-issue JWTs. You do **not** verify Firebase/Google tokens yourself (ADR-024).
- A user's tenant lives in the **JWT claim**, not in your session store (ADR-026).

If any of this conflicts with your current auth, see §7 Migration.

## 2. Terminology cheat sheet

See `design.md` §Terminology for the canonical definitions. The three that trip up partners:

| Your word (common usage) | RealmID word | Notes |
| --- | --- | --- |
| "platform admin" (admin of your platform) | **Realm Owner** or **Tenant Owner** | Not **Platform Admin** — that's RealmID's own operator. |
| "org" | **Tenant** | One tenant per organizational unit you isolate. |
| "outlet" / "branch" / "sub-team" | (partner-owned) | RealmID does not model sub-tenant structure (ADR-025). |

## 3. JWT claims you will receive

Every RealmID access token carries at least:

| Claim | Source | What you do with it |
| --- | --- | --- |
| `iss` | `https://auth.realmid.dev/{realmId}` | Validate prefix matches SDK `BaseURL` (ADR-020). |
| `aud` | The realm's intrinsic audience `realmid:<platform_ref>` (ADR-064) — frozen at platform creation, **not** your domain | Validate matches SDK `Audience`. |
| `azp` | For a login brokered by your backend (the normal case, ADR-041), the **fingerprint of the platform API key** that backend signed in with (it looks like `apikey:abc123…`); only for a direct, non-brokered login is it the origin the person signed in from (e.g., `app.dealera.com`). | Tells your backends apart (one platform API key per BFF gives one `azp` each). Audit / analytics; don't gate authorization on it. |
| `sub` | RealmID user ID (UUIDv7) — **per (person, tenant), NOT per person** | Your FK to a RealmID membership **row**. Scope reads with `tenant_id`; never treat it as a person id — see the warning below. |
| `tenant_id` | RealmID tenant ID | **Authoritative** tenant boundary for the request. |
| `role` | The user's single role in that tenant | See §4 for how to extend. |
| `sid` | The session id (ADR-109). Stable across refreshes of one session. | Key session-level revocation and audit correlation on this. |
| `jti` | A fresh unique id for **this one token** (ADR-109 D3); it changes on every refresh. | De-duplicate or deny-list a single token. It is **not** the session id. |
| `exp`, `iat`, `nbf` | Standard | Standard. |

Partner API middleware must reject any token where `iss` prefix, `aud`, or signature check fails. The SDK does this by default.

> ⚠️ **`sub` IDENTIFIES A MEMBERSHIP, NOT A HUMAN — and this table said only "your FK to RealmID users" until 2026-09-02.**
>
> RealmID's `users` table is **per tenant**: one person who belongs to three of
> your organisations has THREE `users` rows with three different ids, and the
> token's `sub` is the id of the row **for the tenant in that token**
> (`Subject: tenantUser.ID`). `GET /me` exists precisely to fan a person's
> memberships out across those rows. So:
>
> - **Scope every lookup to the membership: `(tenant_id, sub)`.** That pair is
>   the identifier of "this person, acting in this organisation", which is the
>   unit RealmID authorizes.
> - **A `sub`-keyed row is a MEMBERSHIP row. Never let it become a person row.**
>   `sub` is unique per membership, so storing it as your own primary key is
>   sound *provided* every read is membership-scoped: a second membership then
>   simply inserts a second row, which is the correct shape for a per-tenant
>   model. The defect is not the key — it is any code that later reads that row
>   as "the user", counts those rows as people, or hangs person-scoped state
>   (preferences, billing identity, consent) off one of them. That code is
>   usually written much later, by someone who did not choose the key.
> - **To recognise the same HUMAN across organisations, do not use `sub`
>   at all** — correlate on your own identifier, or on the memberships
>   `GET /me` returns. There is no RealmID claim that identifies a person
>   across tenants.
> - **`sub` is STABLE.** Removing a user is a status transition
>   (`deactivated`), not a row deletion — nothing in the issuer hard-deletes a
>   `users` row — so a foreign key onto `sub` does not dangle when someone
>   leaves, and it does not change if they return.
>
> A partner repointed their users primary key at `sub` on the strength of the
> one-line description this table used to carry. Their reads were already
> membership-scoped, so the key itself was sound — but they had one production
> tenant, so nothing in their system had yet met a person with two memberships.
> The guidance above is what this table should have said before they read it.

## 4. Adding your own RBAC

> **⚠️ Breaking, ADR-101 (2026-08-30): you can no longer author a role in
> RealmID.** `POST /platforms/{id}/roles` and its `PATCH` / `DELETE` / `rename`
> siblings now answer `403 role_authoring_retired` for every realm but
> RealmID's own. `GET /roles` and `disable`/`enable` are unchanged.
>
> If you have product roles in RealmID today, they are being migrated to
> `member` and you have been notified separately. This section tells you where
> they go instead.

**RealmID's roles are RealmID's own administrative vocabulary.** A role in
`realm_roles` describes what a user in one of your tenants may do **to
RealmID** — manage members, mint keys, claim domains, revoke sessions. It has
never described your product, and after ADR-101 it is not permitted to pretend
to.

The set you get is fixed, and differs by level:

| your tenants are… | the roles they can hold |
|---|---|
| **orgs** in your platform realm | `owner`, `admin`, `member` |
| your own **admin tenant** (staff who run your realm) | `owner`, `admin`, `member`, `platform_api`, `platform_mgmt_api` |

A realm may **disable** `admin` — that is the one shaping decision left, and it
means "this realm has exactly one administrator, its owner". So do **not**
hardcode the names: `GET /platforms/{id}/roles` remains the honest way to learn
what a realm offers.

**The `role` claim is a contract with you.** The token carries the user's role
name verbatim, so any check of yours that reads that string (an RBAC rule keyed
on the `role` claim, a `role == "admin"` comparison, a stored role column)
breaks if RealmID renames, removes or splits a role. Treat a change to the role
vocabulary as a breaking change for you, and expect to be told before it ships.
The corollary: do **not** key your product's authorization off the RealmID role
name. That is what ADR-097 scopes are for (next section). Also do not let your
own test doubles echo any role name back as valid: a stub issuer that accepts
every role passes your suite for a role RealmID would refuse.

### Your product's roles live in your system

They reach RealmID as **ADR-097 scopes**, and the SDK ships the map:

```ts
import { scopesForRoles, validateRoleScopes } from "@realm-id/sdk";

// In YOUR repo, next to the roles it describes. RealmID never sees this.
const ROLE_SCOPES = {
  dispatcher: ["orders:read", "orders:assign"],
  accountant: ["invoices:read", "orders:read"],
};

// Once, at startup — a bad entry here costs a user their authority at request
// time, far from the typo.
for (const e of validateRoleScopes(ROLE_SCOPES)) console.error(e);

// Per user, for the org they selected. TWO calls — see §4.2.
const scopes = scopesForRoles(ROLE_SCOPES, user.roles);
const session = await realm.auth.login({ ... });          // no `scope` here
const mint = await realm.auth.token({                      // the scoped token
  refreshToken: session.refreshToken,
  tenantId,
  scope: scopes,
});
```

> ⚠️ **`scope` is accepted on `/auth/token` ONLY, never on `/auth/login`** —
> structurally, because the ADR-041 escort runs on `/auth/token` for every
> refresh class and a user therefore cannot self-assert a scope (§4.2). So the
> token `/auth/login` mints carries **no `scope` claim**, and against a
> default-deny route map it is refused everywhere: your backend must mint the
> scoped token before the user does anything. This snippet passed `scope` to
> `login()` until 2026-08-31; no SDK ever accepted the field there and the
> issuer never read it.
>
> ⚠️ **The SDK's `login()` MINTS as of go `0.53.0` / ts `0.46.0` / java
> `0.43.0`** (ADR-102 D10), which changes the snippet above for SDK callers
> though not the wire rule beside it. Once the tenant is settled `login`
> follows `/auth/login` with a `/auth/token` mint itself; a single-tenant
> login mints immediately, and a multi-tenant one returns the tenant list and
> refresh token for your app to settle with `completeLogin`. The visible half
> is that the `412 mfa_required` gate now surfaces from `login` rather than
> from your own `token()` call. Do NOT settle the multi-tenant branch with
> `selectTenant`: its `tenants[0]` fallback would mint for an arbitrary tenant
> and resolve THAT tenant's roles — a silent wrong answer rather than an error.
>
> `rolePermissions` is the other operand and IS accepted on both routes — but
> it is honoured by `grant_type=user_api_key` alone and inert everywhere else,
> because no other grant produces a capped token. It narrows a key's
> `permissions_cap`; it does not put a `scope` on the token. The two are
> different things (§4.1, and ADR-097's “three permission-shaped things”).

Go: `realmid.RoleScopes{...}.ScopesFor(roles...)`. Java:
`RoleScopes.scopesForRoles(MAP, roles)`. Both have the same `Validate`.

A role the map does not know contributes **nothing** — no error. That is
deliberate: raising would fail every login by a user holding a role you added
before your deploy, and refusing a login is far worse than issuing a token with
fewer scopes that your gate then refuses comprehensibly. `validate` at startup
is how you catch the gap.

The other half of the same idea — route → scope — is §4.2 below. Both maps live
in your repo; the SDK only evaluates them.

### Your role NAMES on the token — `product_roles` (ADR-102, issuer v0.116.0)

`POST /auth/token` accepts `product_roles`: an array of YOUR OWN role names for
the principal. RealmID mints it onto the access token verbatim and **reads it in
no gate** — not an authorization check, not an audit decision, not a UI
permission test. It is the third and last piece of getting your authorization
off our vocabulary, alongside `scope` (§4.2) and your own role→scope map.

**Wire it as a REALM-LEVEL HANDLER, not as a field on each call.** This is the
part to get right and the part this guide got wrong until 2026-09-01:

```ts
const realm = createRealm({
  realmId: process.env.REALM_ID!,
  apiKey: process.env.REALMID_API_KEY!,
  sessionStore: createMemorySessionStore(), // one replica; use a shared store for several
  // Runs at EVERY mint the SDK performs — login, tenant switch and refresh.
  productRoles: async (tenantId, userId) => rolesFor(tenantId, userId),
});
```

Go: `Config.ProductRoles` (`realmid.go`). Java: `Realm.Builder`.

The handler is what reaches your HUMAN users, because the SDK runs it wherever
it mints: `Auth.Login` → `mintProductRoles`, `CompleteLogin` on the multi-tenant
branch, and `Auth.Token` on refresh. If your users authenticate through a BFF —
i.e. your own code never constructs a `TokenRequest` for a person — then the
handler is the ONLY seam that reaches them.

⚠️ **Setting `productRoles` on a `TokenRequest` by hand covers only the calls
you write yourself**, which in a BFF deployment is typically the machine lane
(a sync agent, a job runner) and not your users at all. Our own SDK source says
so at the field: *"Normally you do NOT set this by hand: configure
`Config.ProductRoles`."* This guide previously showed only the by-hand form,
and a BFF-fronted partner following it would have wired the lane that was
already working and concluded ADR-102 changed nothing for their users. The
explicit field remains correct for a call you genuinely construct:

```ts
const mint = await realm.auth.token({
  refreshToken: session.refreshToken,
  tenantId,
  scope: scopesForRoles(ROLE_SCOPES, user.roles),  // AUTHORITY
  productRoles: user.roles,                        // by hand — the exception
});
```

**`scope` carries authority; `product_roles` carries a NAME.** Both ride the
same token and answer different questions. If you branch authorization on the
name you have rebuilt, one field over, exactly the coupling ADR-101 spent four
migrations removing — see "Your product's roles live in your system" above.

Four rules, each of which has a reason rather than a preference behind it:

- **Absent and empty mint the SAME token — no claim at all, never `[]`.** Every
  token issued before ADR-102 carries none, so your reader must handle absence
  regardless; making empty distinguishable would give you a difference you
  cannot rely on.
- **Your handler must be SIDE-EFFECT FREE.** The SDK calls it an unspecified
  number of times per mint, because it retries (3 attempts, ~50ms then ~150ms).
  A "role resolved" audit line or a billing hook inside it will fire two or
  three times per login.
- **A handler ERROR refuses the mint** rather than minting without the claim.
  Minting anyway would assert "this principal has no product roles", which is
  indistinguishable from the truth for a principal who genuinely has none — a
  silent under-grant that surfaces as a 403 storm in YOUR product against a
  `200` in ours.

  **Classify your handler's errors before you return them, though — "error"
  is not one category.** A partner's integration suite found this, and unit
  tests structurally could not: they stub the store, and only a real database
  raises it.

  | your handler hits | return | why |
  |---|---|---|
  | a transient failure (query error, timeout) | **an error** — refuse | the retry may succeed; if it does not, failing the login beats issuing a token that is denied everything for its lifetime |
  | a DETERMINISTIC data error — e.g. Postgres class-22 `22P02`, a subject that is not a UUID so no row is ever considered | **no error, no roles** | retrying cannot change the outcome, and refusing fails the login of a principal whose only fault is not being one of yours. Mint no claim and let your RBAC deny — a 403, not a 401 at login |
  | configured but not yet bound (no database supplied) | **an error** — refuse | "no roles" from a misconfigured process is indistinguishable from a realm where nobody holds one, which is the exact ambiguity this claim exists to remove |

  The test is not "did something go wrong" but **"can a retry change this
  answer?"** If it cannot, you are looking at a principal who has no roles here,
  not at a failure.
- **Bounds are 16 entries x 64 bytes**, each non-empty, valid UTF-8, no control
  characters. Deliberately NOT the `user_api_keys.max_permission_strings` knob
  that `scope` borrows, which already governs two unrelated things.

It is `/auth/token` ONLY, and that is structural rather than a preference: the
SDK handler is `(tenantId, userId) -> roles`, and at the moment `/auth/login` is
called the caller holds NEITHER input — login is what resolves the identity and,
on the multi-tenant path, what returns the tenant options.

⚠️ `product_roles` is a RESERVED claim name, so you cannot also send it through
`custom_claims`; that is a `400 reserved_claim_key`.

### Credential sign-in: password and one-time code (ADR-103/104, issuer v0.116.0)

`grant_type=password` is implemented. It has been recognised on the wire since
ADR-051 and refused with `400 unknown_method` ever since; there is a verifier
now. `identifier` accepts an email, an E.164 phone, or a USERNAME, classified
ONCE against three disjoint grammars — never tried as several kinds in turn,
which would make an identity depend on which store answered first.

- **A username is unique per TENANT, not per realm** — `alice` in two orgs is
  routinely two people. So a username login NEEDS a tenant: `tenant_id` if you
  send it, else the tenant bound to the request host through its ADR-094 domain
  grant. Explicit wins, because a partner BFF is server-side and its Origin is
  its own. Neither yielding one is `400 tenant_required`, a NAMED code: it is an
  integration mistake, not a wrong password, and the two must not look alike in
  your logs.
- **An ADMIN-set password is an ASSERTION, not a proof.** It is written with
  `must_change` and the next login answers `403 password_must_change` — NOT
  `invalid_credentials`, because the password was correct and saying otherwise
  sends the holder to a reset flow that does not exist. There is no
  "forgot my password" flow; an admin set is the v1 recovery path, stated as the
  real product gap it is. **This changes with issuer spec `0.53.0`** — an admin
  sends a reset link to a member with a verified email instead, and a handed-over
  password is replaced in the sign-in call itself. See the next section.
- **`delivery_mode: "sms"`** on `POST /auth/otp/issue` texts the code to the
  subject's phone (and `"whatsapp"` sends it there), through YOUR OWN provider
  account — see "Send sign-in codes by SMS or WhatsApp" below — and
  `purpose=login` accepts both for a principal of ANY
  kind. There is no fallback between modes: a subject with no phone is
  `400 no_delivery_address` and the issue FAILS rather than quietly mailing it.
- ⚠️ **BREAKING: a phone must be canonical E.164.** `+1 (555) 010-9999` is now a
  `400`; `+15550109999` is accepted. Every write path previously checked only
  for a leading `+`, which accepted both as two identities for one person. This
  is partner-visible on bulk import and the inline platform-owner path, both of
  which take phones from backends unattended — normalise at your input.

**Discovery tells you which of these a realm can actually complete.**
`GET /platforms/{id}/identity-providers` reports `credential_methods`, listing
`password` and/or `otp`. They can never appear in `providers`: that array is
`identity_providers` rows, a closed enum of IdPs each carrying a `client_id`,
and a password is not an IdP. **An ABSENT field means "the server did not say",
never "none"** — an older issuer omits it, and reading absence as an empty list
tells your login screen credential login is off when it is not.

⚠️ If you run a BFF that decodes discovery into a typed SDK struct and
re-serialises it, use go `0.53.1` / ts `0.46.1` / java `0.43.1` or later. The
`.0` releases had no field for `credential_methods` and therefore DELETED it in
transit, silently — credential sign-in was unreachable from any BFF-fronted
console.

### Send sign-in codes by SMS or WhatsApp with your own provider account (ADR-115 — issuer spec `0.60.0`)

RealmID has no phone sender of its own. To text or WhatsApp sign-in codes to your
users you give your realm YOUR Twilio and/or Meta account, and every code for your
realm goes out through it. You pay your provider directly, and a problem with your
account never affects another partner. Until you save credentials for a channel,
asking for it answers `503 delivery_unavailable` and your sign-in screen is told the
channel does not exist.

**1. Create what the provider needs.**

| Channel | In the provider's console | You will end up with |
|---|---|---|
| SMS (Twilio) | Your account's **Account SID**. Then either your **Auth Token**, or (preferred) an **API Key**: it is revocable on its own, so you can rotate it without touching anything else. Then a sender: a **From number** you own on that account, or a **Messaging Service**. | `AC…` Account SID; an Auth Token or an API Key SID (`SK…`) plus its secret; a From number such as `+15551234567` or a Messaging Service SID (`MG…`). |
| WhatsApp (Meta) | A **WhatsApp Business Account** with a registered phone number; a **System User** in Meta Business Manager with an access token that carries the `whatsapp_business_messaging` and `whatsapp_business_management` permissions; and an **authentication template with a copy-code button**, submitted and **APPROVED** by Meta. A template that is pending or rejected cannot be saved. | The phone number id; the WhatsApp Business Account id; the System User access token; the template's exact name and language, for example `login_code` and `en`. |

**2. Save them.** Any caller holding `platform:config` on your realm (an admin, or a
bot that holds it) can write. With the SDKs this is `realm.messaging`; over HTTP it
is the platform token you already use for realm config:

```bash
# SMS, with a Twilio API key and a From number
curl -X PUT https://auth.realmid.dev/platforms/$REALM_ID/messaging/sms \
  -H "Authorization: Bearer $PLATFORM_TOKEN" -H 'Content-Type: application/json' \
  -d '{"account_sid":"AC0123…","api_key_sid":"SK4567…","api_key_secret":"…",
       "from_number":"+15551234567"}'

# WhatsApp
curl -X PUT https://auth.realmid.dev/platforms/$REALM_ID/messaging/whatsapp \
  -H "Authorization: Bearer $PLATFORM_TOKEN" -H 'Content-Type: application/json' \
  -d '{"phone_number_id":"1098…","waba_id":"2210…","access_token":"EAAG…",
       "template_name":"login_code","template_language":"en"}'
```

Give exactly one way to authenticate to Twilio (an Auth Token, or an API Key SID with
its secret) and exactly one sender (a From number in `+` international form, or a
Messaging Service SID); anything else is `400 invalid_channel_config` naming the field.

- **Before anything is stored, RealmID asks the provider whether the credentials
  work, without sending a message.** If the provider says no, you get
  `422 channel_validation_failed` with the provider's own reason (for example "the
  template is not approved"), and nothing is saved. Fix it and save again.
- **Secrets are write-only.** `GET /platforms/$REALM_ID/messaging/sms` returns your
  non-secret settings plus `secret_hint` (the last four characters, so you can tell
  which credential is saved), `status`, `status_reason`, `validated_at` and
  `updated_at`, and never a secret. A save replaces the whole channel; to change one
  field, send them all again. `DELETE` removes it (and succeeds if there was
  nothing to remove). A channel nobody saved is `404 channel_not_configured`.
- Every save and delete is audited with who did it and the `secret_hint`.
  Whoever holds `platform:config` can point your sender at an account they control
  and read the codes in its message log, so grant it as carefully as you would a
  password-reset capability.

**3. What `operational` means.** A saved channel is `operational` when it passed the
check above and no failure caused by its configuration (a revoked token, a number your
Twilio account does not own, an unapproved template, a suspended account) has happened
since. Only `operational` channels appear in the `phone_channels` list that sign-in
discovery returns. If a real send hits a configuration failure, the channel flips to
`failing`, `status_reason` says why, and it **disappears from the sign-in screen** until
you either save fixed credentials again or RealmID's re-check, which runs every 10
minutes and sends no message, finds it working. A passing blip such as the provider
being briefly down or slow never hides a channel.

**4. Build the sign-in screen from discovery, and keep SMS visible.**
`GET /platforms/{id}/identity-providers` now also returns `phone_channels`, for example
`["whatsapp","sms"]`. Offer the phone option only when `credential_methods` contains
`otp` AND `phone_channels` is non-empty. **Absent means an older issuer; `[]` means
your realm has no working phone channel.** Then send the code with the channel the user
picked:

```bash
curl -X POST https://auth.realmid.dev/auth/otp/issue … \
  -d '{"subject_ref":"user:<id>","purpose":"login","delivery_mode":"whatsapp"}'
# 200 {"id":"…","delivered":"whatsapp",…}   (the code is NOT in the response)
```

That call needs a signed-in user. For a person who is NOT signed in yet, use the
sign-in send in step 4a below.

There is no fallback: a `whatsapp` request is never quietly sent as an SMS.
**Keep a "send by SMS instead" link next to WhatsApp whenever `sms` is listed.** A `200`
means Meta accepted the message, not that it arrived: if the number is not on WhatsApp,
or Meta holds the message back, nobody tells RealmID, and your user would otherwise wait
for a code that is not coming. If a send is refused with `503 delivery_unavailable`,
the response names the `channel` that failed (and carries `Retry-After`); offer the other one.
If the provider says THIS number cannot receive (invalid, opted out, not on WhatsApp; Twilio
`21608`, Meta `130497`), the answer is `400 no_delivery_address` naming the channel; that is the
number's problem, not yours, and the channel stays healthy.

**4a. Send the sign-in code (issuer ADR-116, spec `0.61.0`).** For a person who is not
signed in, your server asks RealmID to send the code, with the platform token you already
hold. SDKs: Go `Auth.SendLoginCode`, ts `auth.sendLoginCode`, java `auth().sendLoginCode`;
over HTTP:

```bash
curl -X POST https://auth.realmid.dev/auth/otp/send-login \
  -H "Authorization: Bearer $PLATFORM_TOKEN" -H 'Content-Type: application/json' \
  -H "X-On-Behalf-Of-IP: $END_USER_IP" \
  -d '{"identifier":"+919999000011","delivery_mode":"sms"}'
# 202 {"sent_if_registered":true}
```

- **The answer is always `202 {"sent_if_registered": true}`, by design.** It does not say
  whether the number belongs to anyone: an unknown number, a user with no phone and a failed
  provider send all answer the same, and the send happens after the response. Show the same
  text either way, for example "If this number is registered, we sent a code by SMS."
- `delivery_mode` is `sms` or `whatsapp` (or `email`, see 4b), required, no default and no fallback; offer only
  what discovery's `phone_channels` lists. `identifier` is strict E.164. `tenant_id` is an
  optional hint; send the same one when you later sign the person in.
- **Pass the end user's IP in `X-On-Behalf-Of-IP`** (SDK field `OnBehalfOfIP` /
  `onBehalfOfIp`). The per-IP limit protects your users only when you pass it. If you
  omit it, only the per-phone limit applies, and your own server's IP is never counted. If
  you pass something that is not an IPv4 or IPv6 address the call is
  `400 invalid_on_behalf_of_ip`. An IPv4 address is counted per address, an IPv6 address
  per `/64` prefix, so one household cannot dodge the limit by rotating addresses.
- Then, when the person types the code, call `otpLogin` / `OTPLogin` with the same
  `identifier` (and the same `tenant_id`, if one was sent).
- Errors: `403 method_not_enabled` (the realm has one-time-code sign-in off; hide the phone
  option), `429 sign_in_ip_rate_limited` and `429 phone_otp_rate_limited` (wait `Retry-After`
  seconds), `503 delivery_unavailable` (offer the other channel; Go `IsDeliveryUnavailable`,
  ts `isDeliveryUnavailable`, java `RealmException.isDeliveryUnavailable`).
  See the error reference.
- **Behaviour change for existing integrations:** `method_not_enabled` used to reach go/ts/java
  callers of the per-org domain-SSO routes as `details.server_code`. From the release that
  adds this call it is the error's `code` and is no longer in `details.server_code`.
- The limits: `phone_otp.sign_in_per_ip_per_hour` (default 10 per IP per hour, range 1-60,
  cannot be turned off) and the per-phone pair in step 5. Sign-in sends are counted
  separately from codes sent to signed-in users, so a burst of sign-in requests never blocks
  someone's MFA code.

**4b. Emailed sign-in codes (issuer ADR-123, owner opt-in).** The same call can email the
code: `delivery_mode: "email"`, with `identifier` set to the person's email address
(`{"identifier":"ana@acme.example","delivery_mode":"email"}`; SDK `deliveryMode: "email"` /
`DeliveryModeEmail`). Read this before you offer it:

- **It is the realm owner's opt-in, per realm, and off by default.** The owner turns on
  `email_otp_login_enabled` in the realm config, separately from the phone switch
  `otp_login_enabled`. Only the realm owner (the person who owns the realm's admin
  organization) can turn it on, and they must acknowledge the mailbox risk (anyone who can
  read a member's mailbox can sign in as that member). Until then the call is
  `403 method_not_enabled`: hide the email option.
- **It is never available on RealmID's own realm.** It exists for your partner realm only.
- **Run your own captcha.** RealmID has none on this route, so your own edge (your BFF or
  gateway) must verify one before it calls `sendLoginCode`. Without it anyone can make your
  realm send mail to any address.
- It is enumeration-safe like the phone send: the answer is always
  `202 {"sent_if_registered": true}`. A code is sent only to a VERIFIED email that is a
  sign-in contact (`email` in `contacts.unique_kinds`); any other address gets the same
  `202` and nothing is sent.
- Limits are their own `email_otp` group (`max_per_window` 5 and `window_seconds` 900 per
  address, `sign_in_per_ip_per_hour` 10 per end-user IP; ceiling 20 per 3600s), not the
  `phone_otp` ones. Past them: `429 email_otp_rate_limited` (per address) or
  `429 sign_in_ip_rate_limited` (per IP); wait `Retry-After` seconds.
- Then call `otpLogin` / `OTPLogin` with the same `identifier`. MFA still applies after the
  code, and an emailed code is never accepted as an MFA second factor.
- Turning it on from the admin SDK needs the acknowledgement: web-admin
  `platforms.updateConfig(id, { email_otp_login_enabled: true }, { acknowledgeMailboxRisk: true })`;
  without it the answer is `400 acknowledgement_required`.

**5. The limit.** By default one phone number may be sent 5 codes per 15 minutes in
your realm, SMS and WhatsApp counted together (switching channel does not reset it).
Past that, `otp/issue` answers `429 phone_otp_rate_limited` with a `Retry-After`
header in seconds. Change it with the realm config, which merges, so you may send one
key:

```bash
curl -X PATCH https://auth.realmid.dev/platforms/$REALM_ID/config \
  -H "Authorization: Bearer $PLATFORM_TOKEN" -H 'Content-Type: application/json' \
  -d '{"phone_otp":{"max_per_window":8,"window_seconds":900}}'
```

RealmID's ceiling is 20 codes per 3600 seconds, so `window_seconds` may not exceed 3600;
asking for more is refused (`400 invalid_config_value`), not trimmed. The limit protects the person whose phone it
is, so set it to what a real user needs, not to what you can afford.

### Password reset links and change at sign-in (ADR-111, ADR-104 amendment — issuer spec `0.53.0`, live since issuer `v0.134.0`)

> **Status, 2026-10-14: live.** The issuer side (spec `0.53.0`) has been in production since
> issuer `v0.134.0` (2026-10-13), and the Go SDK carries it from `v0.65.0`. The TypeScript SDK and
> `@realm-id/web-admin` wrappers are not yet published; until they are, call the HTTP routes
> below directly from TypeScript. **No Java SDK support** — Java callers use the HTTP routes
> below. SDK contract: [`SPEC.md`](../SPEC.md) §3.1, §4.1.4, §4.1.8, §4.10, §6.3.

**The rule, in one line:** an administrator never chooses the password of a member who has a
verified email — they send that member a single-use link, and the member chooses it. Only a
member with NO verified email can be handed a temporary password, and they must replace it the
first time they sign in. "Verified email" means an active email contact with `verified_at` set
(bulk import and `POST /platforms` set it; an admin invitation does not). Phones do not count
until SMS delivery ships.

| How a password comes to exist | Who types it | Allowed when |
|---|---|---|
| The member's own change, `PUT /me/password` | the member, signed in | always (unless the knob below is on and they have no verified email) |
| **Reset link** (new) | the member, from the mail | the member has a verified email |
| **Admin hand-over**, `PUT …/credentials` | the admin, then the member at first sign-in | the member has NO verified email, and the knob is off |

#### 1. If your backend calls `PUT /tenants/{tid}/users/{uid}/credentials` — this is the breaking part

A body with a `password`, for a member who has a verified email, now answers
**`409 reset_link_required`** where it answered `200`, and writes NOTHING — a `username` in the
same body is not written either. The fix is to send a link instead:

```http
POST /tenants/{tid}/users/{uid}/password-reset          (no body; needs users:manage)
→ 202 {"status":"sent","to":"a***@example.com","expires_at":"2026-10-09T10:30:00Z"}
```

Go: `realm.Tenants.Users.SendPasswordReset(ctx, tid, uid)`. ts:
`realm.tenants.users.sendPasswordReset(tid, uid)`. Sending changes no credential and signs the
member out of nothing, so it cannot lock anyone out; their current password keeps working until
they use the link. The address is chosen by RealmID (the member's first verified email) — no
field names one — and `to` is masked. Errors: `409 no_verified_email` (hand over a temporary
password instead), `429 reset_throttled` (more than 5 links for this member in an hour),
`404 user_not_found` (also for a member of another tenant), `400 unknown_method` (password login
off for the realm).

If you still want to set a USERNAME for such a member, send it alone, with no `password`.

`PUT …/credentials` also gains `409 verified_email_required` — see §3 below. The SDKs wrap this
route for the first time as `Tenants.Users.SetCredentials` / `tenants.users.setCredentials`; a
console offering "Set temporary password" must handle `reset_link_required` by offering the link
instead (the member can become verified between your read and your write).

#### 2. The reset page you serve, if your realm has its own domain

The mail links to:

```
https://<realm domain>/reset-password#token=<43 characters>
```

`<realm domain>` is your realm's own domain when it has one; otherwise a RealmID host
(`https://<slug>.realmid.dev`, else `https://app.realmid.dev`). **On your own domain, only you can
serve that page.** If you have not built it, members get a link to a 404 — tell us before you
send your first link and we will discuss pointing your realm's links elsewhere (a configurable
link address is a candidate follow-up, not built).

**The token is in the FRAGMENT (`#token=`), not the query (`?token=`), on purpose.** A browser
never sends the part after `#` to any server, so the token reaches no access log, no CDN log and
no `Referer` header. Keep it that way. The page MUST:

1. **Read the token from `location.hash`**, not from the query string.
2. **Remove it from the address bar at once** with `history.replaceState`, before any other
   request, so it is not left in history, a bookmark or a screenshot.
3. **Serve the page with `Referrer-Policy: no-referrer`** (a response header; add the
   `<meta name="referrer" content="no-referrer">` tag too if your host cannot set headers).
4. **Send the token only in a POST body** — to your backend, which calls RealmID. Never put it
   in a URL, and never log the request body of those two endpoints.
5. Load no third-party script (analytics, chat, tag managers) on this page: anything running
   there can read `location.hash` before step 2 runs. *(Our recommendation, not an issuer rule.)*

```js
// reset-password page, on load
async function onLoad() {
  const token = new URLSearchParams(location.hash.slice(1)).get("token");
  history.replaceState(null, "", location.pathname);        // token leaves the URL bar
  if (!token) return showState("invalid");
  const r = await fetch("/your-backend/password-reset/inspect", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  // 200 → show the form (keep `token` in memory for the submit);
  // otherwise map the error code (table below)
}
```

Your backend then makes two calls (anonymous at the issuer — the token is the credential; the
SDK sends its platform bearer, which must belong to the token's realm or the answer is
`reset_token_invalid`):

```go
// 1. on page load — writes nothing
insp, err := realm.Auth.InspectPasswordReset(ctx, token)      // insp.ExpiresAt
// 2. on submit
_, err = realm.Auth.ConsumePasswordReset(ctx, token, newPassword) // nil = password set; sessions ended by it are revoked locally (revoked_sids)
// own password (signed in): realm.Me.SetPassword(ctx, realmid.SetPasswordRequest{MeAuth: ..., CurrentPassword: old, NewPassword: new}) // other sessions revoked locally too
```

```http
POST /auth/password/reset/inspect   {"token":"…"}                        → 200 {"expires_at":"…"}
POST /auth/password/reset           {"token":"…","new_password":"…"}     → 200 {"status":"password_set"}
```

What the page shows:

| Answer | Code | Tell the member |
|---|---|---|
| inspect `200` | — | the form: new password + confirm (12 to 1024 characters, no other rules) |
| `400` | `reset_token_invalid` (or no token in the hash) | the link isn't valid; ask your administrator for a new one |
| `410` | `reset_token_expired` | links work for 30 minutes; ask for a new one |
| `410` | `reset_token_used` | already used; if that wasn't you, contact your administrator |
| `410` | `reset_token_superseded` | a newer link was sent, or the password changed; use the newest mail |
| consume `400` | `password_too_short` / `password_too_long` | inline on the field; the link is still good |
| consume `200` | — | password set, and they have been signed out everywhere; send them to sign in |
| `5xx` / network | — | nothing changed; try again |

Three things to get right:

- **A consume mints no session.** Send the member to your normal sign-in afterwards. Do not
  sign them in behind the scenes — every MFA and eligibility gate lives on the login path.
- **Do not auto-retry a consume.** If the response was lost, a replay answers
  `reset_token_used` even though the password WAS set. If you get `reset_token_used` straight
  after your own submit, say "your password may already be set — try signing in".
- **A successful consume signs the member out of every session**, everywhere, and RealmID mails
  them a "your password changed" notice (no link).

If your realm has no domain of its own, the link points at a RealmID host and RealmID's console
is the page. Confirm with us before relying on that for a `<slug>.realmid.dev` realm.

#### 3. The realm knob, and the promise your login screen shows

New realm setting `password_policy.require_verified_email` (default **off**; PATCH merges into
the `password_policy` object, and an unknown sub-key is a `400`). When **on**: no admin can ever
hand over a password (`409 verified_email_required` on a member with no verified email,
`reset_link_required` on one with); a member with no verified email cannot be given a username
either, and cannot set a password themselves. Credentials that already exist keep working.

Login discovery reports it, so your sign-in screen can state which promise applies:

```json
{"providers":[…], "credential_methods":["password"], "password_policy":{"require_verified_email":true}}
```

- `true` → "Your password is set by you, through a link sent to your verified email.
  Administrators never see it."
- `false` → "An administrator may set your first password. If they do, you must change it the
  first time you sign in."
- **absent → show nothing.** It appears exactly when `credential_methods` contains `password`;
  absent means "the server did not say", never `false`.

⚠️ If your BFF decodes discovery into the Go SDK struct and re-serialises it, use go `v0.65.0`
or later: an older struct has no field for `password_policy` and DELETES it in transit, exactly
as go `0.53.0` did to `credential_methods`.

#### 4. Change at sign-in — your login screen's second step

A handed-over password signs in with **`403 password_must_change`** (the password was correct;
it was set by someone else). Ask for a new password and resend the SAME login with
`new_password` added — one call replaces the password and signs in:

```go
sess, err := realm.Auth.PasswordLogin(ctx, realmid.PasswordLoginRequest{
    Identifier: id, Presented: temporaryPassword, NewPassword: chosen,
})
```

| Answer | Meaning |
|---|---|
| `200` | an ordinary login; MFA may still follow (`412`), exactly as without the field |
| `400 password_unchanged` | the new password equals the temporary one |
| `400 password_too_short` / `password_too_long` | 12..1024 bytes |
| `400 password_change_not_required` | this password was not handed over — nothing changed; use `PUT /me/password` |
| `401 invalid_credentials` | the temporary password is wrong; start again |
| `429 login_throttled` | too many attempts; wait |
| `5xx` | the NEW password may already be in force: retry with `presented = <new>` and no `new_password` |

Success signs the member out of every other session. In the SDKs, `password_must_change`,
`password_too_short` and `password_too_long` still arrive as `details.server_code` (code
`forbidden` / `bad_request`); the codes new in this release arrive as `error.code`
(SPEC §3.1).

### Attaching partner-owned DATA (not authority)

RealmID gives you **one role per user per tenant** (ADR-025). Use `PATCH
/tenants/{id}/users/{uid}/role` to change it (cannot set `owner` — use `PUT
/tenants/{id}/owner` for the explicit handover; cannot demote the last owner).
Since ADR-101 D6, **only the tenant owner may seat a principal at a role that
confers authority** — derived from the permission catalog, never from the name —
so a non-owner holding `users:manage` gets `403 role_owner_only` rather than
being able to promote themselves. The full management surface is in
`sdk/SPEC.md` §6.1–§6.3; domain SSO is claimed through the domains API
(ADR-094), not patched onto the tenant.

Two ways to attach data:

**(a) Inline custom claims on the JWT.** ⚠️ **Values come from YOUR SERVER, never the browser** (go `0.78.0` · ts `0.65.0` · java `0.62.0` with issuer `v0.151.0`, UNRELEASED): the SDK middleware's login, refresh, MFA-verify and recovery routes refuse a body carrying `custom_claims` or `customClaims` with `400 custom_claims_not_accepted` and fills the claims from the `customClaims(tenantId, userId)` handler you configure on the realm (SDK SPEC §10.2). **That refusal is the SDK middleware's alone: if you run your own BFF instead of the SDK middleware, never copy `custom_claims` from a request body.** Keys must also be printable ASCII and must not equal a reserved name in any letter case (`Sub`, `Token_class` are refused; SPEC §4.2). Custom claims ride on **`POST /auth/token` only** — the `custom_claims` field on `/auth/login` was deprecated with Sunset 2026-07-01 and is gone (the issuer ignores it on `/auth/login`; the SDK middleware's own login route answers `400 custom_claims_not_accepted` to it). Keys you pass on `/auth/token` land on the minted access token (e.g. `outlet_ids`, `feature_flags`, `region`), subject to two gates that both refuse loudly rather than dropping silently. First, every key must be on your realm's allowlist, `realms.config.access_token_custom_claim_keys` — a key that is not is `400 bad_request`, and the allowlist defaults to **empty**, so custom claims are something you turn on deliberately, not a field that happens to work. Second, reserved claim names are `400 reserved_claim_key` (ADR-097 D3 — a dropped claim is indistinguishable, from your side, from an honoured one, and once `scope` carries granted authority that difference is a gate that never fires). The reserved set is `iss`, `sub`, `aud`, `iat`, `nbf`, `exp`, `jti`, `azp`, `tenant_id`, `role`, `mfa_at`, `amr`, `scope`, `token_class`, `product_roles`, `sid`, `events`, and from issuer `v0.151.0` `acr` (re-read from `internal/tokens/tokens.go` on 2026-11-14, when `sid` and `events` were added here; `acr` is reserved by owner ruling 2026-11-14 because the SDKs read it as an MFA marker; first read 2026-09-01; `product_roles` joined the set in ADR-102 and this list omitted it until then, so a partner following the older text would have got a `400` for a key the guide implied was free). Claims are per-mint, like `scope`: send them on each `/auth/token` call (refresh and the ADR-031/032 tenant switch included) — they are not stored on the session. Use this when the data is small and needs to be available without a DB hop (a per-user list of the outlets or branches they may see is the archetype).

**(b) Partner-side lookup keyed on JWT subject.** Read `tenant_id` + `sub` off the verified claim — **both, as a pair** (§3's warning: `sub` identifies a membership, not a person) — and consult your own DB per request. Use this when the data is mutable mid-session (tokens won't reflect changes until next refresh) or too big for a claim.

Do **not** try to stuff extra roles into the RealmID JWT by overriding reserved keys — the mint refuses them (`400 reserved_claim_key`). Prefer `scope` over a role LABEL in `custom_claims`: a scope is what the SDK's route gate evaluates (§4.2), while a role label in a custom claim is a string only your own code will ever read.

**Role permissions on the RealmID admin surface (ADR-074).** Realm roles carry
a `permissions` array drawn from a closed `resource:action` catalog (`GET
/platforms/{id}/permissions`), and it is **enforced** on the RealmID admin
surface: a non-owner may call an admin endpoint iff their realm role grants the
matching permission. Permissions are resolved from the DB at request time (no
JWT claim), so a grant/revoke applies on the holder's next request. You can no
longer edit these — the set and its grants are RealmID's (ADR-101) — but you can
read them, and `GET /roles` is what tells you what a role in your realm actually
confers.

**Two per-role knobs were retired by ADR-101** and no longer appear on the wire:
`required_mfa_methods` (ADR-075) and `can_invite_roles` (ADR-076 WP4). Zero
realms had ever configured an MFA floor. The invitation scope bounded one of
four paths that seat a user at a role while the other three were unbounded;
ADR-101 D6 now bounds all four with one rule. The **per-realm** and **per-org**
MFA policies are untouched.

## 4.1 User API keys: `permissions_cap` is a cap, **never** a grant (ADR-084)

Your end users can mint API keys (`uk_live_…`) so third-party tools call **your**
API on their behalf. A key is minted through your BFF, is bound to the `users`
row of the person who minted it, and carries a `permissions_cap` — a list of
strings **in your vocabulary**, which RealmID stores and never interprets.
Exchanging the key (`grant_type=user_api_key`) returns an access token shaped
like this:

```json
{ "sub": "<the minting user's id>", "aud": "<your realm>",
  "permissions_cap": ["reports:read"] }
```

> ⚠️ **PLANNED, UNRELEASED (R58, R55; owner rulings 2026-10-27).** (1) A `user_api_key` sign-in
> returns an access token ONLY, with no refresh token, like every other bot sign-in (ADR-089's
> carve-out for user keys is superseded). When the token expires, present the key again; a revoked
> key then stops working on its next use. TODAY the issuer still returns a refresh token for this
> grant. (2) Every operation on the never-via-key list (the `x-realmid-human-only` marks in the
> swagger) refuses EVERY key session: capped keys, uncapped keys and legacy service-class
> `rk_live_` key sessions alike (ADR-084 amendment; today only capped keys are refused). A key
> session cannot be used to mint, rotate or revoke credentials.

### ⚠️ Breaking, ADR-100: you must now STATE the key's authority

`uncapped` is **required** on the mint body, and there is no default:

| `uncapped` | `permissions_cap` | result |
|---|---|---|
| `true` | empty / omitted | all **current and future** permissions of the holder |
| `false` | non-empty | capped to exactly those entries |
| `false` | empty / omitted | `400` |
| `true` | non-empty | `400` — self-contradicting |
| *omitted* | anything | `400 uncapped_required` |

`uncapped: true` also needs the realm's `user_api_keys.allow_uncapped`, which
defaults to **false** (`403 uncapped_not_allowed`).

**Why we broke this.** Until ADR-100, a body of `{"label": "x"}` — the shape
every client produced when the caller named no permissions — minted a key
carrying the holder's **full** authority. The direction was backwards from the
intuition it invited: *"I selected no permissions"* granted everything. That
same shape was also the only way to ask for an unrestricted key on purpose, so
we could not refuse the accident without refusing the intent.

**`uncapped` is forward-inclusive.** It is not a shorthand for "everything this
user can do today" — to freeze today's set, name today's permissions. And do not
render an all-current selection as "All permissions" in your console: it becomes
visually indistinguishable from an uncapped key, which rebuilds the same
confusion one layer up.

You can also now **change a key's cap in place** without re-issuing its secret:
`PUT /tenants/{tid}/users/{uid}/user-api-keys/{id}`, sharing this same write
schema. ⚠️ It is a **PUT: it resets what it omits** — read the key, change the
one field, send the whole shape back. A cap change takes effect at the **next**
token mint; tokens already issued keep their bound until they expire.

**The rule, and the whole of this section:**

> **Effective authority = `permissions_cap` ∩ the user's LIVE permissions in your
> system, re-resolved on every request.**

A cap can only ever *narrow* what the user can already do. It is not a grant, not
a scope, and not a snapshot of anything.

### Get this wrong and the failure is silent

Here is the version most people write if nobody warns them:

```js
// ❌ WRONG — treats the cap as a grant. Do not ship this.
const { permissions_cap } = decodeJwt(token);
if (permissions_cap.includes("reports:read")) return serveReport();
```

It reads fine and it passes every test you are likely to write, because on day
one it returns the right answer. Then:

- **Day 1** — Priya is an admin in your system holding `reports:read`. She mints
  a key capped to `["reports:read"]` for a reporting tool. The tool reads
  reports. Correct.
- **Day 30** — Priya moves off the reporting team. You revoke `reports:read` from
  her **in your database**, which is the only place it has ever existed.
- **Day 31** — the tool presents the same key. The token still says
  `permissions_cap: ["reports:read"]`, because the cap was fixed at mint and
  RealmID never learned about the change — it cannot, it does not know your
  vocabulary or your role model. The check above still passes. **The tool now
  reads reports Priya herself can no longer read.**

No error, no log line, no failed request. The key has simply outlived its
holder's authority, and it will keep working until someone notices.

### The correct version

```js
// ✅ RIGHT — the cap is one operand; your live permissions are the other.
const live = await yourDb.permissionsFor(claims.sub);
if (capAllows(claims, "reports:read", () => live)) return serveReport();
```

On day 31 `live` no longer contains `reports:read`, so the request is denied.
Demote the holder and every key they minted shrinks with them. That is the
property the cap exists to give you, and the intersection is the **required**
integration pattern — not a recommendation.

Our SDKs expose a helper whose signature *forces* the second operand, so the
one-operand version is not expressible:

| language | call |
|---|---|
| Go | `realmid.CapAllows(ctx, claims, "reports:read", resolver) bool` |
| TypeScript | `await capAllows(claims, "reports:read", resolveLive)` |
| Java | `CapCheck.capAllows(claims, "reports:read", resolveLive)` |

Use them. If you decode the JWT yourself, you are responsible for the
intersection, and the wrong version is three lines away.

### First, check whether you have the intersection at all

`capAllows` is named for the cap, and the cap only exists on **key-derived**
tokens. `permissions_cap` is minted in exactly one place in the issuer — the
`grant_type=user_api_key` exchange — so **a plain user session never carries
one.**

On a human session `capAllows` therefore reduces to *"does the live set allow
it?"* — a **one-operand check**. The cap contributes nothing, and the
"both operands must say yes" safety property described below is not the one you
are getting. Your resolver is the entire decision and has to be correct on its
own. That is fine and intended; what is not fine is believing otherwise, which
is easy to do because the function is the same one either way.

### The second way to get it wrong, and it passes the same tests

Reported by an integrator on 2026-09-04, who wrote it, shipped it, and found it
themselves. The signature makes the insecure ONE-operand form inexpressible —
you cannot ask "does the cap list this permission?" by accident. But nothing
stops the *second* operand from being derived from the first's source:

```js
// ❌ WRONG in a way that looks compliant. Do not ship this either.
const live = () => PERMS_BY_ROLE[claims.role];   // ← the token's own claim
if (capAllows(claims, "reports:read", live)) return serveReport();
```

Two operands, correct shape, every test green. And it re-introduces exactly the
staleness the two-operand contract exists to remove, because **`claims.role` is
on the token.** A demoted admin's token still says `admin`, so the resolver
hands back admin permissions and `capAllows` correctly allows them.

The distinction is subtle enough to be worth spelling out: the lookup above is
live with respect to *what a role can do*, and stale with respect to *which role
the person holds*. Change a role's permission set and it updates on the next
request. Change **who holds the role** and it changes nothing at all — which is
the case you actually care about.

**Rule: the resolver must not derive its answer from the token's own claims.**
Key it off `claims.sub` — an identifier — and read the authority from your
database:

```js
// ✅ RIGHT — the identity comes from the token, the authority does not.
const live = () => yourDb.permissionsFor(claims.sub);
```

This is the same staleness class as §4.1.1: authority resolved at mint time and
not re-checked. If you cannot make a per-request read cheap enough, ADR-107's
`notifyAuthorityChanged` closes it from the other end — but note that it closes
it for tokens, not for a resolver that is reading the wrong thing. Fix the
resolver first.

### Why RealmID cannot do this for you

The second operand — what the user may do *right now* — lives in your database.
RealmID never sees it, under any storage scheme, which is why we deliberately do
**not** store partner permission catalogs (ADR-084 §7.2). We shape-validate the
strings at mint (count and length only) and store them verbatim.

The one exception is keys whose audience is `realmid` itself — those caps are
validated against our own ADR-074 catalog at mint (`400 unknown_permission`) and
we perform the intersection ourselves before every authorization decision. That
does not help you: for a key minted in *your* realm, the enforcement is yours.

### Staleness, and why it always fails closed

- **You shrink a role** ⇒ live resolution shrinks on the next request ⇒ the key
  narrows immediately. This is the point.
- **You rename or delete a permission** while live keys reference it ⇒ the old
  cap string goes **inert** ⇒ the key under-grants. It never over-grants.
- **A role is deleted and recreated broader** ⇒ the key tracks the user's new
  authority **up to the cap**. This is inherent and correct: a cap is not a
  snapshot of the permissions the user held at mint time.

Every failure mode narrows authority. If you ever find one that widens it, that
is a bug — report it.

## 4.1.1 When you change someone's authority mid-session (ADR-107)

Everything above resolves at **mint** time. So when you demote someone, their
access token keeps the authority it was minted with until it expires — up to
your realm's `access_ttl_seconds`, **900 seconds** unless you set it. Inside
that window a just-demoted admin can still call the admin routes, including the
one that re-promotes them.

The SDK narrows this to 30 seconds, plus any clock difference between RealmID
and your server. **You call one method; the SDK owns the rest.** After you call
it, a token minted more than 30 s earlier (by your server's clock) is refused;
a token minted within those 30 s keeps its old authority until it is refreshed
or expires. If a demotion must take effect at once, end the session instead
(`sessions.revokeUser`, point 4 below). See *The limit, stated plainly* below.

### Wire a cache, then announce the change

```ts
const realm = createRealm({
  realmId, apiKey,
  sessionStore: createMemorySessionStore(), // one replica; use a shared store for several
  authority: new MemAuthorityCache(),   // single process ONLY — see below
});

// wherever your app changes someone's role
await realm.notifyAuthorityChanged({ subject: theirSub, intent: "demoted" });
```

That is the whole partner-side surface. There is no index to build, no jti to
capture, no `OnAuthSuccess` hook to wire — and nothing in the issuer changes.

### Five things you have to get right

**1. `subject` is the `sub` claim, and on this platform `sub` is a MEMBERSHIP,
not a person.** Every org a human belongs to gives them a different `sub`.
Demoting them in org A therefore leaves their org B token alone — which is the
correct blast radius — but it also means **passing an identity id here
propagates nothing at all, silently.** To cut someone off everywhere, call it
once per membership.

**2. Multi-instance? You need a shared cache.** `MemAuthorityCache` is
per-process. A marker written on one replica is invisible to the others, so the
demotion reaches only whichever replica happens to serve the next request. The
SDK **cannot detect** that you are running more than one, so it cannot warn you.
Implement the two-method interface over Redis (or equivalent) and pass that
instead.

**3. Handle `token_stale` as a REFRESH, never as a sign-out.** Your API will
start answering `401` with `"code": "token_stale"` on tokens minted before the
change. Branch on the **code**, before any generic 401 handling:

| code | meaning | your move |
|---|---|---|
| `token_stale` | authority changed | refresh once, replay |
| `refresh_invalid` | session is dead | re-authenticate |
| `unauthorized` | not allowed | show the error |

If you collapse every 401 into "sign the user out", you will sign people out on
**promotion** — on a grant that just widened their access. The browser SDK
already does the right thing; if you hand-roll the client, use
`isTokenStale(err)` and `tokenManager.handleStale(tok)`, which refuses to
refresh twice for the same token.

**4. Demotion does not log them out.** The user stays signed in and refreshes
into a narrower token. If you want them signed out, that is
`sessions.revokeUser` — a different call, on purpose, so a routine role edit
can never end someone's session by accident.

**5. Leave the marker's lifetime at its default.** The SDK keeps each marker
for 86400 s (24 hours, the issuer's access-token ceiling) plus the 30 s
allowance, so it
outlives every token minted before the change whatever your realm's
`access_ttl_seconds`. You may pass a shorter lifetime per call (Go
`AccessTokenTTL`, TS `accessTokenTtlMs`, Java `accessTokenTtl`) to keep a
shared cache smaller, but never shorter than your realm's
`access_ttl_seconds`: once the marker expires, a token minted before the
change verifies again with its old authority for the rest of its life.

### The limit, stated plainly

**A change made anywhere that does not call `notifyAuthorityChanged` stays
stale for up to your realm's `access_ttl_seconds`.** That includes the RealmID
console, the CLI, a database edit, and any of your own back-office tooling that
skips the call. This is the accepted cost of a cache that lives in your process
rather than behind an issuer round-trip on every request.

**900 seconds is the number to plan against**, not the 30 s (plus the clock
difference between RealmID and your server) you get on the paths you do
instrument (a token minted within 30 s before the call keeps its authority
until it is refreshed or expires). To check your realm's actual value, read
`access_ttl_seconds` from `GET /platforms/{id}/config` — **`0` there means
"never set", so the 900s default applies; it does not mean zero.**

## 4.2 Route authorization: `scope` on the token (ADR-097)

§4.1 covers keys. This covers **every** authenticated request, which is the far
more common case — and until ADR-097 the SDKs gave you nothing for it, so you
hand-rolled a gate and `capAllows`'s safety property applied on the key path and
nowhere else. (The gate shipped with ADR-097; the way to MINT the claim it reads
did not arrive until go `0.49.0` / ts `0.42.0` / java `0.39.0` — see below.)

**The division of labour, stated once:**

| Owner | Artefact |
|---|---|
| RealmID | identity, attestation, session lifecycle, the token |
| **you** | the route → scope map, and the map from YOUR roles to scopes |
| the SDK | the gate that evaluates one against the other |

You add an endpoint by editing **your repo**. No RealmID call, no config write,
no deploy coupling. RealmID stores no catalog of your scopes and never will.

### Three things that look alike, and are not

You will meet three "lists of permission strings" in this API. Getting them
mixed up is the most common integration mistake, so here they are side by side:

| | RealmID role `permissions` | key `permissions_cap` | token `scope` |
|---|---|---|---|
| Answers | what may my admin do **inside RealmID**? | what is the ceiling on this key? | what may this user do **inside MY product**? |
| Whose words | RealmID's, fixed catalog | **mine** (see below) | **mine** |
| Does RealmID check them? | yes, always | only for `realmid`-audience keys | never — shape only |
| Where's the other half? | n/a | my database, via `capAllows` | my route map |

**`permissions_cap` is the one that shifts.** A key's audience is the realm the
user lives in — you never set it. For a key minted in **your** realm the strings
are yours and we shape-check them only (count and length); we cannot validate
them, because the vocabulary and the second operand both live in your database.
The exception is a key minted in **RealmID's own base realm**, where the
vocabulary is our ADR-074 catalog and we do validate it (`400
unknown_permission`) — that is us being a platform on ourselves, not a rule
about you.

That is also why the scope rename below refuses a `realmid`-audience realm, and
why it never touches role `permissions`.

> **"Your roles" are not RealmID roles — do not reach for `permissions` here.**
> A RealmID custom role's `permissions` array (§4 above) is a closed catalog
> governing the **RealmID admin API**: `users:manage`, `signing_keys:rotate`,
> `platform:config`. It answers "what may my admin do inside RealmID?". A scope
> answers "what may this user do inside **my** product?". Different question,
> different system, different vocabulary — which is also why the scope rename
> below does not touch role permissions. Your role → scope map belongs in your
> database, next to your roles.

### If you kept a pre-cutover decider, its ramp is the branch nobody tests

Migrating onto ADR-097 usually means keeping the old authorization path around
and choosing between them on whether `scope` is populated:

```js
const scopes = ScopesFrom(claims);
if (scopes.length === 0) return legacyDecider(claims);   // ⚠️ the ramp
return scopeAllowsAny(claims, ...required);
```

In normal operation `scope` is always populated, so the ramp is dead code from
the day you write it — and it is dead code that decides authorization. The day a
mint lane hands back a token with no `scope`, every request takes that branch at
once, and you are running an authorization model you stopped testing months ago.
This is not hypothetical: it is exactly what a partner hit when two login lanes
minted no `scope`.

Note that the SDK's own gate **fails closed** here — `ScopeAllowsAny` returns
false on an empty scope set, and `ScopesFrom` returns nothing for an absent
claim. The degradation is never the SDK's; it is the ramp catching that refusal.

**Treat an empty `scope` as an incident signal, not as a fallback condition.**
Log it loudly, alarm on a sustained rate, and prefer failing closed to deciding
by another route. If you must keep a ramp, put an expiry date on it and make
sure it is exercised by a test that runs on every build.

### How you get a scoped token

Ask for it on `POST /auth/token`, **from your backend**. Use your SDK:

```go
// Go — go/v0.49.0 and later
mint, err := realm.Auth.Token(ctx, realmid.TokenRequest{
    RefreshToken: rt,
    TenantID:     tenantID,
    Scope:        []string{"orders:read", "orders:write"},
})
```

```ts
// TypeScript — @realm-id/sdk@0.42.0 and later
const mint = await realm.auth.token({
  refreshToken: rt,
  tenantId,
  scope: ["orders:read", "orders:write"],
});
```

```java
// Java — dev.realmid:sdk:0.39.0 and later
TokenResponse mint = realm.auth().token(
        TokenRequest.of(rt, tenantId)
                    .withScope(List.of("orders:read", "orders:write")));
```

> ⚠️ **Before go `0.49.0` / ts `0.42.0` / java `0.39.0`, no SDK could send this
> field at all** — the enforcement half of ADR-097 shipped in all three and the
> mint half in none, so the example below was the only way to reach it. If you
> are pinned below those versions, either upgrade or use the raw call. Reported
> by an integrator; see `CHANGELOG.md`.

Or on the wire directly:

```json
{ "tenant_id": "…", "refresh_token": "…", "scope": "orders:read orders:write" }
```

Space-delimited string on the WIRE, RFC 9068 §2.2.3 (which defines the claim by
reference to RFC 8693 §4.2, in RFC 6749 §3.3 format). **The SDKs take a list and
join it for you**, and refuse an entry that would not survive the join — which is
the whole reason they take a list: a space inside one entry is not an error on
the wire, it splits one scope into two and mints authority you did not ask for.

- **Charset:** printable ASCII minus SPACE, `"` and `\`. Case-sensitive, no
  normalization. A malformed entry is refused (`invalid_scope`) rather than
  reshaped — a space would split one scope into two, silently changing what you
  granted.
- **Bounded** by your realm's `user_api_keys.max_permission_strings` /
  `max_permission_string_len` (32 / 128 by default) — `too_many_scopes`,
  `scope_too_long`.
- **Re-resolved every call.** The claim is never stored on the session. Send it
  each time; omit it and no `scope` is minted.
- **Intersected server-side** when the session came from a user API key: the
  minted claim is `scope ∩ permissions_cap`, exact match, no wildcards. We do
  this so a caller who bypasses the SDK still gets a narrowed token.

> **Why "from your backend" is not a request we are making.** The ADR-041 escort
> runs on `/auth/token` for every refresh class, so a browser cannot reach it
> directly and self-assert a scope. It is structural.

### `role_permissions` — narrowing a key's cap per org (ADR-100)

Send `role_permissions` on `/auth/login` and `/auth/token` and the minted
`permissions_cap` claim becomes `stored_cap ∩ role_permissions`. It is the list
**your** role model says the holder has **in this org**, from your own
role → permission map — RealmID stores no partner catalog and will not resolve
it for you.

- **Optional.** Omit it and the stored cap travels unnarrowed, which is exactly
  the pre-ADR-100 behaviour, so nothing you have today breaks.
- **Safe to assert.** `A ∩ B ⊆ A` for every `B`, so a wrong or hostile list can
  only NARROW, never widen past the stored cap. We audit it as caller-asserted
  and unverified, and that is why we can accept it at all.
- **Send it on refresh too.** A user-API-key session IS refreshable, and a
  refresh that omits the list comes back **wider** than the token it replaced —
  silently, and on a schedule.
- **Ignored for an uncapped key**, whose claim stays absent whatever you send.
- ⚠️ **An empty intersection is `403 no_permissions_in_org`, never an empty
  claim.** The narrowing is per-org, so the same key mints in one org and is
  refused in another; the error names the org.

**Retiring a scope needs no API call.** `POST /platforms/{id}/scopes/remove` is
**deleted** (ADR-100 D10). Stop emitting the string in `role_permissions`, map
no route to it, and a stale entry in a stored cap never survives the
intersection again. `/scopes/rename` stays — that is the one you cannot do by
hand.

### Get this wrong and the failure is silent — again

The mistake here is not the same as §4.1's, and it is easier to make:

```js
// ❌ WRONG — a default that lets a route through.
function requireScope(req, needed) {
  const scopes = (req.claims.scope ?? "").split(" ");
  if (needed.length === 0) return true;          // "no policy? fine."
  return needed.some((s) => scopes.includes(s)); // any-of, silently
}
```

Two defects, both of which pass every test you would think to write:

- **`needed.length === 0` returns true.** Add an endpoint, forget to add it to
  the map, and it is *open* — to anyone with any token at all. Nothing errors,
  nothing logs. The map's silence became a grant.
- **`some` instead of `every`.** You write
  `requireScope(req, ["orders:read", "orders:write"])` meaning both, and get
  through on either. Half the evidence you asked for.

### The correct version

```js
// ✅ RIGHT — default DENY, all-of unless you say otherwise.
import { decideScope, validateScopePolicy } from "@realm-id/sdk";

const POLICY = [
  { path: "/health", public: true },                            // SAID, not assumed
  { path: "/orders/*/export", scopes: ["orders:export"] },      // specific first
  { path: "/orders/**", method: "GET", scopes: ["orders:read"] },
  { path: "/orders/**", scopes: ["orders:write", "orders:read"] }, // ALL of them
  { path: "/reports/**", scopes: ["r:a", "r:b"], anyOf: true },   // any-of, named
];

for (const e of validateScopePolicy(POLICY)) throw new Error(e.message); // at boot
app.use(createScopeMiddleware(POLICY));
```

**Default deny** is the property, and `public: true` is the price of it:
"unauthenticated" is something you SAY, never something you get by forgetting.
**First match wins**, so a specific rule goes before the general one it narrows.
**`validate()` at boot** catches a scope RealmID would refuse to mint — which
would otherwise present as a route no token can ever satisfy.

| language | layer 1 | layer 2 | layer 3 |
|---|---|---|---|
| Go | `realmid.ScopeAllows(claims, …)` | `ScopePolicy{…}.Compile()` | `.Middleware(…)` — `net/http` |
| TypeScript | `scopeAllows(claims, …)` | `decideScope(policy, …)` | `createScopeMiddleware` · `fastifyScopeHook` |
| Java | `Scopes.scopeAllows(claims, …)` | `ScopePolicy.of(…)` | `ScopeFilter` (servlet — works in Spring unchanged) |

There is no Gin / Echo / Fiber / Spring-native adapter, deliberately: these SDKs
take zero external dependencies, and importing a framework would put it in
everybody's tree including the people who do not use it. SPEC §11.5 has the
three-line snippet for any framework.

### `scope` or `capAllows`? Decide per operation.

They trade different things, and mixing them without deciding gets you the worst
of both.

| | token scope | `capAllows` (§4.1) |
|---|---|---|
| per-request I/O | none | one live read |
| revocation lag | your realm's `access_ttl_seconds` (1–86400) | **zero** |

**Token scope by default. `capAllows` for operations where a stale grant is
unacceptable** — money movement, permission administration, data export.

`capAllows` is **not** deprecated and is not going away. Token-carried scope
turns zero-lag revocation from *impossible* into *bounded*; it does not replace
it. Set `access_ttl_seconds` to the lag you can accept, and say what that number
is out loud when you pick it.

### Renaming a scope

`POST /platforms/{id}/scopes/rename` (realm owner) rewrites one of your scope
strings across every user API key cap in the realm, in one transaction:
idempotent, deduping on collision, `?dry_run=true` for the counts.

**Preview first.** It is not reversible in general — where a key held both
`from` and `to`, the merge destroys what a reversal would need. Removal is not
offered at all; it needs its own confirmation design and does not have one yet.

`realm_roles.permissions` is not touched: that column is validated against
RealmID's own catalog on every write, so it holds *our* vocabulary rather than
yours, and renaming there would rewrite an enforced permission.

### One thing that changed for you: minting a user API key is now BFF-only

`POST /tenants/{tid}/users/{uid}/user-api-keys` requires a **platform bearer**
in `Authorization` carrying the user's access JWT in `X-User-Token` — the same
ADR-050 shape as the rest of the partner-mediated surface. A bare user token
answers `401 platform_bearer_required`, and a platform bearer from a different realm answers
`403 realm_mismatch`.

`GET` and `DELETE` on that collection are **unchanged**. Creating a long-lived
credential is the operation that must be mediated by a confidential backend;
reading and revoking one you already hold is not.

## 5. Sessions, logout, MFA

- **Sessions:** one RealmID session per login. Concurrent session limits configurable per realm (design.md §Session Management).
- **Logout:** call the SDK — Go `realm.Auth.Logout(ctx, &realmid.LogoutRequest{RefreshToken: rt})`, TS `realm.auth.logout({ refreshToken })`. Revocation is immediate (DB + Redis); pass `AccessToken` too and the Go SDK's optional `RevocationCache` rejects that token's `jti` locally until natural expiry (through v0.62). **From SDK v0.63.0** `Logout` revokes the SESSION the issuer's logout response names (`sid`, from Issuer A) in both the `RevocationCache` and the session store, and uses `AccessToken` only as the fallback against an older issuer — only if it verifies and has not expired (SPEC §10.1 step 3a, §6.7.6). **From SDK v0.63.0** the middleware's own `POST /logout` also revokes the whole SESSION in your app (every access token of it, in every tenant) when the request carries the access token as a bearer, and a refresh refuses the session's older access tokens — SPEC §6.7 and §10.1 steps 3a/4b. Running several replicas? Supply a shared `SessionStateStore` (SPEC §6.7.5), or a logout on one replica is not seen by the others.
- **MFA at login:** configurable per realm/tenant, delegated to the provider when it supports it natively (Firebase, Google); otherwise handled by RealmID TOTP (ADR-008).
- **First-login MFA self-enrollment (ADR-061):** when a user logs into an MFA-required tenant with no factor yet, `/auth/login` returns `412 mfa_registration_required` with an `mfa_challenge_token` and `tenant_id`. The user (via your BFF) enrolls a TOTP factor through **`POST /auth/mfa/enroll`** — this is **refresh-authed** (the request carries the login session's `refreshToken` + `tenant_id`), so the **same** endpoint serves first-login enrollment *and* a logged-in user switching into an MFA-required tenant. The enroll response returns `{ secret, qr_url, recovery_codes, mfa_challenge_token, tenant_id }`; complete it by passing the **enroll-scoped** `mfa_challenge_token` to **`POST /auth/mfa/verify`** — a single verify both confirms the new secret and mints the token pair. There is **no** `/auth/mfa/confirm` step (it was removed in ADR-061; confirmation folds into verify). SDK: `selfEnrollMfa` (SPEC §4.8). **Note:** `recovery_codes` ARE redeemable — `POST /auth/mfa/recovery` (ADR-077 §2), and `POST /auth/mfa/recovery/regenerate` rotates them. This bullet used to say they were "not yet redeemable"; that stopped being true when the redeem path shipped.
- **MFA freshness model (SPEC §10.4):** access tokens carry an `mfa_at` claim — the unix-seconds timestamp of the user's most recent successful MFA verify. SDK middleware reads `mfa_at` and enforces a per-route freshness window (`maxAgeSeconds` or `requireFresh`); on miss it returns `412 mfa_required` with a sibling `mfa_challenge_token`. The realm-wide default window lives at `realms.config.mfa_session_ttl_seconds` (default 900s). When fresh MFA is needed mid-session, partners call `POST /auth/mfa/challenge` (bearer = current access token) to mint a step-up challenge, then `POST /auth/mfa/verify` to complete it — verify returns a freshly-minted access + refresh pair carrying the new `mfa_at`. Full contract in [SDK SPEC §10.4](../../sdk/SPEC.md).

### 5.1 Operation step-up MFA — implementing it WITHOUT our SDK (ADR-096)

If you use one of our SDKs, `realm.middleware({ mfaProtectedPaths })` does all of
this for you and you can skip to §6. This subsection is the contract for a
backend that talks to `auth.realmid.dev` over plain HTTP.

**Read this first: the `412` is YOURS to emit, not ours.** RealmID stores no list
of which of your operations need a step-up (ADR-096 D2) — your routes are not
ours to enumerate. Your backend decides, and `mfa_required` / `stale_mfa` /
`fresh_required` are codes *your* backend returns to *your* client. What RealmID
supplies is exactly two things: the `mfa_at` claim on every access token, and the
challenge/verify pair that refreshes it. Nothing more.

(The issuer does run a small internal registry of MFA-protected routes, but only
for RealmID's own auth-surface operations — e.g. rotating recovery codes — where
RI is the enforcing party. It is not a backstop for your policy and cannot be.)

**The `mfa_at` claim.** Every access token carries `mfa_at`: unix seconds of the
user's most recent successful MFA verify. It is absent (or zero) when the user
has never completed one on this session.

**The rule people get wrong: MFA proof is per `(session, tenant)` (ADR-059).**
A proof completed while the user was acting in tenant A does **not** carry into
tenant B, and a new session starts with no proof. So compare `mfa_at` from *the
token in front of you* — never cache "this user did MFA at T" against the user id.
Two concrete consequences:

- After a tenant switch (`POST /auth/token` with a new `tenant_id`), re-read
  `mfa_at`. Assuming it survived is the most common hand-rolled bug.
- After a step-up verify, the tokens you get back are scoped to a tenant. Make
  sure it is the tenant the user was operating in, or your retry will fail the
  same gate again and the user sees an endless prompt.

**The freshness comparison**, per protected operation:

```
window  = the operation's max age in seconds
          (a "prove it again right now" operation uses ~30s;
           the realm default lives at realms.config.mfa_session_ttl_seconds,
           validated 60–86400, suggested 900)

if mfa_at is absent      -> step up, reason "no_mfa"
if now - mfa_at > window -> step up, reason "stale_mfa" (or "fresh_required")
otherwise                -> allow
```

**The step-up sequence.**

1. `POST /auth/mfa/challenge` — `Authorization` carries YOUR platform token and
   `X-User-Token` carries the user's *current* access token (R60: the user's
   token is never the bearer). Returns `{ mfa_challenge_token, tenant_id }`.
   Hand it to your client along with your own `412`.
2. Your client collects the TOTP code and calls
   `POST /auth/mfa/verify` with `{ mfa_challenge_token, code }` (platform token
   in `Authorization`; the challenge token in the body is the credential).
3. Verify returns **no access token** (R51, R62). It returns the rotated
   `refresh_token` plus the user and tenant list. Call `POST /auth/token` with
   that `refresh_token` and the `tenant_id` to mint the access token that
   carries the new `mfa_at` (the SDK does this for you). **Adopt the new
   refresh and access tokens before you retry** — the old pair is not
   upgraded in place, and the old refresh token is rotated away.
4. Retry the original operation **once**. Bound it: a retry loop against a gate
   the user cannot satisfy is an infinite prompt, not a security control.

**If the user has no enrollment**, `/auth/mfa/challenge` and the login path both
answer `412 mfa_registration_required` with an **enroll-scoped**
`mfa_challenge_token`. Route that to `POST /auth/mfa/enroll` (see the bullet
above) rather than to a code prompt — there is nothing to verify against yet.

**If the principal is a service account**, it is refused outright: a plain `412`
with **no** `mfa_challenge_token`. A bot has no human to hold an authenticator,
so handing it a challenge would be an invitation to a step-up it can never
complete (ADR-096 D4). Design M2M paths so they do not need one.

**Which operations to protect.** Our own rule (ADR-096 D6): an operation earns a
step-up when it is **irreversible** or **credential-affecting**. A rule outlives
a list — a list has to be revisited every time you add a route.


## 6. SDK methods you will actually call

From your partner API (bootstrapped with your `rk_live_…` key, or WIF — §6.5).
The published Go SDK (`github.com/Realm-ID/sdk/go`) exposes **one** handle —
`realmid.NewRealm(realmid.Config{RealmID, APIKey, …})` — that is both the
client and the verifier.

> ⚠️ Until 2026-08-31 this section documented `realmid.Client` /
> `realmid.Verifier` — the issuer repo's *internal* SDK, which partners cannot
> even import (that repo is private), whose `AuthenticateUser` called an
> endpoint that no longer exists, and whose `Introspect` named a capability
> the issuer has never exposed over HTTP. What follows is the published
> surface.

### Calling RealmID from your backend — `realm.Auth` and friends

| Method | When |
| --- | --- |
| `Auth.Login(ctx, LoginRequest{Method, ProviderToken, TenantID, …})` | User login (`grant_type=provider_token` on the wire). On an MFA gate it returns a `*RealmError` carrying `Details["mfa_challenge_token"]`. |
| `Auth.Token(ctx, TokenRequest{RefreshToken, TenantID, Scope, CustomClaims, …})` | Refresh, tenant switch, and the §4.2 scoped mint. Custom claims are supplied HERE, per mint (§4 option a). |
| `Auth.Logout(ctx, &LogoutRequest{RefreshToken, AccessToken})` | Revoke the session. From v0.63.0 the session the issuer's response names (`sid`) is revoked in the local `RevocationCache` (below) and the session store; `AccessToken` is the fallback for an older issuer, used only if it verifies and is unexpired. |
| `Auth.ListSessions` / `Auth.RevokeSession` | Session administration on behalf of the user. |
| `Tenants.*`, `Roles.*`, `APIKeys.*`, `Domains.*`, `Origins.*`, … | The admin surface — `SPEC.md` §6 carries the per-resource contract. |

### Verifying incoming tokens on every request — `realm.Verify`

`realm.Verify(ctx, token, opts)` fetches JWKS from
`BaseURL/{realmID}/.well-known/jwks.json` (cached in-process), checks RS256 +
`iss`-prefix + `aud`, and returns typed `Claims`.

| `Config` field | Effect |
| --- | --- |
| `RealmID` | Required. `BaseURL` defaults to the hosted issuer. |
| `Leeway`, `Clock` | Clock-skew tolerance for `exp`/`nbf` (default 30s); time hook for tests. |
| `SessionStore SessionStateStore` | **Required from v0.63.0** — `NewRealm` fails without it. `realmid.NewMemorySessionStore()` for ONE replica; a shared (Redis) implementation across replicas, or refresh is not serialized and a logout on one pod is invisible to the others (SPEC §6.7.5). |
| `Revocation RevocationCache` | Optional denylist — keyed on `jti` through v0.62, on the SESSION (`sid`, else `jti`) from v0.63.0 (SPEC §6.7.6) — consulted after the stateless checks, under BOTH the session key and the token's `jti` (an entry under either refuses the token) — stops the bleed on a stolen access token between logout and natural expiry. `NewMemRevocationCache(nil)` for one process; back it with Redis across replicas. There is **no issuer-side introspection endpoint** — tighter-than-TTL revocation is this cache plus your own logout wiring. |

> **Audience auto-discovery (ADR-064, issuer v0.14.0+).** If you call
> `Verify(ctx, token, nil)` without an explicit audience, the verifier reads the
> realm's audience from `Info().Audience` — which is now **always** populated with
> the intrinsic `realmid:<platform_ref>` (set at platform creation, backfilled for
> existing realms via migration `1780531200`). The pre-ADR-064 `→ Domain` fallback
> is **deleted** (`sdk/go/verifier.go`), so the empty-audience footgun on older
> SDKs is gone *by design* — the domain no longer participates in `aud` at all.
> Upgrade to `go/v0.19.0+` and confirm your realm carries an `audience` (it does on
> any realm running issuer v0.14.0+).

### Acting on behalf of a user (`X-User-Token`, ADR-056)

Your backend usually calls RealmID as *itself* — the platform principal. When a
call should instead authorize as **the signed-in user** (their tenant, their
role, their permissions), stash the user's verified access JWT on the context and
the Go SDK forwards it as `X-User-Token` alongside your platform bearer:

```go
// cfg sets RealmID, APIKey and SessionStore: realmid.NewMemorySessionStore()
// for one replica, a shared store for several.
realm, _ := realmid.NewRealm(cfg)             // the SDK handle

ctx = realmid.WithUserToken(ctx, userAccessJWT)
t, err := realm.Tenants.Get(ctx, tenantID)    // authorizes as the USER
```

Your platform token stays the wire bearer — this is **additive**, not a swap.

| Surface | Forwards `X-User-Token`? |
| --- | --- |
| Go — typed methods (`Tenants.*`, `Origins.*`, `Auth.*`) | **Yes**, since `go/v0.37.0` |
| Go — `Realm.Do` (raw escape hatch) | Yes |
| TypeScript, Java | **Yes**, since ts `0.33.0` / java `0.32.0` — `const asUser = realm.withUserToken(accessJWT)` returns a derived handle, the original is untouched. (This row said "not yet" until 2026-08-31; the surface shipped 2026-08-02.) |

> **Escort form only (R60, UNRELEASED).** A user's token is never the
> `Authorization` bearer. Every call sends your platform token in
> `Authorization` and the user's token in `X-User-Token`; a user JWT as the
> bearer is `401 platform_bearer_required`. The SDK modes that put a user token
> in the bearer slot (go `MeAuth.UserBearer`, `PassthroughOptions.UserBearer`,
> `MintMFAChallenge{AccessToken}`; ts per-call `bearer` / `userBearer`; java
> `applyBearerTrio`) are removed in the same SDK release (`### Breaking`).
> [inferred: names from plan v3 § 3.7, not re-read in source]

> **The bare `X-On-Behalf-Of-User` header is no longer an identity (issuer
> `v0.66.0`, SECURITY).** It used to be accepted as an on-behalf assertion, which
> let any holder of a realm's platform API key act as *any user in that realm*.
> Only the signed, verified `X-User-Token` asserts an identity now; a bare user id
> gets **`401 x_user_token_required`** until the release (R78: `403 actor_required` after it), refused before any lookup so it can't be
> used as an existence oracle. The header survives only as a **domain parameter**
> on `POST /auth/otp/verify` (naming the OTP subject), never as authentication.
> If you are still sending the bare header on any other route, that call is
> already failing — switch to `X-User-Token`.

### Not-yet-in-SDK (call over HTTP)

Almost nothing, now — this list is where wrapped surfaces kept being reported as missing. The lot it used to defer is in the SDKs: `Tenants.List`, `Tenants.Users.List` / `UpdateStatus`, `Tenants.Invitations.Create`, the MFA surface (self-service `selfEnrollMfa` / `disableMfa` and the `tenants.users.{enrollMfa,confirmMfa,resetMfa}` calls — SPEC §4.8 / §6.2; `enrollMfa`/`confirmMfa` are SELF-ONLY from the issuer release after v0.134.1, so `userId` must be the caller and any other user is `403 forbidden`; an admin acts on another user with `resetMfa` only), and bulk import (`Tenants.Users.ImportUsers`, §7.3). What genuinely remains HTTP-only is **cross-platform authorizations** — and those are post-v1 and unmounted (§9.7), so there is nothing to call yet.

> **Success-status convention (ADR-069).** If you call the HTTP surface
> directly, **accept the whole `2xx` class** — never hardcode `== 200`. RealmID
> uses a uniform `200` `{data:...}` envelope: every endpoint returns `200` on
> success, including all DELETEs (which carry a `{status:...}` body), EXCEPT
> genuine resource-creation POSTs (`POST /platforms`, `/identity-providers`,
> `/platforms/{id}/{api-keys,roles,origins,federation-bindings}`,
> `/platforms/{pid}/tenants`, and the invitation creates), which return
> `201 Created`. The RealmID SDKs already treat `2xx` as success, so this only
> matters for raw-HTTP integrations.

> **Invite identifier validation is format-only.** The invitation create
> (`Tenants.Invitations.Create` / `POST /tenants/{id}/invitations`) classifies the
> identifier syntactically (email = contains `@`, phone = starts with `+`) and
> inserts it into `user_contacts`. There is **no** MX lookup, SMTP probe, or DNS
> reachability check — so a non-deliverable synthetic address (e.g.
> `sync-bot-<uuid>@sync.example.com`) **is accepted**. Caveat: an admin-invited
> contact is inserted `verified_at = NULL` and (per ADR-042) only flips to verified
> on a successful IdP login that asserts that same contact. A synthetic address that
> never logs in **holds the tenant-uniqueness slot but the user stays
> `status='invited'` and the contact stays unverified, indefinitely.** Do not
> use synthetic-address invites for machine principals — use **service
> accounts** (below) or pure M2M auth (`platform_api_key` / WIF).

### Service accounts (ADR-071)

For a headless/service principal that needs a real user row (a session,
a role, audit attribution), provision a first-class **service account**
(`users.kind='service'`) instead of inviting a synthetic address:

- **Who may manage (R64, R68)** — a carried actor holding `service_accounts:manage` (a person,
  sent in `X-User-Token`) may create, change and delete service accounts. A bare platform token
  cannot: `platform_api` is app-runtime only and loses `service_accounts:manage` (R56 is
  superseded by R64/R68). An API KEY session (a `uk_live_` user key or a legacy `rk_live_`
  key session) never can (R17, R55). Service accounts have no API keys of their own (R57).
- **Provisioning** — `POST /tenants/{id}/service-accounts` (tenant
  owner/admin). The account is active-from-birth (no invite expiry, so
  the invite reaper never touches it), holds a unique email-shaped
  *handle* (not a mailbox), and takes any role except
  `owner`/`platform_api`.
- **Kind ↔ method invariant** — a `kind=service` account signs in with
  a `view_bff`-delivery OTP (`grant_type=otp`), never with a sign-in
  method a person uses; a human may **never** log in via that path. (A
  cloud workload linked to the account signs in as it too: §6.11,
  UNRELEASED.) This
  is a fixed system invariant, enforced at the `Login()` chokepoint.
- **`view_bff` OTP flow** — issuing the login OTP with
  `delivery_mode=view_bff` returns the plaintext to your backend/BFF
  (show-once) instead of delivering it anywhere; the service account
  presents it via the OTP login grant.
- **Lifecycle** — `POST /tenants/{id}/service-accounts/{said}/suspend`
  / `unsuspend` / `revoke` / `reset-handle` / `deactivate`, plus
  list/get.
- **Sessions** — a service-account session is **class `service`**
  (`subject_type=service` on the wire) with its own refresh-TTL clamp
  and scheduled-cutoff behavior, and is attributed to the minting human
  via `initiated_by_user_id` for audit.

### OTP primitive for action-gated MFA (ADR-027)

> **Status (v0.6.0, 2026-05-08):** Shipped. Three HTTP routes plus
> two login integrations are live. Authoritative reference:
> `docs/proposals/partner-otp-primitive.md`. SDK surface is in
> `sdk/SPEC.md §OTP primitive`.

The OTP primitive lets one user (a manager) mint a short-lived
six-digit code and another user (an SA, a delivery agent, an
approver) consume it, with RealmID owning the hash, the consume,
and the audit trail. Three HTTP routes:

- `POST /auth/otp/issue { subject_ref, purpose }` — mint.
- `GET  /auth/otp/{id}` — re-display plaintext, for `view_bff` OTPs ONLY (issuer-scoped,
  until TTL); every other delivery mode, and any OTP you did not mint, answers `404`.
- `POST /auth/otp/verify { subject_ref, purpose, presented }` —
  hash-match, consume, return the issuer for partner audit.

`subject_ref` and `purpose` are opaque to RealmID. Choose your own
namespace (`"user:<uuid>"`, `"booking:<uuid>"`, `"login"`,
`"delivery"`, …). RealmID enforces tenant isolation, lockout
(5 fails / 15 min per `(tenant, subject_ref, purpose)`), and the
audit envelope; **partner enforces hierarchy / role checks before
calling issue.**

#### Step-up auth & delegated login

The same primitive plugs into login as either a single factor or a
second factor. Both are realm-config gated.

**Two-factor (`realms.config.otp_mfa_enabled = true`).** Manager
issues an OTP after the SA's first-factor login fails open with
`mfa_required`:

> **`details` is flat, and the wire is not.** The issuer nests the gate payload
> INSIDE the error object (`{"error": {"code": …, "mfa_challenge_token": …}}`);
> a BFF-minted step-up envelope puts the same keys beside it. Every SDK sweeps
> **both** levels into one `details` map, so `details.mfa_challenge_token` is
> the read in either case and you never branch on which service answered. If you
> parse the body yourself instead of using an SDK, read both — a reader that
> checks only the top level gets a challenge with no token on the issuer's own
> 412. See SDK SPEC §3.2. (Fixed in ts/java 2026-08-30; Go always did this.)

```go
// Go SDK
sess, err := realm.Auth.Login(ctx, realmid.LoginRequest{
    Method: realmid.LoginGoogle, ProviderToken: googleIDToken,
})
// err is *RealmError with code "mfa_required" + Details["mfa_challenge_token"]
// (manager-side) issue a login OTP for the SA
otp, err := realm.OTP.Issue(ctx, realmid.IssueRequest{
    SubjectRef: "user:" + saUserID, Purpose: "login",
})
// (SA-side) complete the second factor
sess, err = realm.Auth.MFAVerifyOTP(ctx, realmid.MFAVerifyOTPRequest{
    MFAToken: mfaChallengeToken, Presented: otp.Value,
})
```

> **Calling `MFAVerify`, `MFAVerifyOTP` or `RedeemRecoveryCode` directly for a user who already has
> a session (a step-up)? Pass that session's CURRENT refresh token as `RefreshToken`** (Go SDK
> 0.64.2+). The verify rotates the refresh token, and one that races a refresh of the same session
> is treated as token reuse, which revokes the session. With `RefreshToken` set the SDK takes the
> same per-session lock as refresh, so they cannot overlap. Omit it and you are unprotected; leave
> it empty only for first-login MFA, where no session exists yet. A lock failure comes back as a
> retryable `server_error` (503, "refresh in progress" or "session store unavailable") and the
> issuer is not called. The SDK middleware's MFA routes do this for you; do not set the field there.
>
> **Which entry points this serialises:** the SDK middleware's refresh and MFA routes,
> `AuthClient.Token`, the `TokenManager` refresh (Go SDK 0.64.2+), and a direct MFA call given
> `RefreshToken`. It holds only across replicas that share one `SessionStore`; a raw HTTP call to
> the issuer is NOT covered, so do not mix those with the SDK calls on one session. A `Token` call
> that loses to a concurrent rotation of the same session never re-presents the spent token: it
> retries on the winner's rotated token (the result carries the newest `RefreshToken`; if it gives
> up it returns a 503 `*RefreshSupersededError`; read the token with `errors.As` and `RefreshToken()`
> (it is redacted from the error's text and JSON); from go `0.75.0` · ts `0.62.0` · java `0.59.0`
> (planned) ANY other error after a hand-over, except `refresh_invalid` or a 401, is a
> `*RefreshHandedOverError` carrying the newest token the same way, so never retry with the token you
> passed in — see `docs/error-reference.md` § *Errors that carry a refresh token*. A store error while reading a stored outcome is a
> retryable 503 and never a mint. One residual: if the session store is down right after a successful
> rotation, the outcome cannot be recorded and a later caller holding the spent token can still reach
> the issuer; `selfEnrollMfa` needs no lock, since it does not rotate the refresh token). Pass the newest refresh
> token you hold: a token a refresh just rotated is spent.

```ts
// TS SDK
try {
  await realm.auth.login({ method: "google", providerToken: googleIdToken });
} catch (e) {
  if (e instanceof RealmError && e.code === "mfa_required") {
    const mfaToken = String(e.details?.mfa_challenge_token);
    // (manager) issue
    const otp = await realm.otp.issue({ subjectRef: `user:${saUserId}`, purpose: "login" });
    // (SA) verify
    const session = await realm.auth.mfaVerifyOtp({ mfaToken, presented: otp.value });
  }
}
```

**Single-factor (`realms.config.otp_login_enabled = true`).** SA
types phone (or email) + the manager-issued code; no federated
provider:

```go
// the realm is fixed by the SDK handle's config — there is no per-call realm id
sess, err := realm.Auth.OTPLogin(ctx, realmid.OTPLoginRequest{
    Identifier: "+919999000011", Presented: otp.Value,
})
```

```ts
const session = await realm.auth.otpLogin({
  identifier: "+919999000011",
  presented: otp.value,
});
```

> **Wire note (raw HTTP):** the OTP login grant is
> `grant_type=otp` (ADR-071). The earlier internal name
> `otp_internal` was **removed with no dual-accept window** — update
> any raw-HTTP caller; the SDKs already send `otp`.

**Apps & sources (ADR-072).** Login eligibility is two intersected
mappings. Mapping-1 is the fixed kind↔method invariant above (service
accounts only via `view_bff` OTP; humans never). Mapping-2 is
platform-owned config: your realm's **`sources`** registry maps each
registered app to its allowed login methods, and a `client_id` is
accepted for a method **only if its source lists that method** (an app
with no source registration, legacy empty `app_id`, is unrestricted).
Additionally, once a provider has ≥1 app-bound `client_id`
registration, that provider flips into **hard allow-list** mode — only
the registered `client_id`s are accepted for it. Configure both in the
console's "Apps & sources" pane. Firebase remains project-coarse (no
per-app restriction).

For non-login step-up gates (delivery confirmation, payout approval,
…), use `OTP.Verify` directly with your own `subject_ref` /
`purpose`. The verify response carries `issuer_user_id` so the
partner-side audit log can record the gating actor without a join
back into RealmID.

The SPA / mobile client only talks to your partner API. It never
holds a RealmID API key and never calls RealmID directly except via
your API's proxying.

## 6.4 Provisioning your realm: credentials & the admin write-surface

Before §6.5, the thing that actually unblocks provisioning: **which
credential manages which part of your realm.** Partners (and RI
operators driving the CLI) hit this hard — there are **two** auth
guards on the `/platforms/{id}/...` admin surface, and they take
*different* credentials.

### Every key binds to the `platform_api` bot — and only that bot (ADR-091 D3)

`POST /platforms/{id}/api-keys` binds every new key to your realm's
**`platform_api` bot user**, and refuses anything else:

- omit `user_id` → the realm's `platform_api` bot is resolved for you →
  **platform-class** key → exchanges at `/auth/login` with
  `grant_type=platform_api_key` → yields a `scope=platform` session.
- pass `user_id` explicitly → it must name that same bot. A human owner is
  `400 invalid_user_for_api_key` — an owner-bound key used to mint a
  service-class credential that inherited owner implicit-all while dodging
  both ADR-085 caps, and a live one was found in prod, which is why the
  refusal exists. `platform_mgmt_api` is `400 platform_mgmt_api_is_wif_only`:
  it is the identity that mints `platform_api`'s key (§6.4.1), so it may
  never hold a key of its own.

The `scope` field on the create request is **derived, never stored**: the
response reports the class the bound user's role implies, and a caller-supplied
`scope` that disagrees is `400 scope_mismatch` rather than silently persisted.
(Until the ADR-085 Amendment / ADR-091 this section warned that `scope` was
cosmetic and the echo always said `"service"` — both were true, both are
fixed, and the echoed class is now authoritative.)

`grant_type=api_key` (service-class) survives on the login surface for keys
minted before the D3 cut; you cannot mint a new one.

How binding is chosen:

```bash
# No user_id → the realm's platform_api bot user → PLATFORM-class.
realm-id api-keys create --platform <realm-id> --field label=provisioning
# Explicit user_id → must BE that bot; a human owner's id is refused.
realm-id api-keys create --platform <realm-id> --field user_id=<bot-user-id>
```

**Revoking a key.** Keys are soft-revoked via
`DELETE /platforms/{id}/api-keys/{keyId}` (CLI: `realm-id api-keys
revoke --platform <realm-id> --keyId <key-id>` — the verb is `revoke`,
not `delete`). After revoke, both `grant_type=api_key` and
`grant_type=platform_api_key` exchanges for that key return
`401 revoked_api_key`.

> The create response's `scope` reports the DERIVED class and is trustworthy
> (ADR-085 Amendment). If you want proof anyway, exchange the key:
> `POST /auth/login {grant_type:"platform_api_key", api_key:"…"}` returning
> `200` + `subject_type:"platform"` is platform-class from the horse's mouth.

> **ADR-089 (issuer `v0.68.0`): the exchange returns NO `refresh_token`.**
> A platform / service / WIF login yields `{access_token, expires_in}` and
> nothing else — the credential you already hold *is* the way to get
> another token, so cache the access token and present the credential again
> shortly before it expires (default 5 min). After the login → token release
> (R62, §6.9) that call goes to `/auth/token`, not `/auth/login` (a bot grant
> on `/auth/login` is `400 login_grant_removed`). Do **not** send a refresh
> token to
> `/auth/token` for this identity; it answers `401
> m2m_refresh_withdrawn`. If your client code requires `refresh_token` to
> be present in the response it will fail on the first call — the
> official SDKs handle this from go `0.40.0` / ts `0.31.0` / java
> `0.29.0`. The upside is that revoking a key or a federation binding now
> takes effect on the caller's very next acquisition, with no window.

### Prerequisite: your realm needs a `platform_api` bot user

The default-binding above only works if the realm **has** a
`platform_api` bot user. That user is provisioned automatically inside
`POST /platforms` (self-serve onboarding) — so any realm you create the
normal way already has it. **But a realm provisioned outside that path
(e.g. an early/partially-bootstrapped realm) may lack it**, and then:

- `api-keys create` with no `user_id` → **`400 no_default_bot_user`**
  ("realm has no platform_api bot user; pass user_id explicitly").
- passing a human owner's `user_id` is refused outright —
  **`400 invalid_user_for_api_key`** ("user role must be platform_api").
  It used to succeed and yield a service-class key that
  `grant_type=platform_api_key` then rejected with `key_class_mismatch`;
  ADR-091 D3 closed that door, so there is no wrong-class key left to mint
  by accident.

There is **no self-serve call** to backfill the bot user — it's an
**RI-side operation** (operator-runbook → "ensure platform_api bot
user", an idempotent repair job). If you hit `no_default_bot_user`,
ask RI to run it for your realm; once it exists you mint the platform
key yourself.

### Two guards: platform token vs a carried person (R60, R61, R64, R65)

The **entire** `/platforms/{id}/...` admin surface — `roles`,
`identity-providers`, `federation-bindings`, `api-keys`, realm config,
**and `origins`/`domains`** — is guarded by `requireRealmAdmin`. After the
actor-model release (R60, R61, R65, UNRELEASED) it takes ONE presentation:

| Part | How you present it |
| --- | --- |
| the realm's **platform token** (`scope=platform`, realm-matched) | ALWAYS in `Authorization: Bearer`. Exchange your `rk_live_…` key or WIF identity for it. |
| the **actor**: the realm's owner or admin, as a person | in `X-User-Token`, next to the platform token (the "escort form"). Never as the bearer: a user JWT in `Authorization` is `401 platform_bearer_required`. |

```http
POST /platforms/{id}/federation-bindings
Authorization: Bearer <platform token>
X-User-Token: <owner access token>
Content-Type: application/json
```

A platform token with NO actor passes only the front-door list (§6.9.2:
sign-in, create-org-with-owner, the boot read, logout, split-key rotation,
the integration pass mint). Anything else is `403 actor_required`, and the
SDK raises the typed `ErrActorRequired` (Go), `ActorRequiredError` (ts) or `ActorRequiredException` (java). A platform token for a *different*
realm is still rejected. Administration (identity providers, sources,
federation bindings, realm settings, integration publishing) is done by
PEOPLE in the RealmID console or CLI (R65); no machine identity holds those
permissions in v1, and every one of those gates is a permission check on the
carried actor, so a later CI admin is a grant and not a code change.

> ⚠️ **Since ADR-091 D1 (and ADR-101), `scope=platform` is no longer
> implicit-all, and since R64 `platform_api` is app-runtime only.** A platform
> token administers nothing by itself; the actor's role decides. The
> `platform_api` set shrinks to what the front door, create-org, the boot read
> and split-key rotation need (it gains `signing_keys:rotate`), and it loses
> `service_accounts:manage` (R56 is superseded by R64/R68). The credential-issuing
> and irreversible knobs stay human-only or role-gated:
> `platform_api_keys:manage` (a bot must not mint its own successor; see §6.4.1
> for the CI path), `domains:manage`, `user_api_keys:manage`. "One credential
> provisions the whole realm" is true only of an OWNER carried as the actor.
> A role-vocabulary change owes affected partners a notice (ADR-101).

> **History (why older runbooks split this).** Before the amendment,
> `origins`/`domains` required a realm-scoped platform token while the
> rest required the owner JWT. Older runbooks that say "bear the owner
> JWT directly" or "bear the platform token alone" are stale: both halves
> are now required, in the two headers above. Partner-mediation still
> applies to **login + IdP discovery** (`/auth/login`, the public
> discovery GET), which stay platform-token-only. See `write-surface.md`
> for the authoritative per-endpoint guard map.

### 6.4.1 API key lifecycle: your key EXPIRES — plan the rotation

> **Read this if you use a static `rk_live_…` key.** As of issuer `v0.61.0`
> (ADR-085 §3) a platform api-key **expires by default**. A permanent key must
> be asked for explicitly, and your realm is allowed at most one. If you mint a
> key and do nothing else, it stops working — and every call your backend makes
> to RealmID fails with it.

#### What you get when you mint

`POST /platforms/{id}/api-keys` accepts:

| Field | Meaning |
| --- | --- |
| `label` | free text; the **only** handle you get on a key — the plaintext is echoed once and never again, and `prefix` is hash-derived. Name it for where it is deployed. |
| `ttl_seconds` | lifetime. Omit it and you get the built-in default of **90 days**. Minimum 300. |
| `non_expiring` | `true` for a permanent key. Mutually exclusive with `ttl_seconds`. |

The response carries `expires_at` (unix seconds, `null` if permanent), and so
does every row from `GET /platforms/{id}/api-keys`. **That list is your source
of truth for when your credential dies** — there is no email, no webhook, and no
console warning today. If you want a deadline alarm, build it off that field.

#### Two caps you will hit during rotation (ADR-085 §2)

Per realm, counting only **usable** keys (revoked and expired rows free their
slot immediately):

- at most **2 active** platform keys → `409 too_many_api_keys`
- at most **1 non-expiring** platform key → `400 non_expiring_not_allowed`

The second one is the trap. If your current key is the permanent one, minting a
second permanent key is **refused** — so the replacement you mint during a
rotation must be an *expiring* key. Plan for that rather than discovering it
mid-rotation.

#### Who may mint — and who deliberately may NOT

`platform_api_keys:manage` on the realm — which, since ADR-091 D3, exactly two
principals hold:

1. **A WIF session whose binding maps `platform_mgmt_api`** (ADR-057 +
   ADR-091 D3, moved to the BASE realm by R66, UNRELEASED) — ambient workload
   identity, no stored secret, carried by the RealmID BFF
   (`api.realmid.dev`) as the actor. This is the recommended automated path;
   see below. The role exists for precisely this one job (mint, list and
   revoke `platform_api`'s key), holds nothing else, is refused at every
   `/auth/*` sign-in (it can never log a user in), and is WIF-only by
   construction — the identity that mints keys must be the one identity that
   has no key of its own. The BFF's own platform token can never mint a key
   (R9(2)); the mint passes only because the CARRIED actor holds the
   permission.
2. **An owner user JWT** — a human. (Not "admin": the `admin` set deliberately
   excludes every credential-issuing grant, and since ADR-101 you cannot edit
   a role to add one.)

The default `platform_api` role — the one your day-to-day platform token runs
on — deliberately LACKS this permission: a bot must not mint its own
successor. That is the same rule as the `403 api_key_cannot_mint_api_key`
refusal below, now also structural in the role set.

> ### ⚠️ Do NOT build rotation on "the old key mints the new key"
>
> It is tempting to exchange your current `rk_live_…` for a platform token and
> use that to mint the replacement — no human, fully headless. **Do not design
> for this, and do not rely on it continuing to work.**
>
> A credential that can mint its own successor **defeats revocation**. If your
> key leaks, the attacker mints a fresh key with a fresh lifetime; you then
> revoke the key you know about and the attacker's key survives, indefinitely,
> through as many successors as they like. Your containment step contains
> nothing, and — because a self-minted key is indistinguishable from a
> legitimately rotated one — you have no signal that it happened.
>
> This is the same failure shape ADR-089 removed elsewhere in RealmID: a
> credential-bootstrapped session used to receive a refresh token that outlived
> revocation of the credential behind it. The rule there is the rule here — **a
> credential you can present again must not also be able to renew itself.**
>
> **A leaked platform key must be a dead end:** it can do the job it was minted
> for, and revoking it ends that, completely. Rotation authority belongs to an
> identity that is *not* the thing being rotated.
>
> **Enforced since issuer `v0.70.0`.** A platform token bootstrapped from an
> `rk_live_…` key is refused at the mint with
> `403 api_key_cannot_mint_api_key`. WIF-bootstrapped sessions and human logins
> are unaffected. If you had automation relying on the old behaviour, move it to
> one of the two credentials above — the WIF channel below is the drop-in.

#### The rotation sequence

Never revoke first — a revoked key is gone and its replacement is not yet
deployed. Always overlap:

```
1. MINT      POST /platforms/{id}/api-keys   {label, ttl_seconds}
             -> capture `value` (shown exactly once) and `expires_at`
2. DEPLOY    write `value` into your secret store; roll your workload so it
             actually picks the new value up
3. VERIFY    make one real authenticated call with the new credential and
             assert it succeeds
4. RETIRE    DELETE /platforms/{id}/api-keys/{oldKeyId}
```

Steps 3 and 4 are not optional and their order is the whole point. **Skipping
step 4 is the failure we shipped ourselves**: our own rotation printed a
"revoke the old key manually" reminder that nobody performed, across five
rotations spanning three months, so "rotating" only ever *added* credentials.
Five full-power keys stayed live and nothing alerted. If your rotation does not
end with a revoke, it is not a rotation.

Via the CLI, the same four steps:

```bash
realm-id api-keys create --platform plt_abc --field label='prod-backend'
# ...deploy the returned value, roll the workload, verify...
realm-id api-keys revoke --platform plt_abc --keyId ak_OLD
```

#### Choosing a TTL and a cadence

Rotate on a **schedule strictly shorter than the TTL**, so a single missed run
is survivable instead of an outage. A 90-day key rotated every 60 days leaves a
30-day margin — one failed run is a warning, not a page. Rotating on the day of
expiry gives you zero margin, and rotating "when we remember" is how the
three-month drift above happened.

#### Recommended: rotate from CI through the RealmID BFF (R63, R66; UNRELEASED)

If your workload can't use WIF everywhere — some runtimes can't, and some
partner systems need a literal string to inject — you can still use WIF for the
**one** workflow that mints the replacement. This is the answer to "then what
rotates the key, if not the key itself".

**Every API call goes through a BFF (R63).** Your CI does not call
`auth.realmid.dev` itself. It signs in by workload identity at RealmID's own
BFF, `api.realmid.dev`, and the RealmID BFF carries the resulting identity as
the actor:

```
partner CI (GitHub OIDC, ambient, nothing stored)
      │  realm-id auth workload        → api.realmid.dev /auth/workload-session
      ▼
base-realm `platform_mgmt_api` token   (carried by the RealmID BFF in X-User-Token,
      │                                  behind the BFF's own base platform token)
      │  realm-id platform-keys create --out …
      ▼
fresh rk_live_… (expiring)  ──►  your secret store  ──►  your BFF picks it up
      │  realm-id platform-keys revoke <old>
      ▼
old key dead
```

The binding is a **base-realm** binding (R66): the `platform_mgmt_api` identity
lives in your admin tenant in RealmID's base realm, not in your own realm. A
platform OWNER, as a person, creates it (R65: bindings are administration), once
per partner. The sequence a CI workflow runs (the plan's I8 template, shipped as
`Realm-ID/cli/setup` plus an example workflow once built [inferred: not yet
built]):

1. `uses: Realm-ID/cli/setup@vX`, then `realm-id auth workload` (GitHub OIDC
   token in, workload session out).
2. `realm-id platform-keys create --out <file>` mints the replacement. The
   value is shown once; write it to your secret store.
3. Wait until YOUR BFF reports the new key's fingerprint on its readiness
   endpoint (the overlap rule above: never revoke first).
4. `realm-id platform-keys revoke <old>`.

The workflow is idempotent: if the store's key is active and the old one is
already revoked, it exits 0. **Unverified:** whether a platform may hold two
valid `rk_live_` keys during the handover (ADR-085 §2 caps are in the section
above); the delivery confirms or adds that change before release.

Step-up: `platform-keys create|revoke` are dangerous verbs (R40). A key or
workload session gets `needs_human` (exit 8) on them, with ONE exemption: the
RealmID BFF skips step-up only when the carried actor is `platform_mgmt_api`
and the call is a platform-key mint or revoke (R72). No SDK fallback exists for
any of this (R71); the CLI is BFF-only.

- **The rotating identity is not a stealable secret.** Nothing in your secret
  store can be lifted to impersonate it, so the leak-mints-successor problem
  above cannot arise: a stolen `rk_live_…` still cannot renew itself.
- **It never expires**, because it is not a credential — it is your workload's
  own identity. So rotation cannot lock itself out, however long the static key
  has been dead.
- **The static key stays short-lived**, which is what you want anyway.
- **Distributing the new key inside your own systems is entirely your call** —
  RealmID's involvement ends when it returns the value.

> **The blast radius is the mapped role.** A WIF session holds exactly what its
> `mapped_role` grants, validated at binding-create against the governing
> catalog (`invalid_mapped_role` on a typo, a disabled role, or a role a service
> principal may not hold). `platform_mgmt_api` holds only
> `platform_api_keys:read|manage`. Still constrain the **claim** side too — pin
> `repository_id` and `repository_owner_id` (required on every new GitHub
> binding, see § GitHub Actions below) and `repository`, and additionally
> `workflow_ref`, `environment` or `ref` so only one workflow on one branch can
> present it.

> **Migration.** Before R66 the binding was registered in YOUR realm with
> `mapped_role: "platform_mgmt_api"` and bore the platform token directly
> against `auth.realmid.dev`. That path ends with the release (R71, simultaneous
> cutover); re-register the binding in the base realm and move the workflow to
> the CLI steps above.

#### Or: don't have a key at all

If your workload runs on GCP (Cloud Run / GKE / GCE) or GitHub Actions, **WIF
removes this entire section** — there is no secret to store, expire, or rotate,
and the chicken-and-egg above cannot occur because your identity is ambient.
See §6.5 immediately below. If you are reading this because rotation is
annoying, that is the actual fix.

#### End-user API keys (`uk_live_…`) expire too — but by a different rule

ADR-084 end-user keys are governed by **per-realm policy** under
`realms.config.user_api_keys`, not the 90-day platform default:

| Knob | Effect |
| --- | --- |
| `default_ttl_seconds` | applied when the caller omits `ttl_seconds` |
| `max_ttl_seconds` | ceiling — exceeding it is `400 ttl_exceeds_max`; a default above the max is silently clamped down |
| `allow_non_expiring` | a non-expiring user key requires this on, else `400 non_expiring_not_allowed` |
| `allow_uncapped` | `uncapped: true` requires this on, else `403 uncapped_not_allowed`. Same argument as the row above, one word changed: an **unrestricted** user credential should be a conscious realm-level decision, not what you get by omitting a field |

So you set the lifetime policy for your users' keys; RealmID sets it for your
platform key. Both expire by default. Neither sends a reminder.

## 6.5 Workload Identity Federation (keyless M2M)

> **Status (ADR-057): shipped.** Backend, swagger, and all three SDKs are
> live; the credential-source API symbols below are stable and released in
> all three (first in Go `go/v0.18.0` / TS `ts-v0.15.0`; Java followed and
> has published to Maven Central since 2026-07-09 — the "Java tag pending"
> note that stood here was long stale).

### When to use it vs a static `rk_live_` API key

Workload Identity Federation lets a partner workload authenticate to
RealmID with the **ambient OIDC token it already has** — its GCP
service-account identity token (Cloud Run / GKE / GCE) or its GitHub
Actions OIDC token — **instead of a stored `rk_live_…` key**. There is
no long-lived secret to provision, inject, store, or rotate; the
trust is a registered binding, not a copied string.

| | Static API key | Workload identity federation |
| --- | --- | --- |
| Secret at rest | `rk_live_…` in your secret manager | **none** |
| Rotation | you rotate the key | nothing to rotate |
| Where it works | anywhere | GCP Cloud Run/GKE/GCE + GitHub Actions workloads |
| Setup | mint a key | register a binding keyed on a workload claim |

Both paths bootstrap the **same** `class="platform"` session — by default the
one pinned to your realm's `platform_api` bot user (a binding's `mapped_role`
can pin a different role, and since ADR-091 D1 that role IS the session's
authority — §6.4.1's rotation channel maps `platform_mgmt_api`). Everything
downstream
(the SDK auto-attaching the platform JWT, the admin surface you can
call) is identical. Federation only changes how the SDK obtains that
first platform session: it exchanges the workload's ambient OIDC token
via `grant_type=urn:ietf:params:oauth:grant-type:token-exchange` on
`/auth/token` instead of presenting `grant_type=platform_api_key`.

Use a static key when the workload runs somewhere with no ambient
federated identity (your own VM, a laptop, a non-Actions CI). Use
federation everywhere it's available — it removes the only standing
secret in the integration.

### How a binding works

A federation binding is a per-platform trust spec. An incoming
workload assertion is accepted for your realm **iff**:

1. its `iss` is an RI-known issuer (GCP or GitHub — see below),
2. its `aud` matches the global RI federation audience
   (`https://api.realmid.dev`; forced server-side, you don't set it),
   and
3. **every** entry in the binding's `match_claims` equals the
   corresponding claim on the assertion.

`match_claims` is the tenant boundary — it is an AND of exact-string
equalities and **must** constrain at least the provider's mandatory
claim; a new GitHub binding must also carry `repository_id` and
`repository_owner_id` (§ GitHub Actions). There is no get-by-id route; you `list`, `create`, and
`delete` (revoke). Revoke is a soft-delete: the binding flips to
`status:"revoked"` and immediately stops authenticating workloads, but
the row is retained for audit.

Register bindings against the admin surface (owner-gated, same auth as
the other `/platforms/{id}/...` routes):

- `GET    /platforms/{id}/federation-bindings` — list (paginated).
- `POST   /platforms/{id}/federation-bindings` — create → `201`.
- `DELETE /platforms/{id}/federation-bindings/{bid}` — revoke → `200`.

**From issuer v0.153.0, create and revoke need a person with a fresh
authenticator (TOTP) code, per operation.** The issuer itself enforces this; a
platform key alone is refused. Binding setup is not operational work, so no user
API key, user-API-key session, service account or CI job can do it
(`403 not_available_to_api_keys`), and a platform API key, a workload session
whose binding targets `platform` or `platform_mgmt`, or any bare platform bearer
with no `X-User-Token` is refused `403 actor_required`. The flow for a
signed-in person:

1. Send the create or revoke as usual (platform token in `Authorization`, the
   person's token in `X-User-Token`). A request that would fail validation,
   authorization or lookup answers that error first; no code is asked for it.
2. With no approval on file for this exact request, the issuer answers
   `412 mfa_required` with an `mfa_challenge_token` (inside the `error` object,
   see the envelope in §5.1) bound to this one request. A person with no
   authenticator gets `412 mfa_registration_required` and must enrol one before
   retrying (its body has `methods: ["totp"]` and an `mfa_challenge_token` key
   that is present but empty: there is nothing to verify).
3. Answer the challenge with `POST /auth/mfa/verify` (body `mfa_challenge_token`,
   `code`, `method: "totp"`; platform token, no actor; see §5.1), using a
   current code. The approval is valid for 120 seconds from that answer and is
   spent by one matching retry. A code typed at sign-in does not count, nor
   does an SMS or email code, nor a recovery code (a recovery code also clears
   the authenticator, so the person must enrol again), and a retry with a
   different body needs a new code.
4. A successful verify rotates the session's tokens, so adopt the new refresh
   token, obtain a new access token for the person (§5.1 step 3), then repeat
   the same method, path and body with that NEW token as `X-User-Token`. A retry
   with the pre-verify token answers `401` and does not spend the approval. A
   write that does not happen (`409 binding_exists`,
   `409 last_machine_credential`, a store error) returns the approval
   unspent, so an identical request within its remaining 120 seconds needs no
   new code.

A `412` is never cached: resending with the same `Idempotency-Key` after
verifying reaches the handler. `503 store_unavailable` means the approval
store (or the person's MFA state) could not be read or written, and it can also
answer `POST /auth/mfa/verify` itself; nothing was rotated or created, so retry.
Revoking a binding that is already revoked is `404` and asks for no code. For these two operations the enrolment
step of `412 mfa_registration_required` is described by that 412 response, not
by §5.1's general text. `realm-id federation-bindings create|revoke` runs this
loop and asks for the code (or pass `--totp <code>`). Some existing bindings
will be disabled; the release notice lists which.

Every call below sends your platform token in `Authorization` and the owner
as the actor in `X-User-Token` (R60, R65): bindings are administration, done
by a person. There are three binding kinds:

| binding | realm | yields | carried? |
| --- | --- | --- | --- |
| your BFF boot (GCP or GitHub OIDC) — this section | your realm | a platform token (`platform_api`) | no: it IS the platform token (exempt from R60) |
| `platform_mgmt_api` for CI key rotation (R66, §6.4.1) | base realm | an ordinary base-realm workload token | yes, by the RealmID BFF |
| service-account target: a workload acts as one service account | your realm, or the base realm (RealmID's own CI) | that service account's token, `amr=["federated"]`; never a platform token | yes: by your backend on your realm, by the RealmID BFF on the base realm |

The third kind is what your customers will use for their own services. It is not ready to offer to them yet:
read §6.11 first.

### GCP (Cloud Run / GKE / GCE)

The mandatory match claim for GCP is **`sub`**, and on a Google-minted
ID token `sub` is the service account's immutable **numeric
`uniqueId`** — not its email. Get it with:

```bash
gcloud iam service-accounts describe SA_EMAIL --format='value(uniqueId)'
# e.g. SA_EMAIL = my-workload@my-project.iam.gserviceaccount.com
# prints: 109876543210987654321
```

Then register a binding keyed on that `sub`:

```http
POST /platforms/{id}/federation-bindings
Authorization: Bearer <platform token>
X-User-Token: <owner access token>
Content-Type: application/json

{
  "issuer": "https://accounts.google.com",
  "match_claims": { "sub": "109876543210987654321" }
}
```

The issuer for GCP workloads is the bare `https://accounts.google.com`
form (the issuer normalises `accounts.google.com` to it). Pin to the
numeric `uniqueId`, never the SA email — the email is mutable and
re-assignable, the `uniqueId` is not.

> ⚠️ **CLI gotcha — `match_claims` is a nested object, so inject it as
> raw JSON with `:=`, not `=`.** `--field match_claims={...}` sends the
> value as a *string* and the binding won't match; use the typed-injection
> form:
> ```bash
> realm-id federation-bindings create --platform <realm-id> \
>   --field issuer=https://accounts.google.com \
>   --field 'match_claims:={"sub":"109876543210987654321"}'
> ```
> (`k=v` infers scalars; `k:=rawjson` injects a typed value — see the CLI
> README "Body" note.)

Optional fields on the create body: `mapped_role` — the role stamped on the
minted platform session; defaults to `platform_api`, is validated against the
governing catalog at create (`invalid_mapped_role`), and since ADR-091 D1 it
IS the session's authority (§6.4.1) — and `scope`.

### GitHub Actions

A GitHub binding matches on the repository's **numeric ids**, which stay the
same when a repository or its owner is renamed and belong to that one
repository only. **Every new GitHub binding must carry
`repository_id` and `repository_owner_id`**, whatever its target — the default
`platform` target included; creating one without both answers `400`.
`repository` (the `owner/repo` string) is required too, so a GitHub binding
constrains all three; add further claims to narrow the trust (e.g.
`environment`, `ref`).

Find the two ids with the GitHub CLI:

```bash
gh api repos/OWNER/REPO --jq '.id, .owner.id'
# 712345678    <- repository_id
# 98765432     <- repository_owner_id
```

Put them in `match_claims` as **strings**: the Actions token carries them as
strings, and every `match_claims` entry is an exact string equality.

```http
POST /platforms/{id}/federation-bindings
Authorization: Bearer <platform token>
X-User-Token: <owner access token>
Content-Type: application/json

{
  "issuer": "https://token.actions.githubusercontent.com",
  "match_claims": {
    "repository_id": "712345678",
    "repository_owner_id": "98765432",
    "repository": "acme/billing",
    "environment": "prod"
  }
}
```

In the workflow, grant the job permission to mint an OIDC token:

```yaml
permissions:
  id-token: write   # required — without it no Actions OIDC token is issued
  contents: read
```

With that permission GitHub injects `ACTIONS_ID_TOKEN_REQUEST_URL` and
`ACTIONS_ID_TOKEN_REQUEST_TOKEN` into the runner environment. The SDK
**auto-detects** these (see snippets below): it fetches the OIDC token
for the RI federation audience and exchanges it — you don't read the
token yourself.

### SDK: picking a credential source

The SDK keeps your `RealmID`; only the bootstrap credential changes.
Leave it unset and the SDK **auto-detects** the ambient source (GitHub
Actions is probed first — it's a network-free env signal — then the
GCP metadata server). Or pin a source explicitly.

```go
// Go SDK
// SessionStore is required. In-memory serves one replica; use a shared store
// for several.
store := realmid.NewMemorySessionStore()

// Zero-config: omit APIKey + Credential, the SDK auto-detects.
realm, _ := realmid.NewRealm(realmid.Config{RealmID: realmID, SessionStore: store})

// Explicit GCP workload identity:
realm, _ = realmid.NewRealm(realmid.Config{
    RealmID:      realmID,
    SessionStore: store,
    Credential:   realmid.GoogleWorkloadIdentity("", nil), // "" → default RI audience
})

// Explicit GitHub Actions OIDC:
realm, _ = realmid.NewRealm(realmid.Config{
    RealmID:      realmID,
    SessionStore: store,
    Credential:   realmid.GitHubActionsOIDC("", nil),
})

// Static API key (the classic path):
realm, _ = realmid.NewRealm(realmid.Config{
    RealmID:      realmID,
    SessionStore: store,
    Credential:   realmid.StaticAPIKey("rk_live_…"), // or just Config{APIKey: "rk_live_…"}
})
```

```ts
// TS SDK
import {
  createRealm, createMemorySessionStore,
  staticApiKey, googleWorkloadIdentity, githubActionsOidc,
} from "@realm-id/sdk";

// sessionStore is required. In-memory serves one replica; use a shared store
// for several.
const sessionStore = createMemorySessionStore();

// Zero-config auto-detect:
const realm = createRealm({ realmId, sessionStore });

// Or pin a source:
createRealm({ realmId, sessionStore, credential: googleWorkloadIdentity() });
createRealm({ realmId, sessionStore, credential: githubActionsOidc() });
createRealm({ realmId, sessionStore, credential: staticApiKey("rk_live_…") }); // or { realmId, sessionStore, apiKey: "rk_live_…" }
```

(Java mirrors these as `CredentialSources.staticApiKey` /
`googleWorkloadIdentity` / `githubActionsOidc` / `autoDetect`.)

### Replay & security notes

The exchange validates the workload assertion against the **RI-pinned**
JWKS for its issuer (partners never supply a `jwks_uri`, so there is no
SSRF surface), then applies three replay defenses before selecting a
binding:

- **`aud`-pin** — the assertion's `aud` must equal the global RI
  federation audience; a per-platform audience is rejected
  (anti-confused-deputy).
- **`iat`-freshness** — the IdP's ~1h validity window is shrunk to a
  short freshness bound (default 5m + leeway); stale assertions are
  rejected.
- **one-time-use** — each assertion is consumed once, keyed on `jti`
  when present (GitHub) or `sha256(assertion)` when absent (GCP Google
  ID tokens carry no `jti`). A replay returns `409 assertion_replayed`:
  fetch a fresh token and retry (the SDK does this for your own
  sign-in).

Any of unknown issuer, invalid or stale assertion, audience mismatch,
or no matching binding fails the exchange with `401`.

### Out of v1: BYO-issuer

Only GCP and GitHub Actions are RI-pinned in v1. Bring-your-own issuer
(AWS, Azure, self-hosted Kubernetes OIDC) is **not** supported yet —
the nullable `jwks_uri` slot on the binding schema reserves the place
for that future tier but is unused today.

## 6.6 Shared logic the SDKs now carry — do not hand-roll it

Everything in this subsection used to live in RealmID's *own* console and BFF,
where a partner could not see it. It has been moved into the published SDKs so
that you get it by upgrading rather than by re-deriving it. Each item is here
because hand-rolling it has produced a real, silent defect at least once.

**All of it is CLIENT-SIDE convenience. None of it is a security control.**
Every rule below is enforced server-side as well; the SDK copies exist so your
console never *offers* a choice whose every save 4xxs, and so your BFF relays a
refusal your SPA can still branch on.

### Role predicates (`go`, `ts`, `java`)

| Runtime | Surface |
| --- | --- |
| Go | `realmid.ConfersAuthority(perms []string)`, `realmid.ConfersAuthorityWithCatalog(perms, catalog)`, `realmid.IsRoleAssignableTo(role *RoleObject, kind string)` |
| TypeScript | `confersAuthority`, `isRoleAssignableTo`, `isRoleSeatable` (from `@realm-id/sdk`, re-exported by `@realm-id/web-admin`) |
| Java | `RolePredicates.confersAuthority(...)`, `RolePredicates.isRoleAssignableTo(...)`, `RolePredicates.isRoleSeatable(...)` |

- **`confersAuthority`** answers ADR-101 D6: does this role grant anything whose
  ACTION is not `read`? It is derived from the permission strings, **never from
  the role's NAME** — a role called `viewer` that can revoke sessions confers
  authority, and a role called `admin` that can only read does not. A malformed
  permission (no colon, or an empty action) is treated as **conferring**: that is
  the fail-closed direction. An empty string is not a grant and confers nothing.
  The `WithCatalog` / options form resolves against the SERVED ADR-074 catalog
  (`GET` the catalog, pass it in) instead of parsing the strings.
- **`isRoleAssignableTo`** answers ADR-081: may a principal of this `users.kind`
  (`human` | `service`) hold this role? It mirrors the issuer's
  `NonAssignableRoles` (`owner`, `platform_api`, `platform_mgmt_api` are never
  assignable — `owner` moves via the ADR-076 ownership pointer), the `disabled`
  flag, the role's own `assignable_to`, and ADR-081 §2.3's human-only permissions
  for service principals. **There is deliberately no per-role MFA check** —
  ADR-101 retired `required_mfa_methods` from the role wire; realm- and
  tenant-level MFA policy is untouched.
- **`isRoleSeatable`** (TS/Java) is `isRoleAssignableTo` plus the two extra guards
  the issuer applies on the seating paths. Use it to populate a **picker**; use
  `isRoleAssignableTo` when you only need the assignability question.

> **The issuer wins.** These are mirrors of
> `internal/realmrole/{permissions,assignable,store}.go`, and each SDK carries a
> drift test that compares its lists against the issuer's own source. If your
> read of a predicate and the server's answer ever disagree, the server is right
> and the SDK is the bug — tell us.

### The error envelope — one reader, three shapes

A RealmID/GoFr failure body arrives in one of **three** shapes, and a retry guard
keyed on `error.code` silently never fires on the third:

1. coded + nested — `{"error": {"code": "...", "message": "..."}}`, with the gate
   payload (`mfa_challenge_token`, `revocation_token`, `active_sessions`) **inside
   that same object**;
2. flat — `{"error": "message", "code": "..."}`;
3. **code-less** — `{"error": "Unauthenticated"}`, GoFr's own middleware rejecting
   a bad `Authorization` bearer before any handler runs. There is no code to
   branch on, ever. Branch on the HTTP status there.

| Runtime | Surface |
| --- | --- |
| Go | `realmid.ParseErrorEnvelope(body []byte, status int) *RealmError`, `realmid.StatedErrorCode(body []byte) string` |
| TypeScript | `unwrapData<T>(raw)`, `parseErrorEnvelope(body, status)` — from `@realm-id/sdk` and from `@realm-id/web` |

- `unwrapData` strips **exactly one** `{data: …}` success envelope, and only when
  `data` holds something — a payload whose own `data` key is `undefined` is
  returned untouched rather than silently emptied.
- `parseErrorEnvelope` / `ParseErrorEnvelope` **narrow**: a code the SDK's
  canonical union names lands on `code`, and one it does not name is preserved at
  `details.server_code` (the contract key in all three SDKs) rather than being
  discarded. Gate payloads are collected from **both** levels — beside `error` and
  inside it — with the nested level winning a name collision.
- `StatedErrorCode` (Go) is the **proxy's** question, not the client's: did the
  upstream state a code *at all*? `Code` cannot answer that, because a stated
  `forbidden` and a code derived from a bare 403 are the same value.
- Neither ever throws, and neither ever puts raw body bytes into a message — an
  HTML error page from a load balancer degrades to a truthful `HTTP 502`.

### Suspended users and a disabled escort (Go BFF middleware, `go v0.66.0`)

These two codes reach your SPA through the BFF middleware or `ProxyStatus`. A partner
verifying tokens locally with the SDK never sees `user_suspended` (issuer ADR-104 R-d is
enforced at the issuer). The middleware relays them with the real code and **never tears the
session down** (no cookie clear, no SessionStore revoke): a session spans orgs, so someone
suspended in org B may still be active in org A.

| code | status the SPA gets | meaning | your move |
|---|---|---|---|
| `user_suspended` | 403 (the issuer also sends **401** `user_suspended` on the user-API-key exchange; relayed as sent) | the user's row in THIS org is suspended or deactivated | show "not allowed in this org"; do not sign the user out of their other orgs |
| `escort_suspended` | 503 (the issuer sends 403) | your backend's escort account is suspended or deactivated | a service problem, not the user's: alert your operators; do not sign the user out |

**Breaking since `v0.66.0`:** before it, `user_suspended` arrived as `code: "forbidden"` with
`details.server_code = "user_suspended"`. Branch on both during migration:
`IsUserSuspended(err)`, or `code == "forbidden"` with `details.server_code == "user_suspended"`.

### `realmid.ProxyStatus` (Go) — for a BFF relaying issuer errors

```go
status, code, details := realmid.ProxyStatus(err)
if code == "" {
    code = "your_per_operation_default" // ProxyStatus returns "" when the error carries none
}
// wrap in YOUR framework's error type and relay `details` VERBATIM
```

Three non-obvious rules it encodes, each of which breaks a SPA gate silently when
you get it wrong:

1. **Details are preserved.** A BFF that flattens the envelope to `{code,message}`
   leaves the session-limit modal and the MFA prompt with nothing to act on.
2. **A timeout is `504 upstream_timeout`, classified FIRST.** The SDK wraps a cut
   context as a `*RealmError` with no HTTP status, so classifying it after the
   `RealmError` branch yields `500` — a lie, because nothing upstream answered.
3. **An unrecognised error is `502`, not `500`.** You are a proxy.

Wrapping the result in a framework error type stays yours; only the
classification is the SDK's.

### `realmid.ParseClaimsUnverified` (Go)

⚠️ **UNVERIFIED — never trust the result for authorization.** For an
authorization decision use `Realm.Verifier().Verify`, which checks the RS256
signature against the realm's JWKS and enforces `iss`/`aud`/`exp`/`nbf`.

It exists for the one case where the check is redundant because of **provenance**:
a BFF reading `sub` or `mfa_at` off a token it holds sealed server-side (the
ADR-060 pattern) — minted by the issuer, delivered over TLS, never
client-supplied. It **fails to a zero value**: malformed input returns
`(nil, *RealmError{malformed})`, so a caller keeps what it already had instead of
clobbering it, and a step-up gate reading a zero `mfa_at` sees "no proof".

### The MFA rule model (Go middleware)

`realmid.MFARule` + `realmid.ValidateMFARules` express the §5.1 freshness policy
as data rather than as hand-written comparisons:

- `RequireFresh` pins the window to `realmid.MFARequireFreshWindow` (30s) for
  "prove it again right now" operations; `MaxAge` sets your own. Setting **both**
  is a configuration error and `ValidateMFARules` refuses it, rather than one
  silently winning.
- `WhenJSONField` / `WhenJSONValues` narrow a rule to requests whose JSON body
  sets a named field to one of a set of values — so "step up only when the caller
  is changing `role` to `owner`" is a rule, not a branch in your handler. One
  without the other is refused: a condition that matches nothing is a policy that
  silently never fires.

**The route list stays yours** (ADR-096 D2). RealmID stores no list of which of
*your* operations need a step-up, and cannot.

### Browser: `@realm-id/web`

- **`withStepUpRetry(innerFetch, deps)`** — wrap the one `fetch` every
  authenticated call funnels through and the operation step-up gate stops being a
  dead end (prompt → verify → replay). It reproduces four behaviours that are each
  silent when broken: it **classifies** `mfa_required` (verify) vs
  `mfa_registration_required` (enroll) and **falls through untouched on any other
  412** — most importantly the session-limit 412, which shares the status;
  it **adopts** the freshly minted session bearer and rewrites `Authorization` on
  the replay (reusing the old one gets `session_expired` — the user watches a
  successful MFA verify log them out); it **preserves the acting tenant**, because
  MFA proof is per `(session, tenant)` (ADR-059) and landing on another one
  re-fails the same gate forever; and it **replays exactly once**, calling the raw
  inner fetch so a gate the user cannot satisfy costs one prompt, not a loop.
  The prompt is a callback on `deps`, so two realms on one page cannot share or
  steal each other's dialog.
- **`createMemberships(realm, opts)`** — membership self-service (ADR-092 D5),
  with `MEMBERSHIP_ACTION_CODES` / `membershipActionCode(err)` /
  `isMembershipActionCode(err)`. The codes are contract, so they are exported as
  VALUES, not just as a type.
- **`createRevocationSessions(realm, opts)`** — the **pre-session** flow behind the
  session-limit 412: the `revocation_token` in that envelope is scoped
  `session:list session:revoke` and is the only credential you have before a
  session exists.
- **`realm.providers({ tenantId, clientType })`** — public, pre-auth
  identity-provider discovery. This is the same route the login page needs before
  anyone is signed in.

### Admin console: `@realm-id/web-admin`

`admin.ssoDomains` (per-org domain SSO, ADR-094), `admin.federationBindings`
(ADR-082/083 cross-realm installs) and `admin.tenants.transferOwner(...)`
(ADR-076, by user id **or** by recipient email) are transport-complete resources
now, not shapes you re-declare. `AdminTransferOwnerOptions`'
`leaveEntirely`/`suspendOutgoingOwner` are mutually exclusive and the client
refuses the pair locally rather than sending a request the issuer will reject.

### ⚠️ Staff-only surfaces — do NOT build against these

Two surfaces ship in the published packages but are gated **server-side on
base-realm staff**. A partner realm can only ever receive `403 forbidden` from
them, however the call is authenticated:

| Surface | What it is |
| --- | --- |
| `realm.Admin` (Go) / `realm.admin` (TS) — SPEC §7.5, ADR-048 | Read-only cross-platform aggregates: `listPlatforms`, `stats`, `listEvents`, `search`. Backs the RealmID console's ops view. |
| `PlatformNotesClient` — `@realm-id/web-admin/internal` | Append-only ops notes on `/admin/platforms/{id}/notes`. Behind the `internal` subpath export for exactly this reason. |

They are documented (rather than removed) because the SDKs are symmetric across
runtimes and the RealmID console consumes them through the same packages. If you
are a partner: **these are not part of your integration surface.** Nothing you
need is behind them.


### SDK middleware defaults (Go, TS, Java)

SDK `SPEC.md` §10 is the full text of these rules.

- **The refresh cookie is `Secure` by default.** TS and Java: `cookieSecure`
  defaults to `true`. Go: the cookie carries `Secure` unless you set
  `CookieInsecure: true`, which is for local development over plain `http`
  only. Go's `CookieSecure` field is deprecated and has no effect, so code that
  sets it compiles. The rule covers every cookie the middleware writes: the
  refresh cookie, the old-scope deletions and the logout clearing cookie.
- **Origin enforcement follows your realm's policy.** With the default
  `originEnforcement` of `auto`, a realm whose `origin_enforcement` is
  `required` has the login, refresh, MFA-verify and recovery routes checked
  against its origin allowlist: no `Origin` answers `403 missing_origin`, an
  unlisted one `403 realm_origin_mismatch`. Set the mode to `off` only for a
  non-browser deployment.
- **"Sign out everywhere" ends every session.** The logout route forwards
  `{"all": true}` (the boolean `true` only) to the issuer, so every session of
  the user ends.
- **`onAuthFailure` only observes.** The middleware calls it, then writes the
  error envelope and ends the request exactly as it would without the hook.
  Use it for logging and counters; it cannot change the response.
- **Revocation checks two keys.** A token is refused when your
  `RevocationCache` holds its session key or its `jti`.
- **The expected audience comes from `audience` alone.** Discovery reads the
  `audience` field of `GET /platforms/mine`; if it is missing or empty,
  discovery fails.

## 6.7 Running your own BFF: refresh-token rotation

> **Using the SDK middleware? From v0.63.0 it does all of this for you** — the
> refresh route is single-flight per refresh token, a concurrent loser gets the
> winner's tokens, and a reload inside 5 s gets the stored outcome (SPEC §10.1
> step 4a). The session store is REQUIRED from v0.63.0 (SPEC §6.7.5): pass
> `NewMemorySessionStore()` for one replica and a shared store for several —
> the in-memory one serializes within one process only. **Upgrade
> `@realm-id/web` to 0.9.0 or later BEFORE the backend SDK** (SPEC header, *Upgrade
> order*): with an older browser SDK, two tabs in one org keep invalidating
> each other's tokens — a `401` and an extra refresh on every tab switch,
> though nobody is logged out. The rest
> of this section is for a BFF that holds the tokens itself. Such a BFF, if it
> also verifies access tokens, calls `tokens.recordRefresh(newAccessToken)`
> after each rotation so the session's older tokens are refused (SPEC §6.7.2).
> `web/BFF-SPEC.md` § Refresh-token rotation now MANDATES this serialization.


If you front RealmID with your own BFF (the ADR-050/ADR-060 pattern — the browser
holds an opaque session id, your server holds the tokens), you will hit this. It
is documented rather than shipped as SDK code deliberately: the storage is yours
(ours is Redis), and the concurrency is subtle enough that a wrong port is worse
than no port. RealmID's reference BFF implements exactly what follows, in
`api/internal/middleware/refresh.go`.

**The trap: RealmID refresh tokens are ONE-TIME-USE, and reuse REVOKES THE CHAIN**
(ADR-031). A refresh token is consumed by the issuer *the instant it rotates*.
Present a spent one and the issuer's reuse detection does not merely refuse the
call — it revokes the whole session. The user-visible symptom is
**"I reloaded twice and it signed me out"** (RCA 2026-07-01). Every naive BFF
reproduces it, because two ordinary things make it happen:

- two tabs (or a `/me` and a `/token` in the same page load) refresh **in
  parallel**, both presenting the same stored token; and
- one client **cancels** its in-flight refresh — a page reload aborts the XHR —
  *after* the issuer consumed the old token but *before* the BFF persisted the
  new one. The session is now holding a spent token and the next request kills it.

Five rules answer both. The reference implementation is ~90 lines.

**1. Single-flight the rotation, per session, across replicas.** Take a lock
keyed on the session id before minting. Redis `SET <key> 1 EX 5 NX` is one
command and one round-trip; the **5s TTL is the crash guard** — a replica that
dies holding the lock must not wedge the session forever. Note the return shape:
in `go-redis`, `NX`-not-taken comes back as the sentinel `redis.Nil` **error**,
not as a `nil` error, so a three-way `taken / not-taken / genuine-outage` switch
is required. Reading every error as "not taken" swallows a Redis outage as
contention; reading it as a failure turns every lost race into a 5xx.

**2. The lock LOSER polls; it must not mint.** Store a `last_refreshed_at`
nanosecond stamp on the session record and poll it until it advances past the
value the loser started with. The reference uses **60 tries at 50 ms — a 3 s
ceiling**, comfortably above a mint round-trip and below any client timeout. On
exhaustion, return the latest snapshot anyway rather than erroring: the SPA only
needs the new `expires_at`. If the session row **disappears** mid-poll, that is a
revocation — answer `401`, not `503`.

**3. Debounce inside the lock.** After acquiring the lock, re-read the session and
**skip the mint entirely** if `last_refreshed_at` is within a short window — the
reference uses **5 s**, well above the single-digit-millisecond SETNX race window
and far below any real JWT lifetime, so a client genuinely rotating a
near-expiry token is never wrongly debounced. This is what stops a burst of
concurrent calls from becoming a burst of rotations. Bump `last_refreshed_at` on
the **debounced** path too, or the pollers in rule 2 never see it advance.

**4. Detach the mint+persist from the request context — this is the reload fix.**
Once you hold the lock and are about to mint, run on a context that is **not**
cancelled when the client disconnects (Go: `context.WithoutCancel(parent)` plus
your own timeout — the reference bounds it at **10 s**, generous enough for an
issuer round-trip plus a store write, short enough that a wedged upstream cannot
leak the goroutine). Without this, a reload that aborts the XHR aborts your
persist *after* the issuer already consumed the old token, and the session keeps
the spent one. Detaching makes rotate+persist atomic from the client's
perspective: once started, it always completes.

**5. Persist EVERYTHING the mint returns, not just the access token.** The
rotated `refresh_token` obviously; also the new `refresh_exp` when non-zero (the
issuer recomputes the ADR-054 scheduled cutoff on every rotation, while the
ADR-058 absolute cap stays anchored to first login — a zero means an older issuer
and should leave your existing ceiling alone), and the returned `tenant_id` /
`role` when present.

**A tenant switch is the same rotation and is MORE exposed.** Minting for a
different tenant also rotates the one-time refresh token, so it must take the
same lock and the same detached context — but it has **no debounce**, because a
switch must always mint for the new tenant even if a refresh just landed. If the
lock is already held, poll for the winner's rotation *first* (so you mint against
the rotated token), then take the lock. One more trap, and it is not obvious:
**each tenant membership is a distinct user row with its own id**, so the switched
JWT carries a **new `sub`**. If your session record caches the user id, re-read it
from the freshly minted access token or every subsequent on-behalf call resolves
the wrong actor. `ParseClaimsUnverified` (§6.6) is the sanctioned read here — the
token is the issuer's own answer to the mint you just made.

**Two failures to map deliberately.** An `unauthorized` from the mint means the
issuer revoked the session: **delete your session record** and answer `401` with
your own code, rather than leaving a dead row that 401s forever. Everything else
goes through `ProxyStatus` (§6.6) so a `412` gate reaches the SPA with its payload
intact.

## 6.8 Split signing: your realm's tokens need two signatures (UNRELEASED)

> ⚠️ **UNRELEASED, planned (2026-10-27).** Nothing in this section is in a published SDK or the
> live issuer yet; it is the contract the build follows (plan
> `plans/2026-10-27-split-signing-v2.md`, owner rulings R19-R58). Symbol names for the SDK
> options and the handler are fixed when the SDKs ship and are NOT given here; the HTTP shapes
> and behaviours are. Where a name below is marked "proposed" it may change. The login → token
> change that split signing builds on is §6.9.

### 6.8.1 What it is, and what it buys you

By default RealmID signs your realm's access tokens with a whole private key it holds. With
**split signing** (opt-in per realm) the key is cut into two halves (2-of-2): RealmID holds one
(`d_ri`), your BFF holds the other (`d_partner`). A token is valid only when both halves have
signed it. RealmID never holds a finished user token for a split realm: it half-signs the exact
`header.payload` and returns it, and **your SDK completes the signature**, verifies it under the
public key in your own store, and only then releases it (R19).

What this protects: someone who gets into RealmID alone (database, KMS, an insider) cannot forge
a token for your realm. What it does not: someone who gets into your BFF AND RealmID.

**The base realm's protection is small, and that is accepted (R46).** RealmID's own BFF
(`api.realmid.dev`) holds the second half of the base realm's key, with the same SDK. But the
issuer itself verifies the RealmID console's tokens, so an attacker already inside the issuer
does not need to forge one. The value there is one mechanism everywhere and RealmID using its own
feature, not a strong extra barrier. The base realm is the LAST realm moved to split, because a
broken split there locks everyone out of the console.

**Platform tokens are never split (R45, R49).** The platform token (the short-lived JWT your
`rk_live_` key is exchanged for) is signed by a dedicated whole key that signs nothing else, and
only the issuer verifies it. It is minted from `POST /auth/token` for every realm, split or not,
as a finished `Bearer` token. `POST /auth/token/partial` refuses that grant with a coded `400`.
The same holds for a workload-identity (WIF) token exchange that yields a PLATFORM token (R53):
`/auth/token` serves it on every realm, and `/auth/token/partial` refuses it. What a WIF exchange
yields depends on its binding (§6.5): your backend's own boot binding yields a platform token, so it is
unaffected by split signing. A binding with a service-account target yields that account's token,
and on a split realm that exchange goes to `/auth/token/partial`; `/auth/token` answers
`409 split_signing_required`. A split realm therefore adds no co-signer dependency to your platform-token mint.

### 6.8.2 Where your half lives (R39, G6)

Your SDK reads a **bundle** `{realm, shares: {kid: {n, e, d_partner}}, previous: [{kid, n, e,
trust_until}]}` (shape inferred from R39) from a `ShareSource`. A second, **public-only list**
(`n, e` per key, no `d_partner`) is written beside it for services that only verify tokens, so
the secret half never reaches them.

| Store | Where it ships | Writable (rotation and recovery on their own) |
|---|---|---|
| Environment variable | core SDK (stdlib only, G6) | No: read-only. Rotation emits `rotation_due`; recovery is the CLI's `realm-id signing-keys recover`, which prints the new value for you to deploy |
| File | core SDK (stdlib only, G6) | Yes: atomic temp-file + rename, mode `0600`, read at startup, written on rotation/recovery. For one EC2 box or a laptop. KEK encryption is REQUIRED outside local dev |
| Google Secret Manager | add-on package (R35) | Yes |
| Redis + KEK | add-on package (G6) | Yes: AES-256-GCM, a KEK id per entry, Redis persistence REQUIRED. The CLI writes the first bundle (`--share-to redis:<url>`, KEK from `REALM_ID_SHARE_KEK`, G13) |

Redis + KEK details (R39): the **KEK** is a fixed key-encryption key you supply as an env var. It
is deliberately NOT derived from your previous signing key: chaining would let one leaked old
share unlock every later share, and rotation would never heal a leak. The KEK id per entry lets
you replace the KEK by hand while both are configured. **Losing the KEK itself needs a human**: a
new KEK and a redeploy. Several pods stay in sync through the Redis key
`realmid:share:<realm>:version` (pub/sub plus a ~30 s poll); a half-signed token with an unknown
`kid` triggers one rate-limited re-read. A single pod needs no Redis. AWS Secrets Manager and
similar are future add-ons.

### 6.8.3 Trust, rotation, recovery

- **Trust comes only from your own bundle (R39).** A split-realm verifier trusts exactly the
  public keys in your store (plus the previous key until its `trust_until`) and NEVER RealmID's
  JWKS. A key RealmID publishes cannot become trusted. `New()` fails without a trust source.
- **Hand-pinned verifiers must be re-pinned at every rotation (R23 as amended by R39).** A
  verifier that does not read your store and pins a fingerprint by hand refuses new-key tokens
  after each rotation (30 days by default, R15) with `ErrCodeUnpinnedKID` (name proposed) and a
  loud log/metric naming the fingerprint to pin. It is never a silent failure.
- **Going split (R36):** upload your key, RealmID's first successful handshake starts an overlap
  of D (default 24 h, your choice; D plus extensions are capped at 7 days, G8), then RealmID
  destroys its whole key. During the overlap `cancel` deletes the split key and the realm stays
  full. There is no manual `activate`.
- **RealmID cannot prove a destroyed key is gone from its backups (Q5).** The full key is
  destroyed in the live database, but copies in database backups cannot be shown to be gone. Your
  verifiers stop accepting that key at overlap expiry + access TTL, so a leaked backup copy cannot
  forge tokens your verifiers accept after that moment. If your threat model needs more than that,
  split signing does not provide it.
- **Rotation (R15, R39):** every 30 days by default; refused to half-sign at 90 days. The SDK takes
  RealmID's 5-minute lease (`409` to a second pod), generates an RSA-2048 key, splits it, writes
  your store, uploads `d_ri`, handshakes, and activates. **Residual (R5):** the rotating process
  briefly holds the whole new key in memory before splitting it. The dealer split is the accepted
  design.
- **Lost-half recovery (R39):** on by default where the store is writable. If your half is lost
  (or RealmID's, `409 signing_key_unavailable`) the SDK takes the lease, makes a new key, writes it,
  uploads, handshakes and activates at once with no overlap (the lost key cannot sign). It is
  audited as `emergency_rotation` and your contacts are emailed. RealmID caps these at 5 per realm
  per UTC day [day boundary proposed] and then refuses and alerts, which makes a container with no
  persistent disk visible.
- **Downgrade to full (R38):** only the realm owner's signed-in human session, via the CLI. RealmID
  makes a NEW full key (the old split key is never reassembled). Co-signed with your half it takes
  effect at once; otherwise it waits 24 hours, your contacts are emailed, and any owner can cancel.
- **Readiness (G16):** the SDK handshakes at startup and after every share reload. If that fails
  for your realm's only active key, or the share cannot load, your BFF reports not-ready.

### 6.8.4 You must alert on co-signing failures (R37)

Only you learn that co-signing is failing. The SDK exposes, in your own monitoring,
`realmid_cosign_total{result}` and `realmid_share_load_total{source,result}`. It sends nothing to
RealmID, and RealmID adds no indirect "issued but never refreshed" alert (it keeps only its own
`realmid_mint_halfsigned_total{realm}`). **A partner with no alert finds out from its users.**

Example Prometheus alert (the `result` label values are fixed when the SDK ships; `ok` is
unverified):

```yaml
groups:
- name: realmid-split-signing
  rules:
  - alert: RealmIDCosignFailing
    expr: sum(rate(realmid_cosign_total{result!="ok"}[5m])) > 0
    for: 5m
    annotations:
      summary: "RealmID co-signing is failing; users cannot get new tokens"
  - alert: RealmIDShareLoadFailing
    expr: sum(rate(realmid_share_load_total{result!="ok"}[5m])) > 0
    for: 5m
    annotations:
      summary: "Cannot load the split-signing share; the BFF is not ready"
```

### 6.8.5 Mounting the integration handler (R47, R50, R67.2)

An app that RECEIVES an integration (the target) mounts the SDK's ready-made handler on its BFF,
for example `POST https://bff.acme.com/realmid/integration-token`, and registers that https URL as
its realm's `integration_token_endpoint`. RealmID test-calls it at registration, and refuses to
install an integration into a realm with no endpoint. The source platform's BFF mints the install
pass (`ip_…`, opaque, 5 minutes, one exchange) with its own platform token and NO actor
(`POST /integrations/installations/{id}/pass`, valid only for an existing, unrevoked install). The
handler takes that pass, rate-limits it, and calls your realm's token endpoint with
`grant_type=integration_installation`, **your (the target's) platform token in `Authorization` and
the pass in `X-User-Token`** (R67.2: the pass is the carried ACTOR, not a body field). It does no
authorization of its own: the issuer checks the pass, the install, revocation and permissions. A
pass sent anywhere else is `401 install_pass_invalid`.

- **Split target:** the handler calls `/auth/token/partial`, **finishes the half-signed answer with
  your half, and returns a normal token** (R50). The pass is a bot grant, so there is no refresh
  token.
- **Full target:** the handler calls `/auth/token` and **relays the issuer's answer unchanged**.

The base realm registers no endpoint (R68.2: RealmID's BFF mounts no handler), so integrations
cannot be installed into it.

**Consequence (R34, R48):** the old direct grant, where the source's `rk_live_` key minted an
integration token on `/auth/login`, is REMOVED in this release for every target realm. Only the
pass flow remains. A later redesign on a GitHub-Apps-like model is tracked in root `TODO.md`.

### 6.8.6 Moving to split signing from the console (UNRELEASED)

You can move a realm from a whole key to a split key in the RealmID console, with no CLI. Only the
realm OWNER can do it, and only while the realm is still on a whole key. Your browser generates the
new key and splits it; RealmID's servers never receive your half (SPEC §14.15).

1. **Generate.** In the realm's signing-key panel choose "Generate split key". The key is made and
   split in your browser.
2. **Download your share.** The console downloads `realmid-share-<realm>-<kid>.json`. It is a PLAIN
   (unencrypted) share bundle, `{"realm": …, "shares": {"<kid>": {"n", "e", "d_partner"}}}`: the
   same document `realm-id signing-keys init --share-to stdout` prints as its `share` field. RealmID
   cannot recover it.
3. **Put it where your backend reads it**, then **delete the downloaded file**:
   - the **environment source**: set the whole file's JSON as the value of the variable your SDK's
     env share source names (read-only; later rotations then go through the CLI, §6.8.3), or
   - a **secret-store source** (Google Secret Manager add-on): store the JSON as the secret's value.
   Do NOT point the **file** source at the downloaded file in production: outside local dev the
   file source requires a KEK and reads only a sealed envelope (SPEC §14.5). To use a file store,
   seal the share with the CLI (`--share-to file:PATH` under `REALM_ID_SHARE_KEK`) instead.
4. **Tick "I have stored my share", then Upload.** The console sends RealmID's half; you confirm
   with MFA.
5. **Start your backend with the share.** The realm waits at `overlap_pending` until your SDK's first
   handshake (§6.8.3, "Going split"); then the overlap runs and RealmID destroys its whole key.

If the upload fails or you cancel the MFA prompt, upload again from the same screen: the console
keeps the key it generated. Never generate a second key after downloading the first share, or the
downloaded share no longer matches anything. If your browser cannot generate the key, the console
shows the CLI commands instead.

## 6.9 Platform token always, and login → token (R44, R51, R60-R62, R71)

> ⚠️ **UNRELEASED, planned (2026-10-27).** ONE release (R62): there is no release A or B and no
> `Deprecation` header. The SDKs, the issuer and RealmID's BFF cut over together and the SDKs carry
> NO fallback to the old behaviour (R71): a new SDK needs the new issuer. Expect downtime for a
> partner that upgrades one side only.

### 6.9.1 Login → token

**Authentication and minting are separate calls.** `POST /auth/login` authenticates a PERSON and
returns the refresh token, the user and the tenant list. It NEVER returns an `access_token`. Every
access token comes from `POST /auth/token` (or `POST /auth/token/partial` on a split realm), which
takes either `refresh_token` + `tenant_id` (people) or a bot credential in ONE call.

| call | after this release |
|---|---|
| `/auth/login`, people grants | refresh token + user + tenants; never `access_token` on any realm |
| `/auth/login`, bot grants (`api_key`, `user_api_key`, token exchange, `platform_api_key`) | refused with `400 login_grant_removed` ("Bot sign-ins moved to /auth/token. Upgrade the RealmID SDK."). Send the credential to `/auth/token` instead |
| `/auth/mfa/verify`, `/auth/invitations/accept`, `/auth/mfa/recovery` (R51) | same rule as login: refresh token + user + tenants, then the token endpoint |
| `/auth/token` | people (`refresh_token` + `tenant_id`), bots in one call, `integration_installation` + pass; a split realm answers `409 split_signing_required` for every grant that yields a user token; `platform_api_key` and a WIF exchange that yields a platform token are served on every realm (R49, R53) |
| `/auth/token/partial` | same user grants on a split realm; a full realm answers `409 realm_not_split`; platform grants get `400` |

**If you use the SDK, you change nothing but the version.** The SDK `login` follows `/auth/login`
with a `/auth/token` mint once the tenant is settled (§4.1.1), and the new SDKs never read
`access_token` from a login, MFA verify, recovery or invite-accept response. **If you call
`/auth/login` yourself** and read `access_token` from it, or log in a bot there, switch to the
token endpoint before you upgrade the issuer side, or your calls break (`login_grant_removed`).
Bots: send the credential straight to `/auth/token` (`/auth/token/partial` on a split realm).

**On a split realm,** a refresh token spent on `/auth/token/partial` whose reply was lost is reuse
and ends the session (R32), as with any refresh.

### 6.9.2 Platform token always; which calls need an actor (R60, R61, R64-R68)

Every issuer call carries your realm's PLATFORM token in `Authorization`. A person's, key's,
service account's or revocation-link token rides in `X-User-Token` (the "escort form"); a user JWT
as the bearer is `401 platform_bearer_required`. Exempt: the platform mints themselves
(`platform_api_key`, a WIF exchange that yields a platform token) and the public well-known,
health and OpenAPI routes. The SDK's user-bearer modes are removed (`### Breaking`).

Also in this release: first-login MFA enrolment is a front-door call (R77, R84) while enrolment
after login needs `X-User-Token`; `401 x_user_token_required` is retired in favour of
`403 actor_required` (R78); and, a `### Breaking` change (R79), a refresh on a session started by a
`user_api_key` sign-in answers `401 m2m_refresh_withdrawn`. The holder signs in again with its key.

With **no actor** (a bare platform token) only these calls pass:

| group | calls |
|---|---|
| front door | `/auth/login`; `/auth/token` (refresh, bot grants, the pass exchange); login-time `/auth/mfa/verify` and `/auth/mfa/recovery`; first-login `/auth/mfa/enroll` (refresh in the body, only before any access token exists, R77/R84); `/auth/logout` by refresh token; `/auth/otp/send-login`; the identity-provider list; password reset; `/auth/invitations/{inspect,accept}`; `GET /domains/resolve` |
| create org | `POST /platforms/{pid}/tenants` with the first owner INLINE. It creates the org AND seats that owner at role `owner` in one call (R67.1, R83); seating any other role needs an actor. Your own "set role = owner" call after create goes away |
| boot read | `GET /platforms/mine` (id, audience, domain, display name, origin enforcement) |
| split rotation | split-key rotate, recover, handshake and lease (`signing_keys:rotate`, R67.3) |
| pass mint | `POST /integrations/installations/{id}/pass` for an existing, unrevoked install |

Everything else is **`403 actor_required`**: "This action needs a user or service account. Send
its token in X-User-Token." That includes the org list, audit feed, login history and stats (a
dashboard carries the person, a report job a service account), `sessions/revoke-all` (an incident
script carries a service account, R67.7), service-account management (R68), MFA challenges outside
login, and all administration (R65). The Go, TS and Java SDKs raise a typed error:
`ErrActorRequired` in Go (also `IsActorRequired(err)`), `ActorRequiredError` in ts (also
`isActorRequired(e)`), `ActorRequiredException` in java (also `RealmException.isActorRequired(t)`). The same
error covers the SDK's local refusal and the server's `403 actor_required`. So a job that forgot the actor fails loudly. A carried actor is judged by its own
rights: a person's live role, a key's cap (and the never-via-key list, R55), a service account's
role.

Two things to check in your code: a webhook or background path that used to call the SDK bare
(for example a helper that falls back to a bare call when no user token is stashed) now gets
`403`; give it a service account. And a bare startup probe such as `realm.Info` stays allowed.

## 6.10 Device login for a CLI or an agent (RFC 8628; NOT BUILT, UNRELEASED: go `0.73.0`)

> **Who talks to whom (owner ruling, 2026-11-02).** Your clients (browser app, CLI, sync agent) talk
> ONLY to your own backend (BFF). Your BFF talks ONLY to the RealmID issuer (`auth.realmid.dev`), never to
> RealmID's own BFF (`api.realmid.dev`). Every flow in this guide follows that rule; the device flow below
> is mounted on YOUR backend for that reason.

A device (a sync agent, a CLI) logs in without anyone copying a secret onto it: it shows a short code,
someone signed in to your web app types the code and approves, and the device collects its tokens.
RealmID keeps every rule (hashed codes, 10-minute expiry, single use, `slow_down`, who may approve whom,
audit); you write the look of your page and two small callbacks. Contract: `SPEC.md` §15.

**The two shapes.** The approver logs a device in as THEMSELVES (a person's CLI), or as a service
account in a workspace they OWN (an agent; owner-only, like minting a bot's one-time code today). The
existing bot login (`OTP.Issue` with `view_bff` + `Auth.ServiceAccountOTPLogin`) is unchanged and not
deprecated; device login is an additional way in.

**1. Mount the handlers** (one line, plus the device routes in `ExemptPaths`):

```go
set, err := realmid.DeviceHandlers(realm, realmid.DeviceOptions{
    VerificationURI:         "https://app.acme.example/connect",
    CanApprove:              canApprove,     // required
    OnBeforeApprove:         provisionSyncSA, // optional
    ResolveSubject:          tenantSyncSA,    // optional; nil = the approver themselves
    ReplaceExistingSessions: true,            // one live agent per workspace
})
if err != nil { log.Fatal(err) }
set.Mount(mux, "/api") // /api/device/{start,token,inspect,approve,deny,signout}
```

**2. The callbacks (a workspace sync agent as the example).**

```go
// Only a workspace owner may use the connect page at all. req is nil on the first call.
func canApprove(r *http.Request, a realmid.DeviceApprover, req *realmid.DeviceRequest) bool {
    return a.TenantID != "" && isOwner(r.Context(), a.UserID, a.TenantID) &&
        (req == nil || req.ClientID == "acme-sync")
}
// Create the workspace's sync service account if it does not exist yet. An error aborts the approve.
func provisionSyncSA(r *http.Request, a realmid.DeviceApprover, req realmid.DeviceRequest) error {
    _, err := ensureSyncServiceAccount(r.Context(), a.TenantID)
    return err
}
// Side-effect free: called at inspect (preview) and at approve.
func tenantSyncSA(r *http.Request, a realmid.DeviceApprover, req realmid.DeviceRequest, preview bool) (realmid.DeviceSubject, error) {
    id, ok := lookupSyncServiceAccount(r.Context(), a.TenantID)
    if !ok && preview {
        return realmid.DeviceSubject{Kind: "service", Label: "sync agent (created on approve)"}, nil
    }
    return realmid.DeviceSubject{Kind: "service", Ref: "user:" + id, Label: "sync agent"}, nil
}
```

**3. The page.** Mount `<DeviceApproval/>` from `@realm-id/web-react` at `VerificationURI`
(`docs/device-approval-component.md`), or build your own on `useDeviceApproval`.

**4. The device.** Any RFC 8628 client works; in Go, `sdk/go/deviceclient` (standard library only):
`deviceclient.Start`, print `UserCode` and `VerificationURIComplete`, then `deviceclient.Poll`.

**Things that are deliberate.** Approving asks for a fresh MFA code by default (turn off with
`DisableApproveStepUp`). The device IP shown is the one your backend reports, labelled "reported by
<you>"; it is never compared with the approver's browser IP. A mistyped code costs the approver one of
10 attempts per 15 minutes. "Not you? Sign it out" after the device connected signs the service account
out on every machine.

## 6.11 Let customer workloads sign in (NOT BUILT, UNRELEASED)

> ⚠️ **UNRELEASED, planned (2026-12-23).** The SDK calls below are not published and RealmID's side is not released. Do not offer it
> to your customers before its release: signing in by link id, and the organization's own list and removal, arrive
> with it. Contract: `SPEC.md` §17. First release: Google Cloud and GitHub Actions.
>
> **OPEN before the release.** Two points are not decided: which **audience** the workload asks its cloud for
> (shown as `<audience>` below), and where an organization reads its own audit events about links.

§6.5 is about YOUR backend signing in without a key. This section is about your CUSTOMERS' services signing in
to you without a key.

**Example.** You run an observability platform. Acme is your customer and one organization in your realm. Acme's
service runs on Cloud Run and sends you traces. Today it needs a key that somebody stores and rotates. With a
link, it shows its Google identity instead and gets a short-lived token for a service account in Acme's
organization.

### Who does what

| Part | Owner |
| --- | --- |
| Check the cloud identity, find the link, give out the token | RealmID |
| Who may manage links, the authenticator code, list and remove | RealmID; you show it in your app |
| An endpoint that takes the workload's identity token | **you** |
| Trace intake (or any API) that accepts the RealmID token | **you** |
| Which of your services or projects a service account maps to | **you** |
| Fetching a new token before the old one expires | the workload, with instructions from **you** |

### 1. Acme links its workload

Someone at Acme, signed in to your app, picks or creates a service account (§6, "Service accounts") and links the
workload to it. Your backend makes the call, with that person as the actor:

```go
ctx = realmid.WithUserToken(ctx, personAccessJWT) // the person at Acme
link, err := realm.FederationBindings.Create(ctx, realmid.FederationBindingCreate{
    Issuer:      "https://accounts.google.com",
    MatchClaims: map[string]string{"sub": "109876543210987654321"}, // the Google service account's numeric id
    Target: &realmid.FederationBindingTarget{
        Kind:     realmid.FederationTargetServiceAccount,
        TenantID: acmeOrgID,
        UserID:   traceWriterID, // the service account
    },
})
// link.ID is the link id. Show it: the workload needs it to sign in.
```

- The values to match are the ones in §6.5: `sub` for Google Cloud, the repository name and its two numeric ids
  for GitHub Actions.
- The person must type a fresh authenticator code. The first call answers `412 mfa_required`; follow the four
  steps in §6.5.
- `409 binding_exists` means Acme already has an active link with these values. Another customer may link the same
  workload. Neither affects the other, and neither is told.

**Who at Acme may do this is your setting,** `federation_bindings.managed_by`, changed by your platform's owner:

| Value | Who manages Acme's links |
| --- | --- |
| `owner` (default) | Acme's owner. Others get `403 binding_owner_only`. |
| `owner_and_admins` | Also a member whose role grants `service_accounts:manage`. Others get `403 binding_managers_only`. Such a member may link only to a service account whose role can only read (`403 role_owner_only` otherwise). |

Use the two refusal codes to tell a person whom to ask. Going back to `owner` leaves existing links working.

### 2. The workload signs in: your token endpoint

The workload gets an identity token from its own cloud:

```bash
# Cloud Run, GKE, Compute Engine
curl -s -H 'Metadata-Flavor: Google' \
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=<audience>&format=full'

# GitHub Actions (the job needs "permissions: id-token: write"); the token is in .value
curl -s -H "Authorization: Bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
  "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=<audience>"
```

It sends that token and its link id to an endpoint of yours. Your backend exchanges them. RealmID must see your
platform token, so the workload cannot call RealmID for this itself.

```go
// POST /v1/workload-token   {"link_id": "...", "identity_token": "..."}
func workloadToken(w http.ResponseWriter, r *http.Request) {
    var in struct {
        LinkID        string `json:"link_id"`
        IdentityToken string `json:"identity_token"`
    }
    if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10)).Decode(&in); err != nil {
        http.Error(w, "bad request", http.StatusBadRequest)
        return
    }
    res, err := realm.Auth.WorkloadLogin(r.Context(), realmid.WorkloadLoginRequest{
        SubjectToken: in.IdentityToken,
        BindingID:    in.LinkID,
    })
    if err != nil {
        refuseWorkload(w, err) // the table below
        return
    }
    if res.SubjectType != "service" { // never hand your own platform token to a caller
        http.Error(w, "not a linked workload", http.StatusForbidden)
        return
    }
    w.Header().Set("Content-Type", "application/json")
    w.Header().Set("Cache-Control", "no-store")
    _ = json.NewEncoder(w).Encode(map[string]any{
        "access_token": res.AccessToken,
        "expires_in":   res.ExpiresIn,
    })
}
```

TypeScript: `realm.auth.workloadLogin({ subjectToken, bindingId })`. Java:
`realm.auth().workloadLogin(WorkloadLoginRequest.of(subjectToken, bindingId))`. On a split realm (§6.8) the SDK
finishes the token for you; the code is the same.

**The organization comes from the link.** There is no field for it. If the workload also sends an organization
name, ignore it.

**Whose fault is it?** A refusal can be about the workload's identity token, or about YOUR platform token. Both can
arrive as `unauthorized`. **Read `details.server_code` first**, and only then `code`. The first row that fits wins:

| The SDK returns | Answer the workload | Why |
| --- | --- | --- |
| `details.server_code` is `missing_binding_id` or `missing_subject_token` | `400` | The workload left out the link id or the identity token. |
| `details.server_code` is `binding_requires_repository_ids` | `401` | An old GitHub link without the numeric ids. Create a new link. |
| `details.server_code` is `invalid_bearer`, `platform_bearer_required` or `bff_bearer_invalid_tenant` | `503` | RealmID refused YOUR platform token. Not the workload's fault. Log the code and alert yourself. |
| any other `details.server_code` | `503` | A problem between you and RealmID, for example `invalid_credentials`: your API key was revoked. Log and alert. |
| `binding_refused` | `401` | The link cannot be used. RealmID never says why, so pass on a short list: check the link id, that the link is still active, that it matches this workload, and that the service account is active. |
| `unauthorized`, with no `details.server_code` | `401` | The identity token is not valid: expired, too old, or for another audience. |
| `assertion_replayed` | `409` | An identity token works once. Fetch a new one, at least one second later. |
| anything else | `503` | A problem between you and RealmID, not the workload's fault. Log the code and alert yourself. |

```go
func refuseWorkload(w http.ResponseWriter, err error) {
    status, msg := http.StatusServiceUnavailable, "sign-in is not available, try again later"
    var re *realmid.RealmError
    if errors.As(err, &re) {
        serverCode, _ := re.Details["server_code"].(string)
        switch { // details.server_code first, then the code
        case serverCode == "missing_binding_id" || serverCode == "missing_subject_token":
            status, msg = http.StatusBadRequest, "send link_id and identity_token"
        case serverCode == "binding_requires_repository_ids":
            status, msg = http.StatusUnauthorized, "this link is too old, create a new one"
        case serverCode != "":
            // your platform token or RealmID, not the workload: stays 503
        case re.Code == realmid.ErrCodeBindingRefused:
            status, msg = http.StatusUnauthorized, "check the link id, the link, and its service account"
        case re.Code == realmid.ErrCodeUnauthorized:
            status, msg = http.StatusUnauthorized, "the identity token is not valid"
        case re.Code == realmid.ErrCodeAssertionReplayed:
            status, msg = http.StatusConflict, "fetch a new identity token"
        }
    }
    if status == http.StatusServiceUnavailable {
        log.Printf("workload sign-in failed on our side: %v", err) // and alert
    }
    http.Error(w, msg, status)
}
```

In TypeScript read `err.details?.server_code`, in Java `e.getDetails().get("server_code")`.

### 3. Your intake accepts the token

It is an ordinary access token of your realm, so check it as you check a person's:

```go
claims, err := realm.Verify(r.Context(), bearer, nil)
if err != nil {
    http.Error(w, "unauthorized", http.StatusUnauthorized)
    return
}
// claims.TenantID is Acme's organization; claims.Subject is the service account.
svc, ok := services.Find(claims.TenantID, claims.Subject)
```

- **Take the organization from `tenant_id`,** never from the data the workload sends. A trace that names another
  customer in its attributes still belongs to the customer in the token.
- **Map `(tenant_id, sub)` to your own service or project.** RealmID stores no such mapping. Decide what happens to a
  service account you have not mapped yet: refuse it, or file its data under the organization.
- `amr` contains `federated` on these tokens. A person's token never needs to be accepted at a machine-only intake.

### 4. Renewal

There is no refresh token. Before `expires_in` runs out, the workload fetches a NEW identity token and calls your
endpoint again. It should keep the RealmID token in memory and reuse it for every request until then. It must not
keep the identity token: that one works once and is refused when it is a few minutes old.

If a workload can only send a fixed header, put a small helper beside it that renews the token.

### 5. Listing and removing links

```go
ctx = realmid.WithUserToken(ctx, personAccessJWT)
for link, err := range realm.Tenants.FederationBindings.List(ctx, acmeOrgID).All(ctx) { /* … */ }
_, err = realm.Tenants.FederationBindings.Revoke(ctx, acmeOrgID, linkID) // 412 mfa_required first
```

- The same people who may create links may list and remove them. Removing asks for an authenticator code.
- After a removal the next sign-in with that link is refused. **Tokens already given out keep working until they
  expire.** Your intake checks tokens on its own and does not ask RealmID each time. To stop one sooner, refuse
  that service account in your intake too.
- A person from another organization gets `404`.

### 6. What you can and cannot see

A customer's links are the customer's business. RealmID emails only that organization's owner when a link is
added or removed, not you. Your platform's audit feed does not show it, and the platform-level list and revoke
(`/platforms/{id}/federation-bindings`) cover your own bindings only. Your backend still carries the calls, so if
you log request bodies, keep the identity token and the access token out of the log.

### 7. Giving a linked service account more power

A link uses the account's current role. If someone raises the role of a service account that has active links to
one that can do more than read, RealmID answers `409 service_account_has_links` with the number of links in
`active_links`. Show the number, ask, and repeat the call with the confirmation
(`UpdateUserRoleWithOptions(…, realmid.UpdateUserRoleOptions{ConfirmLinks: true})`).

## 7. Migration checklist

If you are replacing an existing self-hosted auth stack, this section is the
end-to-end runbook: first the **identity model** you are mapping onto (§7.1),
then the **ordered checklist** (§7.2), the **bulk-import mechanics** that trip
most migrations (§7.3), and a **minimal-downtime cutover** strategy (§7.4).

### 7.1 The identity model you are mapping onto (read first)

RealmID uses **tenant-scoped users** (ADR-022, `design.md` §User). This is the
single most important thing to internalise before you plan an import, because it
usually differs from a self-hosted stack:

- A `users` row is **per-tenant** (`users.tenant_id` NOT NULL). The **same human
  in N tenants is N `users` rows** with N distinct ids and a role each. There is
  no global "user" row and no user↔tenant join table.
- The cross-tenant **spine for one person is their `provider_uid`** (Google
  `sub`, Firebase UID, …), custodied in `contact_verifications`. Login resolves
  a person to *all* their tenant-scoped users in the realm by `provider_uid`,
  then does tenant-pick (auto-selected for a custom domain or single tenant).

**Consequences for your migration:**
- If your source system has **one global user → many tenant memberships**, you
  drive the import off your **memberships**, not your users. Each
  `(source_user, tenant)` pair becomes one RealmID user.
- Your identity id map is therefore **`(source_user_id, source_tenant_id) →
  RealmID user UUID`**, not `source_user_id → UUID`. Derive the UUID with the
  tenant in the key (e.g. `uuidv5(NS, "user:"+src_tenant_id+":"+src_user_id)`).
  Putting the tenant in the hash is not cosmetic — it is what keeps the same
  human's ids distinct across tenants and satisfies the cross-tenant guard in
  §7.3.

### 7.2 The ordered checklist

1. **Create your realm** via `POST /platforms` (`slug`, optional custom
   `domain`). A custom domain is optional (ADR-073) — you can start on the
   `<slug>.realmid.dev` hosted-login subdomain and claim/verify your own domain
   later via the realm-origins flow. **There are no roles to seed** (ADR-101):
   every realm arrives with the fixed set — `owner`, `admin`, `member` for your
   orgs — and `starter_roles`, which this step used to tell you to pass, is now
   refused outright (`400 starter_roles_retired`). The one shaping decision
   left is whether to *disable* `admin` (§4). See §7.3 for the role rules the
   import enforces.
2. **Audit your JWT claims.** If your tokens currently carry only `user_id`/`tenant_id`/`role`, you will gain `iss`, `aud`, `azp`, `sub` — update your verifier to expect and validate these. Note your **`sub` changes type to a UUID** — grep for anywhere you log, cache, or join on it.
3. **Create your tenants** via `POST /platforms/{pid}/tenants`. Since v0.59.0
   (ADR-073 Amendment C) the tenant id is **bring-your-own**: pass an optional
   `id` (any UUID — a derived UUIDv5 keyed on your source id is the intended
   shape) and the call is idempotent — an id that already exists **in this
   realm** reconciles, one that exists in another realm is rejected. Omit it and
   the server mints a UUIDv7. **Realm ids are still always server-minted.** A
   required inline `owner` seats the org's owner in the same transaction (an org
   is never ownerless — `owner_user_id` is `NOT NULL`, ADR-076), and an optional
   `created_at` preserves the source "org since" age. If you do *not* bring your
   own id, **capture the returned tenant id** into your map
   (`source_tenant_id → RealmID tenant UUID`) as you go; everything downstream is
   keyed on it.
4. **Bulk-import your existing users (ADR-073)** — see §7.3 for the full
   mechanics (id derivation, provider binding, idempotent reconcile, owner
   handling, row cap, and `created_at` passthrough).
5. **Map provider identity into `contact_verifications`.** If you store
   `firebase_uid`/`google_sub` directly on your `users` row (the common case),
   supply it as `provider` + `provider_uid` on the
   import row (§7.3) so first SSO binds exactly. Provider linkage now lives in
   `contact_verifications` (proof rows keyed `(tenant, method, provider_uid)`) —
   the old `user_auth_methods` table and `users.email`/`users.phone` columns were
   dropped in the v0.11.0 cutover (ADR-042 §4). *(The
   `migrations/from-firebase-uid-on-users.md` walkthrough predates that cutover
   and is being updated; treat this step + §7.3 as authoritative until then.)*
6. **Stop self-issuing JWTs.** If you currently exchange a Firebase token for your own RS256 JWT, switch to `AuthenticateUser({Method: "firebase", Token: firebaseIDToken})` and return the RealmID tokens upstream (ADR-024).
7. **Move tenant context into the JWT.** If you keep active-tenant in a server-side cache such as Redis, switch to re-issuing tokens via `POST /auth/token { tenant_id }` (ADR-031/032) and update your middleware to trust `tenant_id` off the verified claim (ADR-026). Keep a thin partner-side cache if you need fast UX; do not treat it as authoritative.
8. **Map your admin UI.** The surface you call "platform admin" is almost certainly the **Tenant Owner** surface. See `ui-web.md` (the single admin app) and `design.md` §Terminology.
9. **Decide on sub-tenant RBAC.** If you have an outlet-like concept, keep it in your DB. RealmID will not model it (ADR-025).
10. **Wire cross-platform data access** (if needed). Use `/tenants/:id/users/lookup` + cross-platform service tokens per ADR-018. Do not attempt to share user IDs across realms. **Status (v1, 2026-04-22):** these endpoints are **post-v1** — the `internal/xplatform` package is implemented but not mounted in `internal/httpapi/routes.go`, so both routes return 404 today. Plan cross-platform integrations as post-v1 work. See ADR-035. *(This is ADR-018 cross-**platform** data access — distinct from ADR-082/083 cross-**realm** org access, which shipped in issuer v0.58.0.)*

### 7.3 Bulk-import mechanics (`POST /tenants/{id}/users/import`, ADR-073)

Owner/admin only (`users:manage`), **per tenant**, **whole-file atomic**: the
response is HTTP 200 with a `committed` flag; `committed:false` means *nothing*
was written — fix the per-row errors and resubmit. Per row:

- **Identity (bring-your-own id).** A row may carry its own `user_id` (a
  well-formed UUID) which **becomes `users.id`** — so your platform stores only
  UUIDs, never PII. Omit it and RealmID mints a UUIDv7 and **returns it** in the
  row result, paired to your identifier, so you can store the mapping. Use the
  deterministic derivation from §7.1 so re-runs are stable.
- **Cross-tenant guard.** A `user_id` that already exists in **another** tenant
  **rejects the whole file** (per-tenant rows; no cross-tenant clobber). The
  tenant-in-the-hash derivation (§7.1) avoids this by construction.
- **Idempotent reconcile.** A `user_id` that already exists **in the target
  tenant** is an **update** (role/display_name), not an error — so the import is
  **safely re-runnable**. This is what makes a low-downtime delta re-sync trivial
  (§7.4): re-POST the current snapshot; existing users come back `updated`, new
  ones `created`.
- **Provider binding.** Supply `provider` (`google`/`microsoft`/`apple`/
  `facebook`/`firebase`) **and** `provider_uid` together to write an exact
  first-SSO anchor into `contact_verifications`; omit both to bind on first SSO
  by verified email/phone match. Imported contacts are written **verified**,
  users `status='active'`, `kind=human`.
- **Roles.** `role` must be one of the realm's enabled roles — since ADR-101
  that is the fixed `owner`/`admin`/`member` set (§7.2 step 1), minus `admin`
  where the realm has disabled it. `owner` and `platform_api` are **rejected**
  — you cannot import an owner (next bullet).
- **Ownership is seated at create, not by import.** Ownership is the
  `tenants.owner_user_id` pointer (ADR-076), not a role. Since v0.59.0 the
  inline `owner` on `POST /platforms/{pid}/tenants` is **required** and
  provisions org + owner in one transaction, so a migrated org arrives already
  seated — the create-empty-then-invite flow is gone. To *change* the owner
  later, use **`PUT /tenants/{id}/owner`** (the target must already be a member
  of that tenant — a composite FK enforces it).
- **Row cap.** ≤ **1000 rows per call** — chunk larger tenants client-side.
- **`created_at` is preserved** (since v0.59.0, ADR-073 Amendment C). Pass an
  optional RFC3339 `created_at` on an import row to carry your historical
  "member since" timestamp, and on `POST /platforms/{pid}/tenants` to carry the
  org's. A malformed value fails the row with `invalid_created_at`; omit the
  field and the row is stamped with the import time, which resets "member since"
  and historical ordering (pagination is `(created_at, id)`) to migration day.

**The per-tenant sequence, end to end:** `POST /platforms/{pid}/tenants` →
capture tenant id → chunk memberships (≤1000) → `POST /tenants/{tid}/users/import`
with derived `user_id` + `provider`/`provider_uid` + `role` → `PUT
/tenants/{tid}/owner` for the owner.

### 7.4 Minimal-downtime cutover

The pieces above make a near-zero-downtime cutover possible — the switch becomes
a rolling deploy, not a data freeze:

1. **Shadow-import** everyone into RealmID while your existing stack still serves
   auth (RealmID isn't issuing your logins yet — importing has no user impact).
   Because the import reconciles (§7.3), re-run it on a schedule to keep the
   shadow current; a final run just before cutover catches the last delta.
2. **Expand/contract your app DB.** Add UUID identity columns beside your
   existing keys, backfill them online through the map, and dual-write the UUID
   on new rows — so the moment auth flips, the UUID reads already work. (If your
   app is UUID-native or single-tenant this is trivial; if it is int-keyed and
   multi-tenant, this is the bulk of the work.)
3. **Cut over auth with a rolling deploy** and a **dual-token grace window**:
   validate both your legacy tokens and RealmID tokens during rollout, so
   existing sessions expire naturally instead of being force-logged-out. New
   logins go through RealmID (realm-root SSO → tenant-pick).
4. **Contract:** make the UUID columns authoritative, stop writing the old keys,
   and decommission your legacy auth tables after a rollback window. Keep them
   read-only until then — the deterministic UUIDs make re-migration safe.

## 8. What RealmID will *not* do for you

To calibrate expectations:

- No billing, no plan management, no invoices. Partner-owned.
- No sub-tenant RBAC (ADR-025).
- No custom-domain signup flow for end users beyond what ADR-019 documents.
- No partner product RBAC inside RealmID: your roles, your route map and your
  scope vocabulary live in your repo (§4.2). RealmID stores no partner
  catalog, ever.

Two items used to sit on this list and then shipped anyway — struck here
rather than silently deleted, so an old copy of this section doesn't mislead
you: action-gated MFA (ADR-027) **shipped** as the OTP primitive (§6) plus
operation step-up (§5.1, ADR-096), and automatic domain re-verification
**shipped** with per-org domain SSO (ADR-094 — a re-verification worker
re-checks standing grants on a schedule).

## 9. Testing your integration

Don't hand-write a stub issuer to test against. This section used to point
at `ritest`, an in-process test issuer; it lives in the private
`Realm-ID/issuer` repo, which partners cannot read, so it is not something
you can adopt today.

> **What you can do today, with public material only: run a real RealmID
> stack locally.** Stand up Postgres + Redis + the issuer image and point your
> `BaseURL` at it. For CI without an interactive Google sign-in, mint a **user
> API key** for a test person from your backend and exchange it with
> `POST /auth/login` and `grant_type=user_api_key` (§4.1; the FAQ entry
> [How does my CI get a user token?](migrating-to-realmid.md#how-does-my-ci-get-a-user-token-without-an-interactive-google-sign-in)
> has the steps). There is no "test user" sign-in.
>
> That is **stronger evidence than a hand-written stub**, and the difference is
> not theoretical. A stub that echoes back whatever it is handed will pass for a
> role name the real issuer refuses with `400 unknown_role`, for a field the
> real issuer ignores, and for a route that no longer exists — so a green suite
> against it tells you your code is self-consistent, not that it integrates.
> If you keep a stub for speed, keep a smaller suite against a real issuer too,
> and put the contract assertions there.

`ritest` is **not** an auth issuer you point production clients at — it
has no authentication on `/mint`. Run it only in test/CI networks and
never on a non-loopback interface (the binary refuses unless you pass
`--unsafe-public`).

## 9.1 Use a second platform to test

RealmID has no feature that clones a platform for testing. What it has is a
platform, and a platform is a realm. So when you need somewhere to try things
that is not the platform your real users sign in to, **create a second
platform**.
It shares nothing with the first:

- **Its own realm id, its own signing keys.** A token from one platform
  is refused by the other: a verifier is bound to ONE realm and refuses a
  token whose `iss` names another (SPEC §5).
- **Its own API key.** Generate one for the second platform
  (`POST /platforms/{id}/api-keys`; the raw `rk_live_...` value is returned
  once). The first platform's key does not work against it.
- **Its own sign-in provider.** A new platform has none. Add one for the
  second platform in the console under *Settings → Login providers* (or
  `POST /identity-providers` with the second platform's `platform_id`).
- **Its own users and organizations.** The same email address in both
  platforms is two unrelated users. Nothing is copied between them, and
  there is no copy feature today, so settings you changed on the first
  platform (providers, MFA policy, roles you extended) are set again on the
  second.

Create it the way you created the first: in the console, the **Create a
platform** flow, or `POST /platforms` (§1). Without a custom domain it gets a
`<slug>.realmid.dev` hosted-login subdomain. A new platform has no sign-in
provider configured, so add one before anyone can log in.

**Seed it** with the bulk import rather than by hand: create the
organizations with `POST /platforms/{pid}/tenants` (pass your own `id` per
organization and a re-run reconciles instead of duplicating; creating a new
organization also needs an inline `owner`, or it is `400 owner_required`)
and the people
with `POST /tenants/{id}/users/import`. The import validates every row
first and writes nothing unless the whole file is clean, so check the
`committed` flag and the per-row report, not the HTTP status (it is `200`
either way). Imported addresses are written **unverified**, and a supplied
`provider` + `provider_uid` is only a pre-seed: it is approved when a
sign-in in that organization has its provider assert exactly that login, so
sign in once through the second platform's own provider after seeding.

**Keep the ids apart.** One env file per platform, loaded by one process at
a time, and never a value from one in the other:

```bash
# .env.production
REALM_ID=<the production platform's realm id>
REALMID_API_KEY=<its API key>

# .env.second-platform
REALM_ID=<the second platform's realm id>
REALMID_API_KEY=<its API key>
```

Point your test deployment, your CI and your local run at the second file.
The realm id, the API key and the audience (`realmid:<public_ref>`, ADR-064)
each belong to exactly one platform, so a value left over from the other file
is refused.

## 9.5 Discovering your platforms

Once you have at least one platform realm, the base-realm UI drives
admin operations via two endpoints (see `docs/diagrams/platform-discovery.md`):

- `GET /platforms/mine` — returns `{ platforms: [{ id, domain,
  admin_tenant_id, display_name }] }` for every platform whose admin
  tenant you own.
- `GET /platforms/{pid}/tenants` — child tenants of the platform
  realm `pid`.

`GET /platforms/mine` is caller-scoped by construction; service JWTs
get 401 because "my platforms" has no meaning for a service identity.

## 9.6 Error envelopes

Every handler-emitted 4xx/5xx carries
`{"error": { "code", "message", ...sibling-fields }}` — branch on
`error.code`, but remember the code-less third shape (§6.6): GoFr's own
middleware rejects a bad `Authorization` bearer as
`{"error": "Unauthenticated"}` with no code at all, so that one branch keys
on the HTTP status. The canonical 412 shapes partners must handle
(see `design.md §Error envelope`):

```json
{ "error": { "code": "mfa_required",
             "mfa_challenge_token": "<jwt>", "tenant_id": "<uuid>" } }
```
```json
{ "error": { "code": "mfa_registration_required",
             "mfa_challenge_token": "<jwt>", "tenant_id": "<uuid>" } }
```
```json
{ "error": { "code": "session_limit_reached",
             "revocation_token": "<jwt>",
             "active_sessions": [{ "id": "<uuid>", "origin": "...",
                                   "created_at": 1716000000,
                                   "last_seen_at": 1716000100 }] } }
```

`revocation_token` scope = `session:list session:revoke`; TTL =
`realms.config.challenge_ttl_seconds` (default 5m; ADR-034).

## 9.7 Deferred features

Still deferred (in-tree library code, no HTTP surface) — see **ADR-035**:

- Cross-platform authorization endpoints (§7 step 9, §10 link):
  `internal/xplatform` is implemented but not mounted in
  `internal/httpapi/routes.go`.
- Per-realm invitation TTL override.

Previously listed here but **since shipped**: the HTTP rate limiter (a
per-IP token bucket now guards the public auth surface) and OTP login
(now a first-class `grant_type=otp`, ADR-071 — see §6).

## 10. See also

- `design.md` — full design, especially §Terminology, §MFA, §Tenant Switching.
- `ui-web.md` — the single RealmID admin app (supersedes the old
  `ui-platform-admin.md` / `ui-tenant-owner.md` silo docs; for the
  persona naming, see `design.md` §Terminology).
- ADR-020, ADR-021 — token audience, realm clients, signing.
- ADR-022 — tenant-scoped users.
- ADR-023 — the legacy `platform_admin` enum rename (proposed).
- ADR-024 — Firebase ID-token exchange.
- ADR-025 — sub-tenant scope decision.
- ADR-026 — tenant context in JWT.
- ADR-027 — action-gated MFA scope decision.
- ADR-057 — workload identity federation (keyless M2M; §6.5).
- `testsupport/issuer/README.md` in `Realm-ID/issuer` (private) — `ritest` library + binary reference.
- `migrations/from-firebase-uid-on-users.md` — schema-migration recipe for partners arriving with `firebase_uid` on their `users` row.
