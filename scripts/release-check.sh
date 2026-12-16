#!/usr/bin/env bash
# release-check — assert the version/changelog/tag preconditions for a release
# BEFORE the tag exists, for whichever language is about to publish.
#
# THE FAULT THIS EXISTS FOR. Every one of this repo's release-time gates
# (verify-go-release.yml's const-vs-tag check, tag-hygiene.sh's annotated /
# go-immutable modes, changelog-hygiene.sh's npm/maven/go modes) runs AFTER a
# tag has been pushed. For ts/java that is merely late — the tag is still
# recoverable (delete + `git tag -a` re-cut) because nothing has published yet.
# For Go it is terminal: `go/v*` publishes by tag push ALONE, so by the time
# `verify-go-release.yml` runs, proxy.golang.org may already have served the
# tree, and the module hash sum.golang.org records for that version is fixed
# forever. `go/v0.58.0` is burned exactly this way (root TODO.md, DECISIONS.md
# 2026-07-05) — a later commit had to bump `const Version` to 0.58.1 rather
# than fix the released tag. This script runs the SAME assertions the tag-push
# gates would make, against the working tree, so the operator finds out before
# cutting the tag rather than after.
#
# ── Why the three languages are NOT one rule ──────────────────────────────────
#
# Go's tag IS the release: nothing can un-happen once proxy.golang.org has
# cached a version, so the ONLY safe remedy for a discovered problem is the
# next patch version. ts/java publish from a PUBLISH STEP that runs after the
# tag push (publish-npm.yml / publish-maven.yml), so a bad tag there is still
# fixable by deleting and re-cutting — this script treats a locally-existing
# ts-v*/java-v* tag as a hard stop for the SAME version anyway (Central and npm
# both reject a republish of an already-served version), but the reasoning is
# "don't waste the version number", not "the internet has already seen this".
#
# ── What each language checks ──────────────────────────────────────────────────
#
#   go    go/realmid.go's `const Version` must ALREADY read <version> (the
#         const bump belongs in the same PR as the code, never in a release
#         commit written after the fact — that ordering is what let
#         `go/v0.58.0` ship with a stale const to begin with). Then:
#           - changelog-hygiene.sh go       (entry exists for that version)
#           - tag-hygiene.sh unreleased-go  (defence in depth: go/ has not
#             drifted from whatever WAS most recently released)
#           - go/v<version> must not already exist as a tag, locally or (best
#             effort) on origin
#
#   ts    ts/package.json's version must already read <version>. Then:
#           - changelog-hygiene.sh npm   (covers ts/ + every web/packages/*,
#             which is what the real publish-npm.yml gate checks)
#           - ts-v<version> must not already exist as a tag
#
#   java  java/build.gradle.kts's version must already read <version>. Then:
#           - changelog-hygiene.sh maven
#           - java-v<version> must not already exist as a tag
#
# The remote tag probe is BEST EFFORT: this script has no "no network" contract
# (only the old `make check` did), but a release-check must still be usable offline,
# so a probe that cannot reach origin is a warning, never a failure — the local
# check is the one that matters and is already authoritative for "did I already
# cut this".
#
# Usage:   release-check.sh <go|ts|java|web|gsm|redis> <version>     e.g. release-check.sh go 0.58.1
# Exit 0 = clear to tag, 1 = a precondition failed, 2 = usage/environment error.
#
# Functions below are written to be sourced by scripts/release-check.test.sh
# without running main — guarded at the bottom by the BASH_SOURCE check.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

die_usage() {
  echo "usage: $0 {go|ts|java|web|gsm|redis} <version>" >&2
  exit 2
}

# read_field <file> <sed-pattern> <label> — extract exactly one value or die
# with a usage error. Shared shape with tag-hygiene.sh / changelog-hygiene.sh's
# "exactly one match or exit 2" rule: input this script cannot parse must never
# read as input that passed.
read_go_version() {
  local file="$1" n
  n=$(grep -c '^const Version = "' "$file" || true)
  if [ "$n" != "1" ]; then
    echo "::error::expected exactly 1 'const Version =' declaration in $file, found $n" >&2
    exit 2
  fi
  sed -n 's/^const Version = "\(.*\)"$/\1/p' "$file"
}

read_ts_version() {
  local file="$1" n
  n=$(grep -cE '^  "version": ' "$file" || true)
  if [ "$n" != "1" ]; then
    echo "::error::expected exactly 1 top-level \"version\" in $file, found $n" >&2
    exit 2
  fi
  sed -nE 's/^  "version": "?([^",]*)"?,?$/\1/p' "$file"
}

read_java_version() {
  local file="$1" n
  n=$(grep -cE '^version = "' "$file" || true)
  if [ "$n" != "1" ]; then
    echo "::error::expected exactly 1 'version = ' declaration in $file, found $n" >&2
    exit 2
  fi
  sed -nE 's/^version = "(.*)"$/\1/p' "$file"
}

