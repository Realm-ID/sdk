#!/usr/bin/env bash
# Tests for release-check.sh — run by `make script-tests`, per the
# checker-tests rule (root CI-FAILURE-AUDIT / .scratch/preflight/SPEC.md):
# `scripts/todo-ranking-hygiene.py` shipped with a defect that read "file
# absent" as "item closed" and turned three consecutive pushes red on a
# finding that was not true. A new verdict-rendering script must fail as a
# broken checker, never silently pass as a clean one.
#
# This sources release-check.sh's functions (guarded not to run `main` when
# sourced) and exercises them against throwaway fixtures — never against this
# repo's real go/ts/java trees, so a test failure can never be confused with a
# real release finding.
#
# Usage: scripts/release-check.test.sh
# Exit 0 = all assertions passed, 1 = a test failed.

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FAILED=0
PASS=0

# shellcheck source=release-check.sh
source "$HERE/release-check.sh"
# release-check.sh sets `-e` for its OWN execution; sourcing it imports that
# into this shell too. This test script wants to keep running after an
# assertion fails (that is the whole point of collecting a PASS count), so
# turn errexit back off immediately — every rc is captured explicitly below.
set +e

assert_eq() {
  local desc="$1" want="$2" got="$3"
  if [ "$want" = "$got" ]; then
    PASS=$((PASS + 1))
  else
    echo "FAIL: $desc — want [$want] got [$got]"
    FAILED=1
  fi
}

assert_rc() {
  local desc="$1" want_rc="$2"; shift 2
  local rc=0
  # A SUBSHELL, deliberately: release-check.sh's checkers `exit` on failure
  # (correct for standalone use, where that IS the process exit code) rather
  # than `return` — sourcing the script for these tests means a bare `exit`
  # would otherwise kill this whole test runner instead of failing one case.
  ( "$@" ) >"$WORK/assert.out" 2>&1 || rc=$?
  if [ "$rc" = "$want_rc" ]; then
    PASS=$((PASS + 1))
  else
    echo "FAIL: $desc — want rc=$want_rc got rc=$rc"
    echo "  output: $(cat "$WORK/assert.out")"
    FAILED=1
  fi
}

## ── field readers ─────────────────────────────────────────────────────────────

# Fixtures live under the repo's own .scratch/, never /tmp (pruned, and shared
# by every process on the box), and ONE trap removes all of them.
SCRATCH="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/.scratch"
mkdir -p "$SCRATCH"
WORK=$(mktemp -d "$SCRATCH/release-check-test.XXXXXX")
trap 'rm -rf "$WORK"' EXIT

cat > "$WORK/realmid.go" <<'EOF'
package realmid

const Version = "1.2.3"
EOF
assert_eq "read_go_version reads the const" "1.2.3" "$(read_go_version "$WORK/realmid.go")"

cat > "$WORK/realmid-bad.go" <<'EOF'
package realmid

const Version = "1.2.3"
const Version = "9.9.9"
EOF
assert_rc "read_go_version dies on >1 declaration" 2 read_go_version "$WORK/realmid-bad.go"

cat > "$WORK/realmid-none.go" <<'EOF'
package realmid
EOF
assert_rc "read_go_version dies on 0 declarations" 2 read_go_version "$WORK/realmid-none.go"

cat > "$WORK/package.json" <<'EOF'
{
  "name": "@realm-id/sdk",
  "version": "0.51.0",
  "private": false
}
EOF
assert_eq "read_ts_version reads the top-level field" "0.51.0" "$(read_ts_version "$WORK/package.json")"

# Regression guard: a NESTED "version" (e.g. inside a dependency block) must
# never satisfy the top-level read — it is indented past the two-space anchor.
cat > "$WORK/package-nested.json" <<'EOF'
{
  "name": "x",
  "dependencies": {
    "version": "should-not-match"
  }
}
EOF
assert_rc "read_ts_version dies when no top-level version exists" 2 read_ts_version "$WORK/package-nested.json"

