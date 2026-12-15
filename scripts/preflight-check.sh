#!/usr/bin/env bash
# `make check` — mirrors ONLY .github/workflows/ci.yml, the push/PR gate.
# Under 60s, no network, no secrets, no compose stack, no integration suite —
# see the Makefile header for why java/'s gradle test is excluded entirely.
#
# Runs EVERY gate and reports every failure before exiting non-zero, rather
# than stopping at the first — a check that reports one problem when three
# exist wastes the next round trip. Each gate prints the exact command it ran,
# so a failure is reproducible by hand without reading this script.
#
# Usage: scripts/preflight-check.sh
# Exit 0 = every gate passed, 1 = at least one gate failed or was skipped
# (unless PREFLIGHT_ALLOW_SKIP=1, per the SPEC's skip rule — a skip is not a
# pass).

set -uo pipefail  # NOT -e: every gate must run regardless of earlier failures

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

FAILURES=()
ALLOW_SKIP="${PREFLIGHT_ALLOW_SKIP:-0}"

# gate <name> <command...> — run one gate, print its exact command, record
# pass/fail/skip. `skip <name> <reason>` is the loud-skip path.
gate() {
  local name="$1"; shift
  echo ""
  echo "── $name ──"
  echo "\$ $*"
  if "$@"; then
    echo "PASS: $name"
  else
    echo "FAIL: $name"
    FAILURES+=("$name")
  fi
}

skip() {
  local name="$1" reason="$2"
  echo ""
  echo "── $name ──"
  echo "SKIPPED: $reason"
  if [ "$ALLOW_SKIP" != "1" ]; then
    FAILURES+=("$name (SKIPPED)")
  fi
}

# marker <name> — workflow-preflight parity proof. Printed AFTER the gates of the CI job it names
# have really run (pass or fail), never for a skipped job; also appended to GATE_LOG, which the
# final `parity --gate-log` step reads. A job-map entry alone proves nothing.
GATE_LOG="$REPO_ROOT/.scratch/preflight-gate.log"
mkdir -p "$REPO_ROOT/.scratch"
: > "$GATE_LOG"
marker() {
  echo "::preflight-step::$1" | tee -a "$GATE_LOG"
}

START=$(date +%s)

# ── parity ──────────────────────────────────────────────────────────────────
# Runs FIRST, deliberately: everything below replicates a CI command, and a
# replica that has silently drifted from what ci.yml actually runs would make
# every later PASS below meaningless (a green local run predicting nothing
# about the next push). See scripts/preflight-parity.sh's header.
gate "workflow/Makefile command parity" ./scripts/preflight-parity.sh

# ── workflow hygiene ────────────────────────────────────────────────────────
# workflow-hygiene.yml's "third-party actions are SHA-pinned" job — the SECOND
# required workflow on this repo, and until 2026-09-18 the only failure class in
# the last 60 runs that NO local gate could have caught. `make check` mirrors
# ci.yml, which was an accurate description of the gap rather than a defence of
# it. Cheap, no network, no secrets. Self-test first: a grep-shaped gate that is
# never shown to fire is indistinguishable from a clean tree.
gate "workflow hygiene: self-test" ./scripts/workflow-hygiene.sh --self-test
gate "workflow hygiene (third-party actions are SHA-pinned)" ./scripts/workflow-hygiene.sh
marker pinned

# Jobs holding `id-token: write` install with --ignore-scripts and a pinned npm. Self-test first.
gate "id-token npm guard: self-test" python3 scripts/workflow-idtoken-guard.py --self-test
gate "id-token npm guard" python3 scripts/workflow-idtoken-guard.py

# workflow-hygiene.yml `lint` job: workflow-preflight lint (pinned actionlint + shellcheck, canary,
# SHA pins) via the same make target CI runs. Its tools are not installable without network, so a
# missing one is a hard FAIL (P6), unlike the ts/web loud skips below.
if command -v actionlint >/dev/null 2>&1 && command -v shellcheck >/dev/null 2>&1; then
  # The three suites vendored with workflow_preflight.py. Laptop only: no CI job runs them yet.
  gate "workflow-preflight self-test" python3 scripts/test_workflow_preflight.py
  gate "workflow-preflight self-test: command_calls" python3 scripts/test_command_calls.py
  gate "workflow-preflight self-test: hookaudit" python3 scripts/test_hookaudit.py
  gate "workflow-preflight lint" make workflow-lint