# tag_exists_locally <tag> — 0 if the ref exists in this checkout.
tag_exists_locally() {
  git -C "$REPO_ROOT" rev-parse -q --verify "refs/tags/$1" >/dev/null 2>&1
}

# tag_claimed_locally <tag> — 0 if a local tag of this name is EVIDENCE OF A
# PRIOR RELEASE, rather than the tag this very push is carrying.
#
# This script was written as a PRE-FLIGHT (see the header: "BEFORE the tag
# exists"), where local existence unambiguously means the version is spent. On
# 2026-09-18 .githooks/pre-push began invoking it at PUSH time as well, and
# there the tag being pushed NECESSARILY exists locally — `git push origin
# go/v0.61.0` cannot be issued otherwise. The local check therefore refused
# every SDK tag push unconditionally, and no SDK tag has ever passed through
# that hook: go/v0.60.0, ts-v0.52.0 and java-v0.49.0 were all pushed at
# 2026-09-18T11:37, 36 minutes BEFORE the hook landed at 12:13. The gate was
# inert until it blocked the first real release (v0.126.0) that reached it.
#
# The waiver is scoped to the EXACT tag git named, never to "some tag exists":
# a stray local go/v0.59.0 while pushing go/v0.61.0 still refuses. At push time
# the re-point danger is carried by tag_exists_remotely, which is unchanged —
# and git itself refuses a non-fast-forward tag update without --force.
tag_claimed_locally() {
  local tag="$1"
  tag_exists_locally "$tag" || return 1
  [ "${RELEASE_CHECK_PUSHING_TAG:-}" = "$tag" ] && return 1
  return 0
}

# report_unclaimed <tag> — say what was actually established. Under the push
# waiver the tag DOES exist locally, so the pre-flight wording ("does not exist
# locally or on origin") would be a false statement in the release log, which
# is where someone later reconstructs what was checked.
report_unclaimed() {
  local tag="$1"
  if [ "${RELEASE_CHECK_PUSHING_TAG:-}" = "$tag" ]; then
    echo "OK — $tag is unclaimed on origin (the local tag is the one being pushed)."
  else
    echo "OK — $tag does not exist locally or on origin."
  fi
}

# tag_exists_remotely <tag> — best-effort. Prints one of: yes / no / unknown.
# `unknown` (no network, no `origin`, or the remote timed out) is deliberately
# NOT a failure — this script has no no-network contract, unlike the pre-push gate.
tag_exists_remotely() {
  local tag="$1" out
  if ! git -C "$REPO_ROOT" remote get-url origin >/dev/null 2>&1; then
    echo unknown; return
  fi
  if out=$(git -C "$REPO_ROOT" ls-remote --tags --exit-code origin "refs/tags/$tag" 2>/dev/null); then
    [ -n "$out" ] && echo yes || echo no
  else
    local rc=$?
    # `ls-remote --exit-code` returns 2 for "ref not found" — that IS a known
    # answer (no), not an unreachable remote. Anything else is genuinely
    # unknown (network down, auth, timeout).
    if [ "$rc" = "2" ]; then echo no; else echo unknown; fi
  fi
}

check_go() {
  local version="$1" const tag remote
  const=$(read_go_version "$REPO_ROOT/go/realmid.go")
  if [ "$const" != "$version" ]; then
    echo "::error::go/realmid.go declares Version=\"$const\", not the requested $version — bump the const in the same change that will be tagged, before cutting go/v$version" >&2
    exit 1
  fi
  echo "OK — go/realmid.go already declares Version=\"$version\"."

  tag="go/v$version"
  if tag_claimed_locally "$tag"; then
    echo "::error::$tag already exists locally. The Go module publishes by tag push alone and proxy.golang.org may already have served it — re-pointing it breaks every downstream go.sum (2026-07-05 incident). Ship the NEXT PATCH VERSION instead." >&2
    exit 1
  fi
  remote=$(tag_exists_remotely "$tag")
  case "$remote" in
    yes) echo "::error::$tag already exists on origin (immutable once proxy.golang.org has cached it). Ship the NEXT PATCH VERSION instead." >&2; exit 1 ;;
    no)  report_unclaimed "$tag" ;;
    unknown) echo "WARNING — could not reach origin to confirm $tag is unclaimed there; local check passed." ;;
  esac

  "$REPO_ROOT/scripts/changelog-hygiene.sh" go
  "$REPO_ROOT/scripts/tag-hygiene.sh" unreleased-go
}