cat > "$WORK/build.gradle.kts" <<'EOF'
group = "dev.realmid"
version = "0.48.0"
EOF
assert_eq "read_java_version reads the declaration" "0.48.0" "$(read_java_version "$WORK/build.gradle.kts")"

## ── tag existence, against a throwaway git repo ────────────────────────────────

# Run from the pre-push hook, this shell inherits GIT_DIR/GIT_INDEX_FILE; a
# `git init` here would then re-initialise the HOOKED repo. Scrub them first.
unset $(git rev-parse --local-env-vars)
GITWORK="$WORK/git"
git -c init.defaultBranch=main init -q "$GITWORK"
git -C "$GITWORK" -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
git -C "$GITWORK" -c user.email=t@t -c user.name=t tag -a "go/v1.0.0" -m "go/v1.0.0"

REPO_ROOT="$GITWORK"
tag_exists_locally "go/v1.0.0"; got=$?
assert_eq "tag_exists_locally true (rc=0) for a tag that exists" "0" "$got"
tag_exists_locally "go/v9.9.9"; got=$?
assert_eq "tag_exists_locally false (rc!=0) for a tag that does not exist" "1" "$got"
rm -rf "$GITWORK"


## ── web, gsm, redis: fixtures, never this repo's own trees ─────────────────────

assert_out() {  # <desc> <needle>   — looks in the output of the last assert_rc
  if grep -qF -- "$2" "$WORK/assert.out"; then
    PASS=$((PASS + 1))
  else
    echo "FAIL: $1 — output lacks [$2]"
    echo "  output: $(cat "$WORK/assert.out")"
    FAILED=1
  fi
}

assert_out_lacks() {  # <desc> <needle>
  if grep -qF -- "$2" "$WORK/assert.out"; then
    echo "FAIL: $1 — output has [$2]"
    echo "  output: $(cat "$WORK/assert.out")"
    FAILED=1
  else
    PASS=$((PASS + 1))
  fi
}

FX="$WORK/fx"
mkfx() {  # rebuild the fixture: a repo with a web core package, a CHANGELOG and a recording go-addons.sh
  rm -rf "$FX"; mkdir -p "$FX/web/packages/core" "$FX/scripts"
  git -c init.defaultBranch=main init -q "$FX"
  printf '{\n  "name": "@realm-id/web",\n  "version": "0.16.0"\n}\n' > "$FX/web/packages/core/package.json"
  printf '# Changelog\n\n## `go/secrets/gsm/v9.9.9` — x\n\ntext\n' > "$FX/CHANGELOG.md"
  cp "$HERE/changelog-hygiene.sh" "$HERE/release-check.sh" "$FX/scripts/"
  printf '#!/usr/bin/env bash\necho "$*" >> "%s/ga.log"\nexit "${GA_RC:-0}"\n' "$FX" > "$FX/scripts/go-addons.sh"
  chmod +x "$FX/scripts/go-addons.sh"
  git -C "$FX" add -A
  git -C "$FX" -c user.email=t@t -c user.name=t commit -q -m init
  REPO_ROOT="$FX"
}
inFX() { ( cd "$FX" && "$@" ); }
fxtag() { git -C "$FX" -c user.email=t@t -c user.name=t tag -a "$1" -m "$1"; }

mkfx
assert_rc "check_web refuses a version that is not the package's" 1 inFX check_web 9.9.9
assert_out "check_web names the file, the version it has and the one asked for" \
  'web/packages/core/package.json declares version "0.16.0", not the requested 9.9.9'

fxtag web-v0.16.0
assert_rc "check_web refuses a web tag already claimed locally" 1 inFX check_web 0.16.0
assert_out "check_web says the tag exists" "web-v0.16.0 already exists"

RELEASE_CHECK_PUSHING_TAG=web-v0.16.0 assert_rc "check_web waives the tag being pushed" 1 inFX check_web 0.16.0
assert_out "the waiver covers the web form: the run got past the tag check to the origin probe" "could not reach origin to confirm web-v0.16.0"
assert_out_lacks "the waiver covers the web form" "web-v0.16.0 already exists"

