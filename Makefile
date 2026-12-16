# Realm-ID/sdk: one definition per check, a make target.
#
# The pre-push hook runs `make prepush` (PREPUSH_CHECKS, then LOCAL_CHECKS); .github/workflows/ci.yml
# runs every PREPUSH_CHECKS and CI_ONLY_CHECKS entry as `make <target>`. scripts/test_ci_gate.py fails
# when the two lists and the workflow disagree. See DECISIONS.md for why.
#
# PREPUSH_CHECKS: fast, no suites. LOCAL_CHECKS: need this laptop (the secret scan reads the pushed
# commits, contract-parity reads the issuer repo beside this one, tag-gate asks GitHub). CI_ONLY_CHECKS:
# the suites, run in GitHub CI and never by the hook.
PREPUSH_CHECKS := gofmt vet go-unreleased taxonomy changelog-order changelog-go-tagged doc-claims plugin-references todo-hygiene claude-md pinned-actions idtoken-guard workflow-lint workflow-parity
LOCAL_CHECKS   := secrets contract-parity tag-gate
CI_ONLY_CHECKS := build-go test-go dudect-go test-go-addons build-go-examples quickstart-go test-ts quickstart-ts build-ts-examples dudect-ts test-web test-java quickstart-java build-java-examples dudect-java test-mcp script-tests gate-tests secrets-selftest needs-green
CHECKS         := $(PREPUSH_CHECKS) $(CI_ONLY_CHECKS)
# A tag-only push skips contract-parity: it reads the working tree, not the tagged commit.
TAG_PUSH_CHECKS := $(filter-out contract-parity,$(LOCAL_CHECKS))
REPO_SLUG      := Realm-ID/sdk

SHELL := /bin/bash
.DEFAULT_GOAL := help

.PHONY: help prepush check release-check install-hooks tools-gitleaks mcp-test mcp-dev quickstart-all follow-quickstart $(CHECKS) $(LOCAL_CHECKS)

help:
	@echo "Realm-ID/sdk targets:"
	@echo "  prepush        what the pre-push hook runs: $(PREPUSH_CHECKS) $(LOCAL_CHECKS)."
	@echo "                 By hand: make prepush PUSH_TAG_COUNT=0"
	@echo "  <check>        any one of: $(CHECKS)"
	@echo "                 (the suites run in GitHub CI; the same target name reproduces one job)"
	@echo "  release-check  LANGUAGE={go|ts|java|web|gsm|redis} VERSION=x.y.z, the pre-tag gate"
	@echo "  install-hooks  git config core.hooksPath .githooks"
	@echo "  mcp-test / mcp-dev   docs MCP server tests / local dev, inside node:22 (Docker)"