check_ts() {
  local version="$1" have tag remote
  have=$(read_ts_version "$REPO_ROOT/ts/package.json")
  if [ "$have" != "$version" ]; then
    echo "::error::ts/package.json declares version \"$have\", not the requested $version — bump it before cutting ts-v$version" >&2
    exit 1
  fi
  echo "OK — ts/package.json already declares version $version."

  tag="ts-v$version"
  if tag_claimed_locally "$tag"; then
    echo "::error::$tag already exists locally. npm rejects a republish of an already-served version, so this version number is spent — bump and retry." >&2
    exit 1
  fi
  remote=$(tag_exists_remotely "$tag")
  case "$remote" in
    yes) echo "::error::$tag already exists on origin. Delete + re-cut is possible ONLY if publish-npm.yml has not yet run for it; if it already published, bump the version instead." >&2; exit 1 ;;
    no)  report_unclaimed "$tag" ;;
    unknown) echo "WARNING — could not reach origin to confirm $tag is unclaimed there; local check passed." ;;
  esac

  "$REPO_ROOT/scripts/changelog-hygiene.sh" npm
}

check_java() {
  local version="$1" have tag remote
  have=$(read_java_version "$REPO_ROOT/java/build.gradle.kts")
  if [ "$have" != "$version" ]; then
    echo "::error::java/build.gradle.kts declares version \"$have\", not the requested $version — bump it before cutting java-v$version" >&2
    exit 1
  fi
  echo "OK — java/build.gradle.kts already declares version $version."

  # The quickstart pins this release in its Gradle block; a forgotten page is caught here, before the tag.
  # Needs no toolchain: --list reads the page and the build file only.
  if ! python3 "$REPO_ROOT/scripts/check_quickstart.py" --lang java --list; then
    echo "::error::docs/quickstart.md does not pin dev.realmid:sdk:$version — update the Gradle block before cutting java-v$version" >&2
    exit 1
  fi

  tag="java-v$version"
  if tag_claimed_locally "$tag"; then
    echo "::error::$tag already exists locally. Maven Central rejects a republish of an already-served version, so this version number is spent — bump and retry." >&2
    exit 1
  fi
  remote=$(tag_exists_remotely "$tag")
  case "$remote" in
    yes) echo "::error::$tag already exists on origin. Delete + re-cut is possible ONLY if publish-maven.yml has not yet run for it; if it already published, bump the version instead." >&2; exit 1 ;;
    no)  report_unclaimed "$tag" ;;
    unknown) echo "WARNING — could not reach origin to confirm $tag is unclaimed there; local check passed." ;;
  esac

  "$REPO_ROOT/scripts/changelog-hygiene.sh" maven
}

check_web() {
  local version="$1" have tag remote
  have=$(read_ts_version "$REPO_ROOT/web/packages/core/package.json")
  if [ "$have" != "$version" ]; then
    echo "::error::web/packages/core/package.json declares version \"$have\", not the requested $version — bump it before cutting web-v$version" >&2
    exit 1
  fi
  echo "OK — web/packages/core/package.json already declares version $version."

  tag="web-v$version"
  if tag_claimed_locally "$tag"; then
    echo "::error::$tag already exists locally. npm rejects a republish of an already-served version, so this version number is spent — bump and retry." >&2
    exit 1
  fi
  remote=$(tag_exists_remotely "$tag")
  case "$remote" in
    yes) echo "::error::$tag already exists on origin. Delete + re-cut is possible ONLY if publish-npm.yml has not yet run for it; if it already published, bump the version instead." >&2; exit 1 ;;
    no)  report_unclaimed "$tag" ;;
    unknown) echo "WARNING — could not reach origin to confirm $tag is unclaimed there; local check passed." ;;
  esac

  "$REPO_ROOT/scripts/changelog-hygiene.sh" npm
}

# check_addon <gsm|redis> <version> — the add-ons carry no version constant, so the tag, the
# changelog heading and a build against the PUBLISHED core are all there is to check.
check_addon() {
  local name="$1" version="$2" tag remote
  tag="go/secrets/$name/v$version"
  if tag_claimed_locally "$tag"; then
    echo "::error::$tag already exists locally. The Go module publishes by tag push alone and proxy.golang.org may already have served it. Ship the NEXT PATCH VERSION instead." >&2
    exit 1
  fi
  remote=$(tag_exists_remotely "$tag")
  case "$remote" in
    yes) echo "::error::$tag already exists on origin (immutable once proxy.golang.org has cached it). Ship the NEXT PATCH VERSION instead." >&2; exit 1 ;;
    no)  report_unclaimed "$tag" ;;
    unknown) echo "WARNING — could not reach origin to confirm $tag is unclaimed there; local check passed." ;;
  esac

  "$REPO_ROOT/scripts/changelog-hygiene.sh" go-addon "$name" "$version" || exit $?
  "$REPO_ROOT/scripts/go-addons.sh" published "$name" || exit $?
}

main() {
  [ $# -eq 2 ] || die_usage
  case "$1" in
    go)   check_go "$2" ;;
    ts)   check_ts "$2" ;;
    java) check_java "$2" ;;
    web)  check_web "$2" ;;
    gsm|redis) check_addon "$1" "$2" ;;
    *)    die_usage ;;
  esac
}

if [ "${BASH_SOURCE[0]}" = "${0}" ]; then
  main "$@"
fi