mkfx
fxtag go/secrets/gsm/v9.9.9
assert_rc "check_addon refuses a gsm tag already claimed locally" 1 inFX check_addon gsm 9.9.9
assert_out "check_addon gsm says the tag exists" "go/secrets/gsm/v9.9.9 already exists"
fxtag go/secrets/redis/v9.9.9
assert_rc "check_addon refuses a redis tag already claimed locally" 1 inFX check_addon redis 9.9.9
assert_out "check_addon redis says the tag exists" "go/secrets/redis/v9.9.9 already exists"

mkfx
assert_rc "check_addon redis refuses a CHANGELOG with only a gsm heading" 1 inFX check_addon redis 9.9.9
assert_out "check_addon redis names the missing heading" 'no CHANGELOG.md heading names `go/secrets/redis/v9.9.9`'
assert_eq "no changelog entry: the published-core build is never reached" "no" "$([ -e "$FX/ga.log" ] && echo yes || echo no)"

assert_rc "check_addon gsm passes with its heading and a clean published build" 0 inFX check_addon gsm 9.9.9
assert_eq "check_addon gsm asks go-addons.sh published gsm, once" "published gsm" "$(cat "$FX/ga.log")"
rm -f "$FX/ga.log"
GA_RC=1 assert_rc "check_addon fails when the published-core build fails" 1 inFX check_addon gsm 9.9.9
GA_RC=2 assert_rc "check_addon propagates a CANNOT VERIFY (exit 2) from go-addons.sh unchanged" 2 inFX check_addon gsm 9.9.9

# the script as run: dispatch and usage
rm -f "$FX/ga.log"
assert_rc "release-check.sh gsm dispatches to the add-on checks" 0 inFX bash "$FX/scripts/release-check.sh" gsm 9.9.9
assert_eq "dispatch reached go-addons.sh published gsm" "published gsm" "$(cat "$FX/ga.log")"
assert_rc "release-check.sh web dispatches (version mismatch is a failure)" 1 inFX bash "$FX/scripts/release-check.sh" web 9.9.9
assert_out "web dispatch reaches the package check" "declares version"

# check_java: the quickstart's Gradle pin must name the release (red without the check: the old
# check_java passed with a stale page).
mkdir -p "$FX/java" "$FX/docs"
cp "$HERE/check_quickstart.py" "$FX/scripts/"
mkdir -p "$FX/ts/src"; printf 'export { createRealm } from "./realm.js";\n' > "$FX/ts/src/index.ts"
printf 'version = "9.9.8"\n' > "$FX/java/build.gradle.kts"
printf '# q\n\n```kotlin\ndependencies {\n    implementation("dev.realmid:sdk:0.0.1")\n}\n```\n\n```java\npublic class A {}\n```\n' > "$FX/docs/quickstart.md"
assert_rc "check_java refuses a quickstart that pins another version" 1 inFX check_java 9.9.8
assert_out "check_java names the stale pin" "differs from the released version 9.9.8"
printf '# q\n\n```kotlin\ndependencies {\n    implementation("dev.realmid:sdk:9.9.8")\n}\n```\n\n```java\npublic class A {}\n```\n' > "$FX/docs/quickstart.md"
assert_rc "check_java gets past the pin check with a current page (the fixture has no maven changelog, so it ends there)" 1 inFX check_java 9.9.8
assert_out "check_java reached the tag probe" "could not reach origin to confirm java-v9.9.8"
assert_out_lacks "check_java current page is not reported" "differs from the released version"

assert_rc "release-check.sh refuses an unknown language" 2 inFX bash "$FX/scripts/release-check.sh" python 1.0.0
assert_out "usage lists all six languages" '{go|ts|java|web|gsm|redis}'
assert_rc "release-check.sh refuses a missing version" 2 inFX bash "$FX/scripts/release-check.sh" web
assert_out "usage text on a missing version" '{go|ts|java|web|gsm|redis}'
rm -rf "$FX"
echo
echo "$PASS assertion(s) passed."
if [ "$FAILED" != "0" ]; then
  echo "release-check.test.sh: FAILED"
  exit 1
fi
echo "release-check.test.sh: PASS"
exit 0