else
  # Fleet CI trigger policy 2026-10-28, P6: a gate that cannot run FAILS, even under
  # PREFLIGHT_ALLOW_SKIP=1 (this skip let 5 reds through). Not routed via skip().
  echo ""
  echo "── workflow-preflight lint ──"
  echo "FAIL: actionlint and/or shellcheck is not on PATH (brew install actionlint shellcheck)"
  FAILURES+=("workflow-preflight lint (tool missing)")
fi

# workflow-hygiene.yml `claude-md-hygiene` job.
gate "claude-md-hygiene: self-test" python3 scripts/claude_md_hygiene.py --self-test
gate "claude-md-hygiene" python3 scripts/claude_md_hygiene.py
marker claude-md-hygiene

# ── taxonomy job ────────────────────────────────────────────────────────────
# ci.yml `taxonomy` job, "The three taxonomies agree" step.
gate "taxonomy parity" python3 scripts/taxonomy-parity.py
marker taxonomy

# ── contract parity (SDK vs issuer/docs/swagger.yaml) ───────────────────────
# NOT a ci.yml step yet — this is a repo-local gate, filed in sdk/TODO.md to
# wire into CI once it has run clean for a while. taxonomy-parity.py above
# compares the three SDKs against EACH OTHER, which cannot catch all three
# agreeing and being wrong about the server (see contract-parity.py's own
# header for the two documented defects that shape covers).
#
# The self-test runs FIRST, per the checker-tests rule
# (scripts/contract-parity.test.py's header cites the same precedent as
# scripts/release-check.test.sh): a verdict-rendering script must fail as a
# broken checker, never silently pass as a clean one.
gate "contract parity: self-test" python3 scripts/contract-parity.test.py
gate "contract parity (SDK vs swagger.yaml)" python3 scripts/contract-parity.py

# ── claude-plugin references ────────────────────────────────────────────────
# Repo-local gate (not a ci.yml step): the plugin's reference copies of two docs must match
# their sources. Prints how many files it compared; fails on 0.
gate "claude-plugin references are current" python3 claude-plugin/scripts/sync-references.py --check

# ── docs MCP server (mcp/) ──────────────────────────────────────────────────
# Repo-local gate (not a ci.yml step). `npm test` rebuilds the docs index from docs/, typechecks and
# runs vitest, including positive controls against the REAL docs, so a docs edit that breaks a
# lookup (an error row, the FAQ anchor) fails here. Same loud-skip shape as ts: no network in `check`.
if [ -d mcp/node_modules ]; then
  gate "mcp: docs index builds, typechecks, tests pass" bash -c 'cd mcp && npm test'
else
  skip "mcp: tests" "mcp/node_modules is missing — run 'cd mcp && npm ci' once (needs network), then re-run make check"
fi

# ── changelogs job ──────────────────────────────────────────────────────────
# ci.yml `changelogs` job, "Every per-package changelog is in descending order".
gate "changelog order" ./scripts/changelog-hygiene.sh order
gate "changelog go-tagged: self-test" ./scripts/changelog-hygiene.sh --self-test
gate "self-tests never leak into the hooked repo (GIT_DIR scrub)" bash scripts/git-env-leak.test.sh
gate "changelog go-tagged (every go entry names a real release)" ./scripts/changelog-hygiene.sh go-tagged
# ci.yml `changelogs` job, "Every doc claim has an entry and a resolving anchor".
gate "doc claims <-> claims.yaml" python3 scripts/check-doc-claims.py
# ci.yml `changelogs` job, vendored TODO.md hygiene (config .todo-hygiene.json).
gate "todo-hygiene: self-test" python3 scripts/test_todo_hygiene.py
gate "todo-hygiene" python3 scripts/todo_hygiene.py
marker changelogs

# ── go job ──────────────────────────────────────────────────────────────────
# ci.yml `go` job. Order matches the workflow: unreleased-go check, gofmt,
# build+vet, unit tests.
gate "go: unreleased version has not changed" ./scripts/tag-hygiene.sh unreleased-go

