# `<WorkloadLinks/>` — the workload links screen (`@realm-id/web-react`, next minor; NOT BUILT, UNRELEASED)

A ready-made screen a platform puts inside its own app. A platform's customer uses it to link a cloud
workload to a service account in its own organization, so the workload signs in with its cloud identity and
stores no key. Example: Acme is a customer of an observability platform. Acme links its Cloud Run service to
the account `trace-writer` and stops storing a key there.

Release 1 has two providers: Google Cloud and GitHub Actions.

**Contract:** issuer ADR-057 § Amendment 2026-12-23 and `swagger.yaml`. Where this file and they disagree,
they win and this file is fixed. The server SDK calls under the handlers are `SPEC.md` §17. **Pattern:** `docs/device-approval-component.md` (same styling rules, same
step-up inside the card). **Mock:** `docs/design/workload-links-mock.html` shows every state below.

**Words.** A *link* is a federation binding with a `service_account` target. The screen says "link",
"service" and "organization". It never says "binding", "tenant", "claim", "assertion" or "exchange".

The points W-O1 to W-O4 are listed in § 10. W-O1 is open and a builder does not choose it; W-O2 to W-O4 are decided.

## 1. Mounting

```tsx
import { WorkloadLinks } from "@realm-id/web-react";
import "@realm-id/web-react/workload-links.css"; // optional

<WorkloadLinks
  platformName="Example Observability" // REQUIRED: used in the copy
  enrollHref="/account#security"       // REQUIRED: where a person sets up an authenticator (4.8)
  organizationName="Acme"              // optional: default is the current organization's display name
  guideHref="/docs/workloads"          // optional: "How to send it" link on Done (4.10)
  workloadSnippet={(link) => ({ label: "Deploy settings", code: "LINK_ID=" + link.id })} // optional: replaces the built-in snippet (4.10)
  headingLevel={2}                     // optional: 1 to 6, default 2
  classNames={{ root: "my-page", primaryButton: "btn btn-primary" }}
  onLinked={(link) => {}}              // optional: after a link is created
  onRemoved={(linkId) => {}}           // optional: after a link is removed
/>
```

- It renders inside the platform's `RealmProvider` with a signed-in person. Signing in is the host page's job.
- It always works on the organization the person is signed in to. There is no prop for another one. When the
  current organization changes, the screen starts again at Loading and drops everything typed.
- `organizationName` missing and no display name known: the copy reads "your organization".
- `platformName` and `enrollHref` are required so that no state is a dead end.

## 2. Parts, class names, stylesheet

Plain semantic HTML. Each part has ONE stable class, prefixed `realmid-links`. The class names are a public
contract. Each part takes an extra class through `classNames.<part>`, appended, never replacing.

| part (`classNames` key) | element | class |
|---|---|---|
| `root` | `<section aria-labelledby>` | `realmid-links` |
| `title` | `<h1>` to `<h6>` (`headingLevel`) | `realmid-links__title` |
| `notice` | `<p>` | `realmid-links__notice` |
| `help` | `<details>` | `realmid-links__help` |
| `list` | `<ul>` | `realmid-links__list` |
| `row` | `<li>` holding a `<dl>` and the row's button | `realmid-links__row` |
| `skeleton` | `<li aria-hidden="true">` | `realmid-links__skeleton` |
| `providers` | `<fieldset>` of radio tiles | `realmid-links__providers` |
| `form` | `<form novalidate>` | `realmid-links__form` |
| `field` | `<div>` with label, hint, input, error | `realmid-links__field` |
| `input` | `<input>` or `<select>` | `realmid-links__input` |
| `code` | `<pre><code>` | `realmid-links__code` |
| `actions` | `<div>` | `realmid-links__actions` |
| `primaryButton` | `<button>` or `<a>` | `realmid-links__button realmid-links__button--primary` |
| `secondaryButton` | `<button type="button">` | `realmid-links__button realmid-links__button--secondary` |
| `dangerButton` | `<button>` | `realmid-links__button realmid-links__button--danger` |
| `error` | `<p data-state="error">` | `realmid-links__error` |

The root carries `data-state`, one of: `loading`, `load_error`, `not_allowed`, `unavailable`, `empty`, `list`,
`choose_provider`, `details`, `verify`, `enroll`, `done`, `remove`.

`workload-links.css` is a separate import. It reads ONLY the ten custom properties the device stylesheet reads
(`--realmid-accent`, `--realmid-accent-contrast`, `--realmid-text`, `--realmid-muted`, `--realmid-surface`,
`--realmid-border`, `--realmid-danger`, `--realmid-radius`, `--realmid-font`, `--realmid-gap`), each with a
fallback, and every selector is scoped to `.realmid-links`. No CSS framework.