# The hook exports PUSH_KIND (branch or tag), PUSH_TAG_COUNT, PUSH_RANGES_FILE and PUSH_TAGS_FILE.
# A tag-only push skips the lint checks: the green CI run on the tagged commit covers them.
prepush:
	@if [ "$$(git config core.hooksPath 2>/dev/null)" != ".githooks" ]; then \
	  echo "prepush: warning: pre-push hook not installed; run 'make install-hooks'"; fi
	@case "$${PUSH_KIND:-branch}" in \
	  branch) list="$(PREPUSH_CHECKS) $(LOCAL_CHECKS)" ;; \
	  tag) list="$(TAG_PUSH_CHECKS)"; \
	    echo "prepush: tag-only push: lint checks skipped, the green CI run on the tagged commit covers them"; \
	    echo "prepush: tag-only push: contract-parity skipped, it reads the working tree, not the tagged commit" ;; \
	  *) echo "prepush: PUSH_KIND must be branch or tag, got '$$PUSH_KIND'"; exit 2 ;; \
	esac; \
	total=$$(set -- $$list; echo $$#); \
	start=$$(date +%s); n=0; for t in $$list; do \
	  echo "== prepush: $$t"; \
	  make --no-print-directory $$t || { echo "prepush: FAILED at target '$$t' ($$n of $$total checks passed before it)"; exit 1; }; \
	  n=$$((n+1)); \
	done; echo "prepush: OK, $$n of $$total checks ran and passed, $$(( $$(date +%s) - start ))s"

check:
	@echo 'make check is retired: the hook runs `make prepush`; the suites run in GitHub CI. By hand: `make prepush PUSH_TAG_COUNT=0`' >&2; exit 2

# gofmt -l derives the file list from the tree (go/secrets included), so a drifted file nobody
# named is found. Printed before failing so the log names the files, not the count.
gofmt:
	@cd go && unformatted=$$(gofmt -l .) || exit 1; \
	if [ -n "$$unformatted" ]; then echo "$$unformatted"; gofmt -d .; exit 1; fi

vet:
	cd go && go vet ./...

go-unreleased:
	./scripts/tag-hygiene.sh unreleased-go

taxonomy:
	python3 scripts/taxonomy-parity.py

changelog-order:
	./scripts/changelog-hygiene.sh order

changelog-go-tagged:
	./scripts/changelog-hygiene.sh go-tagged

doc-claims:
	python3 scripts/check-doc-claims.py

plugin-references:
	python3 claude-plugin/scripts/sync-references.py --check

todo-hygiene:
	python3 scripts/todo_hygiene.py

claude-md:
	python3 scripts/claude_md_hygiene.py

pinned-actions:
	./scripts/workflow-hygiene.sh

idtoken-guard:
	python3 scripts/workflow-idtoken-guard.py

# Fleet workflow-preflight (.workflow-preflight.json): actionlint + shellcheck at the pinned versions
# with a canary and the SHA-pin check; parity proves every CI job is mapped to a step this gate runs.
workflow-lint:
	python3 scripts/workflow_preflight.py lint

workflow-parity:
	python3 scripts/workflow_preflight.py parity
	python3 scripts/workflow_preflight.py caches

# Scans the commits being pushed (PUSH_RANGES_FILE); fails closed when gitleaks is missing.
secrets: tools-gitleaks
	python3 scripts/check_secrets.py --root .

tools-gitleaks:
	python3 scripts/check_secrets.py --install

secrets-selftest:
	python3 scripts/test_check_secrets.py

# Needs the issuer repo beside this one (../issuer/docs/swagger.yaml); a missing spec is a failure.
contract-parity:
	python3 scripts/contract-parity.py

build-go:
	cd go && go build ./...

test-go:
	cd go && go test ./...

dudect-go:
	cd go && go test -tags dudect -run Dudect -count=1 -timeout 8m ./...

test-go-addons:
	./scripts/go-addons.sh test

build-go-examples:
	./scripts/go-addons.sh examples

test-ts:
	cd ts && npm ci
	cd ts && npm run typecheck
	cd ts && npm test

# The quickstart's code blocks, compiled against this repo's source (scripts/check_quickstart.py).
# Each language runs in its own CI job, next to the toolchain it needs; quickstart-all runs the three.
# quickstart-ts needs ts/node_modules (make test-ts, or cd ts && npm ci). By hand, in a container: set
# QUICKSTART_<TS|JAVA>_PREFIX, see the script's header.
quickstart-go:
	python3 scripts/check_quickstart.py --lang go

quickstart-ts:
	python3 scripts/check_quickstart.py --lang ts

quickstart-java:
	python3 scripts/check_quickstart.py --lang java

quickstart-all:
	python3 scripts/check_quickstart.py

# RUN the page, not just compile it: its own commands, in order, in an empty container, against the PUBLISHED
# packages (npm, Go proxy, Maven Central), then /health must answer 200 and /me 401. Needs docker and the
# network; not a CI check and not in the hook. Run it before a release that touches docs/quickstart.md, and
# after any release (the published packages are what a newcomer gets). LANG_=ts|go|java narrows it.
follow-quickstart:
	python3 scripts/follow_quickstart.py $(if $(LANG_),--lang $(LANG_),)

# The example apps compile against the SDK in this tree (the Go ones: build-go-examples). The ts example
# resolves @realm-id/sdk to ../.. (its dist), so ts is built first.
build-ts-examples:
	cd ts && npm ci
	cd ts && npm run build
	cd ts/examples/express-app && npm install --no-package-lock --no-audit --no-fund --ignore-scripts
	cd ts/examples/express-app && npx tsc --noEmit -p .

# The java example is an included build of ../.., so a signature change in the SDK breaks it here.
build-java-examples:
	cd java && ./gradlew -p examples/server compileJava --no-daemon

# The CPU line is how a timing verdict is read.
dudect-ts:
	@lscpu 2>/dev/null | grep -E 'Model name|Vendor ID' || true
	cd ts && npm run dudect

# web builds against ts/dist, so ts is built first; the web workspace build precedes typecheck.
test-web:
	cd ts && npm ci
	cd ts && npm run build
	cd web && npm ci
	cd web && npm run build -w @realm-id/web
	cd web && npm run typecheck
	cd web && npm test

test-java:
	cd java && ./gradlew test --no-daemon

dudect-java:
	@lscpu 2>/dev/null | grep -E 'Model name|Vendor ID' || true
	cd java && ./gradlew dudect --no-daemon

test-mcp:
	cd mcp && npm ci
	cd mcp && npm test

# This repo's checker-script tests: a broken checker must fail as a broken checker, never as a
# false finding.
script-tests:
	python3 scripts/test_workflow_preflight.py
	python3 scripts/test_command_calls.py
	python3 scripts/test_hookaudit.py
	python3 scripts/test_todo_hygiene.py
	python3 scripts/test_check_quickstart.py
	python3 scripts/claude_md_hygiene.py --self-test
	./scripts/workflow-hygiene.sh --self-test
	python3 scripts/workflow-idtoken-guard.py --self-test
	./scripts/changelog-hygiene.sh --self-test
	python3 scripts/contract-parity.test.py
	bash scripts/git-env-leak.test.sh
	bash scripts/release-check.test.sh
	bash scripts/tag-hygiene.test.sh

# The gate's own tests: lists, ci.yml shape, the pre-push hook, the tag gate.
gate-tests:
	python3 scripts/test_ci_gate.py
	python3 scripts/test_pre_push_hook.py
	python3 scripts/test_go_addons.py
	python3 scripts/test_tag_gate.py
	python3 scripts/test_require_green.py
	bash scripts/pre-push.test.sh

needs-green:
	python3 scripts/check_needs_green.py

# Release tags only (PUSH_TAG_COUNT and PUSH_TAGS_FILE come from the hook; by hand, with no tag to
# check: make tag-gate PUSH_TAG_COUNT=0). Each tag must be annotated, pass `make release-check` on
# its own commit, and have a green ci.yml run on GitHub.
tag-gate:
	python3 scripts/tag_gate.py --root . --repo $(REPO_SLUG)

# Pre-tag gate for one language, runnable before the tag exists. The variable is LANGUAGE, never
# LANG: LANG is the shell's locale and would be read as a language when none is given.
release-check:
	@if [ -z "$(LANGUAGE)" ] || [ -z "$(VERSION)" ]; then \
		echo "usage: make release-check LANGUAGE={go|ts|java|web|gsm|redis} VERSION=x.y.z" >&2; \
		exit 2; \
	fi
	@bash scripts/release-check.sh "$(LANGUAGE)" "$(VERSION)"

install-hooks:
	git config core.hooksPath .githooks
	@echo "core.hooksPath -> .githooks (pre-push now runs 'make prepush')"

# ── mcp (docs MCP server, Cloudflare Worker) ─────────────────────────────────
#
# The worker needs Node 22 (wrangler 4.x); the laptop has Node 20 and services run in Docker, never
# on the host. Both targets run inside `node:22` with `--rm --init`, publish NO host port, and put
# mcp/node_modules in a NAMED VOLUME so the linux binaries (esbuild, workerd) never overwrite the
# host's darwin ones. The repo is mounted whole because build-index reads docs/ and the git commit.
# Deploying is NEVER local: only .github/workflows/deploy-mcp.yml deploys.

MCP_NODE_IMAGE := node:22
MCP_DOCKER := docker run --rm --init -v "$(CURDIR)":/repo -v realmid-mcp-node-modules:/repo/mcp/node_modules -w /repo/mcp \
	-e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0=/repo

mcp-test:
	$(MCP_DOCKER) $(MCP_NODE_IMAGE) bash -c 'set -euo pipefail; npm ci; npm test'

# Container-only dev run: wrangler dev listens inside the container (no host port, no Traefik route).
# Reach it from a second terminal: docker exec realmid-mcp-dev curl -s localhost:8787/
mcp-dev:
	$(MCP_DOCKER) --name realmid-mcp-dev $(MCP_NODE_IMAGE) bash -c 'set -euo pipefail; npm ci; node scripts/build-index.mjs; npx wrangler dev --ip 0.0.0.0 --port 8787'
