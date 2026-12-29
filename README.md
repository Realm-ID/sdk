# RealmID SDK Index

Official TypeScript, Go, and Java SDKs for RealmID. The SDKs implement
one cross-language contract: `SPEC.md`.

## Start Here If...

| You need to... | Start with |
|---|---|
| Understand SDK behavior | `SPEC.md` |
| Use the SDK quickly | `docs/quickstart.md` |
| Understand platform-token/BFF auth | `docs/dual-token.md` |
| Add or compare language behavior | `ts/`, `go/`, `java/` plus `SPEC.md` |
| Debug errors | `docs/error-reference.md` |
| Work on middleware | `docs/middleware.md` |

## Canonical Sources

| Topic | Canonical source | Notes |
|---|---|---|
| Cross-language contract | `SPEC.md` | Highest authority inside this repo. |
| HTTP wire contract | `../issuer/docs/swagger.yaml` | Server contract owns paths and DTOs. |
| TypeScript implementation | `ts/README.md`, `ts/` | Canonical reference style for SDK behavior. |
| Go implementation | `go/README.md`, `go/` | Idiomatic Go mirror. |
| Java implementation | `java/README.md`, `java/` | Idiomatic Java mirror. |
| SDK docs index | `docs/INDEX.md` | Guide to supporting docs. |

## Code Entrypoints

| Area | Entrypoint |
|---|---|
| TypeScript package | `ts/` |
| Go package | `go/` |
| Java package | `java/` |
| Cross-language tests/docs | `SPEC.md`, `docs/` |
| Release history | `CHANGELOG.md` |

## Packages

| Path | Status | Package | Runtime |
|---|---|---|---|
| `ts/` | Released | `@realm-id/sdk` | Node 20+, Deno, Bun, Workers, modern browsers |
| `go/` | Released | `github.com/Realm-ID/sdk/go` | Go 1.23+ |
| `java/` | Released | `dev.realmid:sdk` | Java 17+ |
| `components/` | Planned | `@realm-id/components` | React |

## Contributing: checks and releases

Turn the hook on once per clone with `make install-hooks`.

**What runs where.** The test suites run in GitHub CI, not on your machine.
The pre-push hook runs `make prepush`, which is only the fast checks: gofmt,
vet, the unreleased-Go check, taxonomy parity, changelog order and Go tags,
doc claims, plugin references, TODO and CLAUDE.md hygiene, workflow lint and
parity, a secret scan, `contract-parity` and the tag gate. It runs no test
suite. CI is `.github/workflows/ci.yml`; it runs the builds and every test
suite (Go, the two Go add-on modules, ts, web, java, the docs server, the
script and gate tests) and ends in a job called `all green`, which fails
unless every other job passed. Every push to `main` gets its own CI run, on
the last commit of the push. Earlier commits in the same push get none, so
tag the last one.

**Run the checks by hand:** `make prepush PUSH_TAG_COUNT=0`. `make check` is
retired and exits 2 with a message that says so.

**`contract-parity` needs the issuer repo beside this one** (`../issuer`). It
compares this repo's role lists and contract with the issuer's spec. With no
`issuer` directory beside the clone, a branch push is refused: a missing spec
is a failure, never a pass. A tag-only push skips it, because it reads the
working tree and not the tagged commit. CI does not run it either.

**When a push is refused.** The checks read the files on disk, so a push of a
branch is refused if you have uncommitted changes, or when the pushed commit is
not the checked-out one. A branch and a tag are never pushed together.

**How to release.**

1. Add the version's entry to `CHANGELOG.md` and run
   `make release-check LANGUAGE={go|ts|java|web|gsm|redis} VERSION=X.Y.Z`.
2. Push `main`.
3. Wait for `all green` on that commit.
4. Push the annotated tag on its own, for example
   `git tag -a go/vX.Y.Z -m "go sdk X.Y.Z"`, then `git push origin go/vX.Y.Z`.

The tag forms the gate accepts are `go/vX.Y.Z`, `ts-vX.Y.Z`, `java-vX.Y.Z`,
`web-vX.Y.Z`, `go/secrets/gsm/vX.Y.Z` and `go/secrets/redis/vX.Y.Z`. Any other
form is refused as an unknown tag form.

**An add-on tag needs its core version published first.** The two Go add-on
modules (`go/secrets/gsm`, `go/secrets/redis`) build against the published
core, not the copy in this repo. `release-check` downloads the core version
named in the module's `go.mod` and builds the module with the local `replace`
line removed; if that fails the tag is refused. Tag and publish the core
version first, then the add-on.

**What a refused tag means.** The tag gate refuses a tag unless it is
annotated, `make release-check` passes, and `ci.yml` has finished green on
`main` for that exact commit; a run started on another branch does not count,
so merge first. It needs the GitHub CLI, logged in (`gh auth login`), and
network; without them the tag is refused. Read the reason it prints, fix it,
and delete the local tag with `git tag -d <tag>` before trying again. To check
a tag before pushing it: `make tag-gate TAG=<tag>`. A red run is cleared only
by re-running that run, or by a new commit. For tags under `go/`, GitHub itself
also refuses the push unless `all green` has passed on that commit (on any
branch; GitHub's rule cannot ask for `main`, the tag gate does).

## Quick Taste

```ts
import { createRealm, createMemorySessionStore } from "@realm-id/sdk";

const realm = createRealm({
  realmId: process.env.REALM_ID!,
  apiKey: process.env.REALMID_API_KEY!,
  sessionStore: createMemorySessionStore(), // one replica; use a shared store for several
});

app.use(realm.middleware({ exemptPaths: ["/health", "/public/*"] }));
```

## Historical And Proposal Docs

The SDK contract follows `SPEC.md` and the server Swagger. Older README
examples or proposal docs must be updated when they disagree with those
two sources.