**Layout.** One column. A row's facts sit in a grid on a wide screen and stack below 480 px. Long values wrap
(`overflow-wrap: anywhere`); only `code` scrolls sideways, inside itself. The page never does.

## 3. Client calls

### 3.1 `@realm-id/web`: `realm.workloadLinks.*`

```ts
type WorkloadProvider = "google" | "github";

interface WorkloadLink {
  id: string;
  provider: WorkloadProvider | "other";  // "other": an issuer this version does not know
  match: { serviceAccountId?: string; repository?: string; repositoryId?: string; repositoryOwnerId?: string };
  account: { id: string; name?: string; status?: "active" | "suspended" | "deactivated" };
  audience: string;       // the value the issuer returned for this link (W-O1)
  status: "active" | "revoked";
  createdAt: string;      // RFC 3339, UTC, like "2026-12-23T08:05:00Z" (the handler converts it, § 5 rule 12)
  lastUsedAt?: string;    // the same format; absent: never used
}
interface WorkloadAccount { id: string; name: string; status: "active" | "suspended" | "deactivated" }

type WorkloadLinkCreate =
  | { provider: "google"; accountId: string; serviceAccountId: string }
  | { provider: "github"; accountId: string; repository: string; repositoryId: string; repositoryOwnerId: string };

realm.workloadLinks.list(o?: { cursor?: string }): Promise<{ items: WorkloadLink[]; nextCursor: string | null; hasMore: boolean }>
realm.workloadLinks.accounts(o?: { cursor?: string }): Promise<{ items: WorkloadAccount[]; nextCursor: string | null; hasMore: boolean }>
realm.workloadLinks.createAccount(req: { name: string }, o: { idempotencyKey: string }): Promise<WorkloadAccount>
realm.workloadLinks.create(req: WorkloadLinkCreate, o: { idempotencyKey: string }): Promise<WorkloadLink>
realm.workloadLinks.remove(id: string): Promise<{ id: string; status: "revoked" }>
realm.workloadLinks.completeStepUp(challenge: StepUpChallenge, answer: StepUpAnswer): Promise<void>
```

- Built like `createDeviceClient` (`web/packages/core/src/device.ts`): POST, JSON, the realm's authenticated
  fetch, `RealmError` on failure, both envelope levels read.
- Paths are five new `Endpoints` keys: `workloadLinksList`, `workloadLinksAccounts`,
  `workloadLinksCreateAccount`, `workloadLinksCreate`, `workloadLinksRemove`. Defaults are in § 5.
- **Step-up stays in the card.** Every call carries the `STEP_UP_MARKER` `"caller"`, so a host-wide prompt never
  fires. `create` and `remove` throw a `RealmError` whose `details.stepUp` is the `StepUpChallenge` from
  `parseStepUp`. `completeStepUp` runs the existing `verifyStepUp` and adopts the new session. The caller then
  sends the SAME request once more. An approval fits one request and lasts 120 seconds, so a changed form
  needs a new code.
- **Idempotency key.** One rule for both creates (the link, and the new account; each has its own key).
  - **Keep the key** while the form is unchanged and the last attempt got no final answer: no answer at all
    (network failure), the step-up `412`, `408`, `409 idempotency_in_progress`, or any `5xx`. This holds for the
    retry after the code and for a new press of the button. The first attempt may have worked, and the same key then
    returns its result.
  - **Make a new random key** after any other answer, and after any change to the form. A stored refusal is replayed
    for the same key, and a changed body with an old key is `422 idempotency_key_reused`.

### 3.2 Prerequisite in `stepup.ts` (build this first)

The step-up client and the SDK's own server middleware do not fit together today, so on a platform that uses
the middleware the code step would always fail:

| | `verifyStepUp` | middleware `/mfa/verify` (go, ts, java) |
|---|---|---|
| challenge field | sends `mfa_challenge_token` | go and java read `challenge_token` or `challengeToken` only; ts reads all three |
| new session field | requires `session_token` | all three answer `access_token` |

The change: `verifyStepUp` sends the challenge under both `mfa_challenge_token` and `challenge_token`, and reads
`session_token`, else `access_token`. An answer with neither is still a failure. The go and java verify handlers
also accept `mfa_challenge_token`, as their recovery handlers already do. The device screen uses the same function and gains the same fix.

**A failed verify keeps its reason.** Today `verifyStepUp` throws a plain `Error` that names only the status, so the
screen could not tell a wrong code from a lock. It now throws a `RealmError` with code `mfa_failed` (what
`realm.device.completeStepUp` already reports), the HTTP `status`, the server's `message`, and
`details.retryAfter` in seconds when the answer has `Retry-After`. No answer at all is `network_error`. The SDK
middleware already relays the status, the message and `Retry-After`. Device screen copy does not change.

### 3.3 `@realm-id/web-react`: `useWorkloadLinks()`