gofmt_check() {
  local unformatted
  unformatted=$(cd go && gofmt -l .)
  if [ -n "$unformatted" ]; then
    echo "::error::gofmt reports unformatted files:"
    echo "$unformatted"
    (cd go && gofmt -d .)
    return 1
  fi
  echo "gofmt clean"
}
gate "go: gofmt" gofmt_check

gate "go: build" bash -c 'cd go && go build ./...'
gate "go: vet" bash -c 'cd go && go vet ./...'
gate "go: unit tests" bash -c 'cd go && go test ./...'
marker go

# ── ts job ──────────────────────────────────────────────────────────────────
# ci.yml `ts` job's typecheck + test steps. Deliberately NOT `npm ci` first —
# that needs network, which `check` may never touch. If ts/node_modules is
# missing this is a loud SKIP (install it yourself: `cd ts && npm ci`), not a
# silent pass and not a surprise network call.
if [ -d ts/node_modules ]; then
  gate "ts: typecheck" bash -c 'cd ts && npm run typecheck'
  gate "ts: unit tests" bash -c 'cd ts && npm test'
  marker ts
else
  skip "ts: typecheck" "ts/node_modules is missing — run 'cd ts && npm ci' once (needs network), then re-run make check"
  skip "ts: unit tests" "ts/node_modules is missing — run 'cd ts && npm ci' once (needs network), then re-run make check"
fi

# ── web job ─────────────────────────────────────────────────────────────────
# ci.yml `web` job's typecheck + test steps. Same loud-skip shape as ts above
# (no npm ci here — no network in `check`). `npm test` here runs only the 4
# packages that define a `test` script (core, admin, bff-realmid, google) via
# `--workspaces --if-present`; react and firebase have none — see sdk/TODO.md.
#
# `ts/dist` MUST exist before the web typecheck: web/packages/admin depends on
# `@realm-id/sdk` as `file:../../../ts`, whose `exports` resolve to
# `dist/*.d.ts`. `ts/dist/` is gitignored, `npm ci` only symlinks a `file:` dep
# without building it, and `prepublishOnly` runs on publish rather than install.
#
# This is not hypothetical, and the reason it is checked HERE: on 2026-09-05 the
# CI `web` job was added and was red on every single run with 30 x TS2307, while
# THIS gate stayed green — because a developer's tree happens to carry a stale
# `ts/dist` from an earlier build that a fresh CI checkout never has. A local
# gate that passes only because of an untracked artifact is worse than no local
# gate: it actively contradicts CI. So build it, the way CI now does.
if [ -d web/node_modules ]; then
  if [ -d ts/node_modules ]; then
    gate "web: build ts/ (admin's file: dep resolves to ts/dist/*.d.ts)" bash -c 'cd ts && npm run build'
  elif [ ! -f ts/dist/index.d.ts ]; then
    skip "web: build ts/ (admin's file: dep resolves to ts/dist/*.d.ts)" "ts/node_modules is missing and ts/dist/index.d.ts does not exist — run 'cd ts && npm ci' once (needs network); without it the web typecheck below reports 30 misleading TS2307s"
  fi
  gate "web: typecheck (all packages)" bash -c 'cd web && npm run typecheck'
  gate "web: unit tests (core, admin, bff-realmid, google)" bash -c 'cd web && npm test'
  marker web
else
  skip "web: typecheck (all packages)" "web/node_modules is missing — run 'cd web && npm ci' once (needs network), then re-run make check"
  skip "web: unit tests (core, admin, bff-realmid, google)" "web/node_modules is missing — run 'cd web && npm ci' once (needs network), then re-run make check"
fi

# ── workflow-preflight parity ───────────────────────────────────────────────
# Every in-scope CI job maps to a gate above (marker proof via GATE_LOG) or carries a waiver.
gate "workflow-preflight parity (CI jobs <-> local gates)" python3 scripts/workflow_preflight.py parity --gate-log "$GATE_LOG"

# java/'s gradle job is intentionally absent — see Makefile header.

ELAPSED=$(( $(date +%s) - START ))

echo ""
echo "════════════════════════════════════════"
if [ "${#FAILURES[@]}" -eq 0 ]; then
  echo "make check: PASS (${ELAPSED}s)"
  exit 0
fi

echo "make check: FAIL (${ELAPSED}s) — ${#FAILURES[@]} gate(s):"
for f in "${FAILURES[@]}"; do
  echo "  - $f"
done
exit 1