The state machine under the component, exported for a platform that draws its own screen. `<WorkloadLinks/>` is
built only on it.

```ts
const {
  state,        // the data-state values of § 2
  links, hasMore, loadMore, reload,
  accounts, accountsState,               // "loading" | "ready" | "error"
  startLink, chooseProvider, submitLink, // submitLink(form) creates the account first when the form asks for one
  startRemove, confirmRemove,
  mfa,          // { kind: "verify" | "enroll", submit?, passkey?, retry?, cancel } | null, as in useDeviceApproval
  created,      // the new link, in "done"
  back, cancel, finish,
  error,        // { code, message, field?, retryAfter? } | null; retryAfter in seconds, as in useDeviceApproval
  busy,         // a write is in flight
} = useWorkloadLinks();
```

## 4. Every state, with its copy

`<org>` is the organization name, `<platform>` is `platformName`, `<account>` is the service account's name,
`<service>` is the repository for GitHub, "Google service account <id>" for Google Cloud, and "the service with link
ID <link id>" for another provider. Codes are never shown to the person.

### 4.1 Loading (`loading`)
- Title: "Linked services". Three skeleton rows, the size of a real row.
- Screen readers hear "Loading linked services". The root has `aria-busy="true"`. No buttons, no "0", no empty text.

### 4.2 Empty (`empty`)
- Title: "Linked services"
- Line: "No services linked yet"
- Body: "Link a service so it can sign in to <platform> with its own cloud identity, with no stored key."
- Primary: "Link a service"
- How it works (4.4) below, closed.
- Shown only when every page has been read and none has an active link. While a page has no active link and
  another page exists, the hook reads on.

### 4.3 List (`list`)
- Title: "Linked services". Primary: "Link a service".
- One row per active link, oldest first, the order the issuer returns:
  - "Provider": "Google Cloud", "GitHub Actions", or "Other provider"
  - Google Cloud: "Service account ID": the number. GitHub: "Repository": `acme/telemetry`. Other provider:
    "Link ID": the id
  - "Signs in as": `<account>`. Suspended: "<account> (suspended, so this service can't sign in)". Deactivated:
    "<account> (deactivated, so this service can't sign in)". Name unknown: the account's id.
  - "Last used": "2 hours ago", with the full date and time as the `title` of a `<time>`. Never used: "Never"
  - Button: "Remove", with the accessible name "Remove the link for <service>"
- More pages: "Load more". While loading: "Loading…", disabled. A failed page keeps the rows and shows
  "We couldn't load more services. Try again." beside the button.
- W-O2 (decided): removed links show behind a "Show removed links" button. W-O3 (decided): each row has a "Setup
  details" button. Neither is written into this section or the mock yet; see § 10.

### 4.4 How it works (`empty` and `list`; a closed `<details>`)
- Summary: "How it works"
- "Your service asks Google Cloud or GitHub for a short-lived identity token and sends it to <platform> with the
  link ID. <platform> gets a short-lived token for the service account you chose."
- "The owner of <org> gets an email each time a service is linked or removed."

### 4.5 Link, step 1 of 3: provider (`choose_provider`)
- Title: "Link a service". Step line: "Step 1 of 3"
- Legend: "Where does the service run?"
- Two radio tiles, none selected:
  - "Google Cloud" — "Cloud Run, GKE, Compute Engine"
  - "GitHub Actions" — "Workflows in one repository"
- Primary: "Continue". Secondary: "Cancel".
- Continue with none selected: "Choose where the service runs."

### 4.6 Link, step 2 of 3: details (`details`)
Title: "Link a Google Cloud service" or "Link a GitHub repository". Step line: "Step 2 of 3". Every field is
required, and one line at the top says so: "All fields are required."

**Google Cloud**

| label | hint | error |
|---|---|---|
| "Service account ID" | "The numeric ID of the Google service account your service runs as, not its email. To find it, run:" and the command below | empty: "Enter the service account ID." has `@`: "That is an email address. Enter the numeric ID instead." not digits: "The ID has digits only, like 109876543210987654321." |

`gcloud iam service-accounts describe SA_EMAIL --format='value(uniqueId)'`

Below the field: "Any service that runs as this Google service account can sign in. If you delete and recreate
it, its ID changes and you need a new link."

**GitHub Actions**

One hint for the three fields: "To find all three values, run:" and

`gh api repos/OWNER/REPO --jq '.full_name, .id, .owner.id'`

| label | hint | error |
|---|---|---|
| "Repository" | "Owner and name, with the same capitals GitHub shows, like acme/telemetry." | empty or not `owner/name`: "Enter the repository as owner/name, like acme/telemetry." |
| "Repository ID" | "The second line of the output." | "Enter the repository ID. It has digits only." |
| "Owner ID" | "The third line of the output." | "Enter the owner ID. It has digits only." |

Below the fields: "Any workflow in this repository can sign in. If you rename the repository, link it again."
W-O4 (decided, not yet written into this form or the mock): three optional fields, Environment, Branch and Workflow file (§ 10).

**Service account** (both providers)
- Legend: "Sign in as". Hint: "The service gets the access this account has in <org>."
- Radios: "An existing service account" (selected when there is an active one) and "A new service account"
  (selected when there is none).
- Existing: a `<select>` labelled "Service account", first option "Choose an account". Suspended accounts are
  listed, disabled, as "<account> (suspended)". Deactivated ones are left out. All pages are read before the
  select is enabled.
  - Loading: "Loading service accounts…". Failed: "We couldn't load the service accounts. Try again." with
    "Try again". "A new service account" still works.
  - None exist: "<org> has no service accounts yet." and the radio is disabled.
  - Not chosen: "Choose a service account."
- New: an input labelled "Account name", hint "Lowercase letters, numbers and hyphens, like trace-writer. It
  starts with the Member role."
  - Error: "Use 3 to 40 lowercase letters, numbers and hyphens."
  - Taken: "<org> already has an account with that name. Choose another name, or pick the existing account."

Buttons: "Link service" (primary), "Back", "Cancel". Back keeps what was typed for each provider.

**What "Link service" does.** With "A new service account" it creates the account first. The account then exists
even if the person stops at the code, so the form switches to "An existing service account" with it selected,
and a second press never creates two. Then it sends the link. While sending, the button reads "Linking…" and
all fields are disabled.

### 4.7 Link, step 3 of 3: the code (`verify`)
- Title: "Confirm it's you". Step line: "Step 3 of 3" (not shown when removing).
- Body, linking: "Enter the code from your authenticator app to link this service."
- Body, removing: "Enter the code from your authenticator app to remove this link."
- Input: "Code" (`inputmode="numeric"`, `autocomplete="one-time-code"`). Primary: "Confirm", disabled until a code is
  typed, with the hint "Type the 6-digit code to continue." Secondary: "Cancel".
- Wrong code (`401`): "That code didn't work. Try again." The input is cleared and focused.
- **The code request expired** (`401` whose message is "invalid challenge token"; it lasts 5 minutes by default), or
  the approval ran out after a correct code: "That took too long. Enter a new code." The input is cleared and focused.
- **After every `401` the hook sends the original request again at once,** with the same body and key. It gets a new
  `412`, and the next code answers that one. So a typed code never meets an expired request twice, also when a
  platform's server changes the message; then only the line above differs. Nothing is linked or removed by this: no
  code has been accepted yet. An answer other than the `412` is handled as in 4.9 or 4.11.
- **Too many wrong codes** (`429`). RealmID refuses a correct code too while this lasts.
  - With a wait time: "Too many incorrect codes. Try again in <n> minutes." (`n` from `error.retryAfter`, rounded up;
    "1 minute" for one). The line replaces the hint. The input, "Confirm" and "Use a passkey" are disabled until then. "Cancel" works. When the
    time is over the hook sends the original request again for a new `412`, because the old one has expired, and
    then enables them and removes the line.
  - With no wait time: "Too many incorrect codes. Try again later." Nothing is disabled, so the person is not stuck.
- `503`, network, anything else: "Something went wrong. Try again." The typed code stays.
- **Passkey.** When the challenge carries `passkey`, the card first shows "Use your passkey to link this service."
  (or "to remove this link."), "Use a passkey", "Cancel" and "Use a code instead". Failed: "That passkey didn't
  work. Try again, or use a code instead." Cancelled: "Cancelled. Try again or use a code." These are the
  accepted device-screen texts (its 4.7).
- "Cancel" returns to step 2 with everything typed, or to the list when removing.

### 4.8 No authenticator yet (`enroll`)
- Title: "Set up an authenticator"
- Body, linking: "Linking a service gives it access to <org>, so we ask for a code from an authenticator app. Your
  account has none yet."
- Body, removing: "Removing a link stops a service from signing in, so we ask for a code from an authenticator app.
  Your account has none yet."
- Primary: a link "Set up an authenticator (opens in a new tab)" to `enrollHref` (`target="_blank"
  rel="noopener"`), so nothing typed is lost.
- Secondary: "I've set it up" sends the request again, which leads to 4.7. Still none: "We still can't find an
  authenticator on your account. Finish setting it up, then try again."
- "Cancel" as in 4.7. A verify challenge with an empty token shows this state too.

### 4.9 Errors while linking (`details`)
The person returns to step 2 with everything typed. An error sits beside its field; the rest sit above the buttons.

| answer | place | copy |
|---|---|---|
| `409 binding_exists` | under the provider's fields | "<org> already has a link for this service. Remove that link first if you want to change its account." |
| `403 role_owner_only` | Service account | "<account> can change things in <org>, so only the owner can link a service to it. Choose another account or ask the owner." |
| `404 service_account_not_found` | Service account | "That account no longer exists. Choose another one." and the accounts are read again |
| `400 missing_mandatory_claim`, `unconstrained_binding`, `bad_request` | above the buttons | "Check the values and try again." |
| `403 binding_owner_only`, `binding_managers_only` | the whole card | state 4.12 |
| `403 not_available_to_api_keys` | above the buttons | "Only a signed-in person can link a service. Sign in with your own account and try again." |
| `404 federation_disabled` | the whole card | state 4.13 |
| `409 idempotency_in_progress` | above the buttons | "Still working on it. Wait a few seconds and try again." The key is kept |
| `503`, network, anything else | above the buttons | "Something went wrong and the service may not be linked. Try again." |

After a network failure, a `5xx` or "Still working on it", "Link service" with an unchanged form sends the same
idempotency key (§ 3.1), so a link that was in fact made is returned and not reported as already existing.

### 4.10 Done (`done`)
- Title: "Service linked"
- Body: "<service> can now sign in to <platform> as <account>."
- "Link ID": the id, with "Copy link ID"
- "Audience": `link.audience`, with "Copy audience". Hint: "Ask for the identity token with this exact value."
- "Add this to your service": the snippet, with "Copy snippet"
- `guideHref` given: a link "How to send it to <platform>"
- Primary: "Done", back to the list, which is read again.
- After a copy the button reads "Copied" for 2 seconds. When the browser refuses: "Couldn't copy. Select the text and copy it." and the text is selected.
- The link ID is not a secret. The screen says so: "The link ID is not a secret. It works only together with your
  service's own identity."

OPEN W-O1: which audience the issuer returns. The screen prints the returned value and never builds one, so the
answer changes no code here.

**Built-in snippet, Google Cloud:**

```sh
# Ask Google for an identity token, from inside the running service
LINK_ID="<link id>"
TOKEN=$(curl -s -H "Metadata-Flavor: Google" \
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=<audience, URL-encoded>&format=full")
# Send TOKEN and LINK_ID to <platform>
```

**Built-in snippet, GitHub Actions:**

```yaml
permissions:
  id-token: write
  contents: read
steps:
  - env:
      LINK_ID: <link id>
    run: |
      TOKEN=$(curl -s -H "Authorization: Bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
        "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=<audience, URL-encoded>" | jq -r .value)
      # Send TOKEN and LINK_ID to <platform>
```

The platform owns the address the workload sends these to, so the built-in snippet stops there. A platform
gives the full command through `workloadSnippet`.

### 4.11 Remove (`remove`)
- Title: "Remove this link?"
- Body: "<service> will no longer be able to sign in as <account>. A token it already has keeps working until it
  expires."
- "To let it sign in again, you need to make a new link."
- Danger button: "Remove link". Secondary: "Keep link".
- Then the code (4.7) or 4.8. After it: the list, read again, with the message "Link removed." No code is typed
  before the person has confirmed.
- `404 binding_not_found`: the list is read again, with "That link was already removed."
- `403 role_owner_only`: "Only the owner of <org> can remove this link."
- `503`, network, anything else: "Something went wrong and the link may still be active. Try again."

### 4.12 Not allowed (`not_allowed`)
- Title: "Linked services". No list, no buttons, no count.
- `binding_owner_only`: "Only the owner of <org> can see and manage linked services."
- `binding_managers_only`: "Only the owner of <org>, or a member who can manage service accounts, can see and manage
  linked services."
- It names the kind of person, never a person. The same state replaces the screen when the platform's setting
  changes while it is open.

### 4.13 Could not load, and not available
- `load_error`: "We couldn't load the linked services. Try again." with "Try again". A `503` always lands here. It
  is never shown as "not allowed" and never as empty.
- `unavailable` (`404 federation_disabled`): "Linking services isn't available here yet."
- **Every other answer to the first load, and a network failure, is `load_error`.** That includes `401`,
  `404 tenant_not_found`, `403 actor_required` and `403 permission_cap_exceeded`. Only `binding_owner_only` and
  `binding_managers_only` lead to 4.12, only `federation_disabled` leads to `unavailable`, and only a `200` can lead
  to Empty.

## 5. Server handlers

The browser talks only to the platform's backend; the backend talks to RealmID. The SDK ships five handlers.
Unlike `DeviceHandlers`, they exist in go, ts and java, because customers of any platform need this screen.

| route (default) | request | 200 | issuer call |
|---|---|---|---|
| `/workload-links/list` | `{ "cursor"? }` | `{ "items": WorkloadLink[], "nextCursor", "hasMore" }` | `GET /tenants/{org}/federation-bindings?limit=50`, then the account names (below) |
| `/workload-links/accounts` | `{ "cursor"? }` | `{ "items": WorkloadAccount[], "nextCursor", "hasMore" }` | `GET /tenants/{org}/service-accounts?limit=200` |
| `/workload-links/accounts/create` | `{ "name" }` | `WorkloadAccount` | `POST /tenants/{org}/service-accounts` |
| `/workload-links/create` | `WorkloadLinkCreate` | `WorkloadLink` | `POST /platforms/{platform}/federation-bindings` |
| `/workload-links/remove` | `{ "id" }` | `{ "id", "status": "revoked" }` | `DELETE /tenants/{org}/federation-bindings/{id}` |

```go
func WorkloadLinkHandlers(client *Realm, opts WorkloadLinkOptions) (*WorkloadLinkHandlerSet, error)

type WorkloadLinkHandlerSet struct{ List, Accounts, CreateAccount, Create, Remove http.Handler }
func (s *WorkloadLinkHandlerSet) Mount(mux *http.ServeMux, prefix string) // at DefaultWorkloadLinkPaths

type WorkloadLinkOptions struct {
    // AccountHandle returns the login handle of a new account. nil = "<name>@<org id>.workload.invalid".
    AccountHandle func(r *http.Request, orgID, name string) string
}
```

```ts
// @realm-id/sdk, for the Connect-style middleware
createWorkloadLinkHandlers(realm: Realm, opts?: { accountHandle?: (req: ConnectReq, orgId: string, name: string) => string }): {
  list: Handler; accounts: Handler; createAccount: Handler; create: Handler; remove: Handler;
  middleware(prefix?: string): ConnectMiddleware; // serves the five default paths, calls next() for the rest
}
type Handler = (req: ConnectReq, res: ConnectRes) => Promise<void>
```

```java
// dev.realmid.sdk.middleware
WorkloadLinkHandlers h = new WorkloadLinkHandlers(realm, WorkloadLinkOptions.defaults());
h.list(req, res); h.accounts(req, res); h.createAccount(req, res); h.create(req, res); h.remove(req, res);
boolean served = h.handle(req, res, "/api"); // the five default paths; false = not one of them
```

**Rules, the same in the three languages:**

1. **Mount behind the SDK middleware.** The person comes from the verified claims (go `ClaimsFrom`, ts `req.realmid`,
   java `RealmFilter.CLAIMS_ATTR`). No claims, or no bearer: `401 unauthorized` and no issuer call.
2. **The organization is the `tenant_id` of the verified claims.** `{platform}` is the client's own realm id. A
   request body that names an organization, a platform, an issuer, an audience, claims or a role is
   `400 bad_request`: any field outside the table is refused.
3. Every issuer call carries the platform token as bearer and the person's access token as `X-User-Token`. The
   handlers use the SDK's own calls: `federationBindings.create`, `tenants.federationBindings.list` and `revoke`
   (`SPEC.md` §17.1, §17.2) and `serviceAccounts.*`.
4. **No gate of their own.** There is no `CanManage` hook and no local freshness check. The issuer decides who may
   manage links and asks for the code. The constructor fails only when the client is missing.
5. **Create builds the issuer body itself.** `google`: issuer `https://accounts.google.com`, `match_claims {sub}`.
   `github`: issuer `https://token.actions.githubusercontent.com`, `match_claims {repository, repository_id,
   repository_owner_id}`, all strings. `target = {kind: "service_account", tenant_id, user_id: accountId}`. Values
   are trimmed and checked first (`400 bad_request` with `field`): the ids are 1 to 30 digits; `repository` is
   `owner/name`. The same input always gives the same body, because an approval fits one body.
6. **Create account** sends `handle` and `display_name = name` and no role, so the issuer's default (`member`)
   applies. `name` must match `^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$`. The default handle ends in `.invalid`, a
   reserved ending, so it can never be a real mailbox.
7. `Idempotency-Key` on the two creates is passed on unchanged.
8. **Account names in the list.** For the distinct accounts on the page the handler calls
   `GET /tenants/{org}/service-accounts/{id}`, at most 5 at a time. A failed or `404` lookup leaves `name` out. It
   never fails the list and never hides a link.
9. **Errors** are relayed with their status, both envelope levels and `Retry-After` (BFF-SPEC § Relaying an upstream
   error). The step-up `412` keeps `mfa_challenge_token`, `methods` and `reason`. The issuer's refusal codes are
   never rewritten.
10. POST only (else `405` with `Allow: POST`), body limit 64 KB, `Cache-Control: no-store`.
11. `name` in `WorkloadAccount` is `display_name`, else `handle`, else the id.
12. **The issuer's link becomes a `WorkloadLink` field by field,** in the list and in the create answer. Nothing else
    from the issuer's row is sent to the browser.

    | `WorkloadLink` | from the issuer's binding |
    |---|---|
    | `id`, `audience`, `status` | the same field, unchanged |
    | `provider` | `issuer`: `https://accounts.google.com` is `google`, `https://token.actions.githubusercontent.com` is `github`, anything else is `other` |
    | `match` | `match_claims`: for `google`, `sub` is `serviceAccountId`; for `github`, `repository`, `repository_id`, `repository_owner_id` are `repository`, `repositoryId`, `repositoryOwnerId`; for `other`, `{}` |
    | `account.id` | `target.user_id` |
    | `account.name`, `account.status` | the lookup of rule 8 (`name` as in rule 11); left out when it failed |
    | `createdAt` | `created_at`, Unix SECONDS, converted to RFC 3339 in UTC |
    | `lastUsedAt` | `last_used_at`, converted the same way; absent or `0` is left out, never sent as 1970 |

The workload's own sign-in (identity token plus link id) is a separate route that the platform writes with
`auth.workloadLogin` (`SPEC.md` §17.4). It is not one of these handlers.

## 6. Keyboard

- Everything works with Tab, Shift+Tab, Enter and Space. Tiles and choices are native radios, so the arrow keys
  move between them. There is no custom key handling except Esc.
- Enter in a field submits that step. Esc in 4.5 to 4.8 and 4.11 does what "Cancel" or "Keep link" does, but not
  while a request is in flight.
- The steps replace the list inside the card. There is no modal, so there is no focus trap.
- The focus ring is visible on every control (`:focus-visible`, 2 px, `--realmid-accent`). Buttons and tiles are at
  least 24 by 24 px.

**Where focus goes**

| after | focus |
|---|---|
| first load, "Load more", a background reload | stays where it is; the screen never takes focus on load |
| a new step, Done, 4.8, 4.11, 4.12 reached by an action | the title (`tabindex="-1"`) |
| a refused field | the first field with an error |
| an error above the buttons | the button that was pressed |
| 4.7 | the code input, or "Use a passkey" |
| 4.7, too many wrong codes with a wait time | "Cancel", because the input is disabled; when the time is over, focus stays where it is |
| "Cancel" from the link steps | "Link a service" |
| "Keep link" | that row's "Remove" |
| a link removed | the title |

## 7. Screen readers

- The root is a `<section>` named by its title. The title keeps `headingLevel` in every state.
- One visually hidden `role="status"` region, always in the page, carries: "Loading linked services", "N services
  linked" (no more pages) or "N services shown" (more pages), "Linking…", "Service linked", "Link removed.",
  "Copied". The root itself is NOT a live region: a changed row would read the whole list aloud.
- Errors use `role="alert"`. A field error is also tied to its input with `aria-describedby` and `aria-invalid`.
- Every input has a visible `<label>`. Hints are in `aria-describedby`; required inputs have `required`.
- Provider icons are decorative (`aria-hidden`). The name is always text.
- "Step 1 of 3" is text beside the title, not colour or dots.
- Skeleton rows are `aria-hidden`. With `prefers-reduced-motion` they do not move.
- A disabled control says why in text beside it (the code hint, "(suspended)").
- Text contrast is at least 4.5:1 and control borders 3:1 with the default values. The device stylesheet's default
  border (`#d9d9d9`) does not reach 3:1, so inputs, tiles and secondary buttons here fall back to `#767676`.

## 8. Tests

Red first. The harness is the device component's (`device-test-harness.tsx`), with a fake `realm.workloadLinks`.

**Core (`workload-links.test.ts`)**
1. Each method posts to its default path, and to a renamed one, with exactly the body of § 3.1.
2. A step-up `412` is thrown with `details.stepUp` for both envelope levels; a host-wide prompt is never called.
3. `verifyStepUp` sends both challenge names; adopts from `session_token` and from `access_token`; neither is a failure.
4. End to end against the real `/mfa/verify` handler of the ts middleware, not a fake answer: create, `412`, code, create.
5. The idempotency key stays the same after the `412`, a network failure, `409 idempotency_in_progress` and a `5xx`, also on a new press; it is new after any other answer and after any change to the form.
5a. A failed verify throws `mfa_failed` with the status, the message and `details.retryAfter`; the device client's error code is unchanged.

**Component (`WorkloadLinks.test.tsx`, `useWorkloadLinks.test.tsx`)**
6. Every state of § 4 renders its exact copy and its `data-state`.
7. Loading shows no empty text and no enabled button.
8. A first page with only removed links and `hasMore` reads on, and never shows Empty.
9. `503`, a network failure, `404 tenant_not_found`, `403 actor_required` and `403 permission_cap_exceeded` on the list are each `load_error`, never Empty or 4.12, and "Try again" reads again. `binding_owner_only` and `binding_managers_only` each give their own 4.12 line and no list.
10. Each field error of 4.6, by typed value; nothing is sent while one stands.
11. Existing account: suspended is disabled, deactivated is absent, all pages are read.
12. New account, then "Cancel" at the code, then "Link service": one account is created, not two.
13. Code: wrong, right, passkey, cancelled passkey, approval run out, expired code request, `503`. After each `401` the original request is sent again and the next code answers the NEW challenge. `429` with a wait time disables the input, "Confirm" and the passkey, and when the time is over a new challenge is fetched before they work again; `429` without one disables nothing. The retried body equals the first.
14. `enroll`: the link has `enrollHref` and opens a new tab; "I've set it up" sends again; no code input is shown.
15. Each row of the 4.9 table, with the typed values kept.
16. A network failure on create, then "Link service": the same key is sent, and Done is shown.
17. Done: the id, the returned audience (URL-encoded in the snippet), `workloadSnippet` replacing the built-in one, copy and refused copy.
18. Remove: nothing is sent before "Remove link"; "Keep link" sends nothing; `binding_not_found` reads the list again.
19. Switching organization drops the form and the rows.
20. No code from § 4 ever appears in the rendered text. Neither do "binding", "tenant" and "claim".

**Accessibility and styling**
21. The focus table of § 6, one test per row. Esc in each step, and Esc ignored while busy.
22. The status region says each text of § 7 once; the root has no `aria-live`.
23. axe (wcag2a, wcag2aa, wcag21a, wcag21aa) finds no serious or critical violation in any state of the mock and the component.
24. The stylesheet reads only the ten properties, each with a fallback, and every selector is scoped.
25. At 360 px wide no state scrolls sideways.

**Handlers (go, ts, java; the same table in each)**
26. No claims or no bearer: `401`, no issuer call. Not POST: `405`.
27. The organization in every issuer path and in `target` is the one in the claims; a body naming another is `400`.
28. The issuer body for each provider, byte for byte, twice the same.
29. Every issuer call has the platform token and `X-User-Token`.
30. `412`, `403`, `404`, `409`, `503` are relayed with status, code and both levels.
31. A failed name lookup keeps the link in the list, without a name.
32. The new account is sent with no role; the default handle; `AccountHandle` replaces it; a bad name is `400`.
33. `Idempotency-Key` is passed on for both creates.
34. The mapping of rule 12, list and create: `created_at: 1798013100` becomes `"2026-12-23T08:05:00Z"`; an absent and a `0` `last_used_at` are both left out; each issuer gives its `provider` and `match`; an unknown issuer is `other` with an empty `match`.

**Stack test.** On a platform's realm, through the go handlers: link by a person with a code, list, sign the
workload in with the link id, remove, sign-in refused.

## 9. Other files the build changes

`SPEC.md` (a section for the handlers, the client and the component, pointing here), `web/BFF-SPEC.md` (the five
routes, and the two verify field names of § 3.2), `docs/error-reference.md` (the new codes), `docs/INDEX.md` and
`CHANGELOG.md`.

## 10. Open and decided points

| # | question | proposed | state |
|---|---|---|---|
| W-O1 | Which audience does the workload's identity token carry? This is OPEN 3 of the issuer contract. | the contract's recommendation | the screen prints what the issuer returns; the issuer side is not built |
| W-O2 | Can a person see removed links? Example: Acme's owner wants to know if last month's link is really gone. | A "Show removed links" button under the list, off at first. A removed row reads "Removed" and has no button. | Decided 2026-12-23: yes, as proposed. Still to be written into 4.x, the mock and the tests before the build |
| W-O3 | Can a person open the link ID and snippet again after Done? Example: the tab was closed before copying. | A "Setup details" button on each row that opens the 4.10 content under the title "Setup details". | Decided 2026-12-23: yes, as proposed. Still to be written into 4.x, the mock and the tests before the build. The page also needs one plain line: a linked service is a program of your organization that signs in with its Google or GitHub identity instead of a stored key |
| W-O4 | Can a GitHub link be limited to one environment? Example: only jobs in `production` may sign in, not every workflow. | One optional field, "Environment (optional)", sent as one more matched value. | Decided 2026-12-23. Three optional fields on the GitHub form: Environment, Branch, Workflow file. All empty means any job of the repository, and the screen says so. Each filled field is one more value that must match exactly, so nothing is parsed: `environment`; `ref` = `refs/heads/<branch>`; `workflow_ref` = `<owner/name>/.github/workflows/<file>@refs/heads/<branch>`. Because GitHub puts the branch inside `workflow_ref`, a workflow file needs a branch too, and the form asks for it. With a branch set, jobs started by a tag or a pull request are refused; the hint says so and points to Environment. The issuer already compares any extra claim exactly (`match_claims`), so it needs no new rule, only tests. Check both claim formats against GitHub's own docs before the build. Still to be written into the form table, the mock, SPEC 17 examples and the tests |
