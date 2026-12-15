#!/usr/bin/env bash
# Changelog hygiene — a version may not publish without its own entry.
#
# THE FAULT THIS EXISTS FOR: nothing failed when a release skipped its
# changelog, so three packages lost history independently and nobody noticed
# until someone went looking:
#
#   @realm-id/sdk (ts)     0.29.0–0.35.0 missing — seven releases, found 2026-08-06
#   @realm-id/web-admin    0.8.13–0.8.17 missing — found 2026-08-03; their ONLY
#                          record was a prose paragraph in a DIFFERENT repo's
#                          vendoring README
#   dev.realmid:sdk (java) java-v0.34.0 missing
#
# Three packages, one mechanism. Backfilling the entries fixes none of it — the
# next release skips again — which is why this gate landed before the backfills.
#
# Writing it then found the same fault one degree worse: `@realm-id/web`,
# `@realm-id/web-react` and `@realm-id/web-bff-realmid` had no CHANGELOG.md AT
# ALL, across fourteen published versions between them. A missing file reads as
# "this package doesn't keep one" and so never looks wrong; a missing entry at
# least leaves a hole between two version numbers. Seeded 2026-08-24.
#
# ── Design notes ──────────────────────────────────────────────────────────────
#
# SUBJECTS ARE DERIVED, NEVER LISTED. `npm` mode globs `web/packages/*` and adds
# `ts`; a package added tomorrow is covered the day it exists. This workspace has
# been burned repeatedly by guards whose subject list was hand-maintained (root
# TODO.md § the 2026-08-02 sweep), so the list is the filesystem's.
#
# IT REFUSES TO INSPECT NOTHING. Zero subjects is a hard error, not a pass — the
# failure mode of a derived list is that the derivation silently stops matching,
# and "checked 0 packages, all fine" is how that reports.
#
# IT REFUSES TO SWALLOW UNPARSEABLE INPUT. A package.json with no top-level
# version, or two, exits 2 rather than skipping the package. A gate that treats
# input it cannot read as input that passed is worse than no gate (root TODO.md
# § the swagger guard that `continue`d on a decode error).
#
# THE VERSION MUST BE A WHOLE TOKEN. `0.4.5` must not be satisfied by a heading
# for `0.4.50`, and `0.3.6` must not be satisfied by `10.3.6` — hence the
# non-[0-9.] boundary on both sides. It deliberately does NOT pin the heading's
# shape beyond that: `## 0.37.0 — …` (ts), `## 0.8.19` (web-admin),
# `## Unreleased (0.46.0) — …` (ts/java pre-release) and `## java-v0.35.0`
# (java) are all live conventions and all correct.
#
# THE VERSION MUST BE THE HEADING'S OWN SUBJECT, and that is not the same
# requirement as "the version appears in the heading". Until 2026-09-01 the
# rule accepted the version ANYWHERE in the heading (any whitespace- or
# `(`-preceded occurrence), so
#
#     ## v0.10.0 — bump the web SDK to 0.9.0
#
# satisfied `has_entry … 0.9.0` — the PREVIOUS release's version, merely
# mentioned in prose describing what v0.10.0 did. A dependency/peer bump
# naming a version is one of the single most likely things to appear in a
# changelog heading's prose, so this was not a remote corner. The version must
# now be either (a) the FIRST token in the heading, optionally behind a
# `java-v`/`ts-v`/`v` prefix — `## 0.50.0 — …`, `## java-v0.42.0 — …`,
# `## 0.8.19` (bare) — or (b) parenthesized immediately after `Unreleased`,
# the pre-release convention this repo has actually used
# (`## Unreleased (0.46.0) — …`, later renamed to `## 0.46.0 — …` at release).
# Anywhere else in the heading — including right after a dash, which is
# exactly where a prose mention of a sibling package's version lives in this
# monorepo's headings — no longer counts. This still rejects `@^0.5.0`,
# `web@0.5.0` and `>=0.5.0`, because none of them is the heading's subject.
#
# ORDERING. Every mode runs BEFORE its publish step, where the remedy is simply
# "write the entry" — except `go`, which cannot: that module publishes by tag
# push alone, so this runs after the fact. The remedy there is still to write the
# entry (prose is not immutable the way a module hash is), which is why a
# permanently-red gate is not the hazard it would be for the version const.
#
# Usage:
#   changelog-hygiene.sh npm      # ts/ + every non-private web/packages/*
#   changelog-hygiene.sh maven    # java/
#   changelog-hygiene.sh go       # go/, recorded in the monorepo CHANGELOG.md
#   changelog-hygiene.sh order    # every per-package changelog is in descending order
#
# Exit 0 = pass, 1 = a release has no entry, 2 = usage/parse/environment error.

set -euo pipefail

SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"

# Emit to stdout and, under Actions, to the job summary. Same shape as
# tag-hygiene.sh, so a red publish job reads as one document.
say() {
  printf '%s\n' "$*"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then printf '%s\n' "$*" >> "$GITHUB_STEP_SUMMARY"; fi
}

FAILED=0

# Read exactly one top-level "<key>": "<value>" out of a package.json. Top-level
# fields sit at two-space indent, so this cannot be satisfied by a nested
# dependency's version. Anything other than exactly one match is fatal.
json_field() {
  local file="$1" key="$2" n
  n=$(grep -cE "^  \"$key\": " "$file" || true)
  if [ "$n" != "1" ]; then
    echo "::error::$file: expected exactly 1 top-level \"$key\", found $n" >&2
    exit 2
  fi
  sed -nE "s/^  \"$key\": \"?([^\",]*)\"?,?$/\1/p" "$file"
}

# fenced_headings <file> — `line:text` for every `^## ` heading OUTSIDE a
# ``` fenced code block, same shape as `grep -n '^## '`. Without this, a
# changelog that ever quotes a `## ` line inside a fence (this repo's own
# CHANGELOG.md documents its own heading grammar in prose — see the "Write the
# heading from `git tag`" entry) reads that quoted line as a second real
# heading.
fenced_headings() {
  awk '
    /^```/ { infence = !infence; next }
    !infence && /^## / { print NR ":" $0 }
  ' "$1"
}

# The whole rule, in one place: does <changelog> carry a `## ` heading whose
# OWN SUBJECT is <version>, with at least one line of content beneath it
# before the next heading? Sets HEADING_LINE as a side channel for callers
# that want to report where.
has_entry() {
  local changelog="$1" version="$2" escaped heading_line next_line body_nonblank
  escaped=$(printf '%s' "$version" | sed 's/\./\\./g')
  heading_line=$(fenced_headings "$changelog" \
    | grep -E ":## ((java-v|ts-v|v)?${escaped}([^0-9.]|\$)|Unreleased \(${escaped}([^0-9.]))" \
    | head -1 | cut -d: -f1 || true)
  HEADING_LINE="$heading_line"
  [ -n "$heading_line" ] || return 1

  # A heading naming the version is not an entry — the version's OWN changes
  # must be written under it, not merely a heading with nothing beneath it
  # before the next one. A bare rename (e.g. `## Unreleased` retitled to
  # `## 0.9.0` with no further edit) must not pass.
  # NO `exit` in this awk, deliberately. `exit` closes the pipe while
  # fenced_headings is still scanning, the writer takes SIGPIPE, and `pipefail`
  # turns that into rc=141 -- which killed the v0.120.0 promotion. It is
  # platform-dependent: it passes on macOS and dies on Linux, so it cannot be
  # caught by running this script locally. Read the whole stream instead.
  next_line=$(fenced_headings "$changelog" | awk -F: -v start="$heading_line" '$1>start && !f {print $1; f=1}')
  if [ -z "$next_line" ]; then
    body_nonblank=$(awk -v start="$heading_line" 'NR>start && NF{c++} END{print c+0}' "$changelog")
  else
    body_nonblank=$(awk -v start="$heading_line" -v end="$next_line" 'NR>start && NR<end && NF{c++} END{print c+0}' "$changelog")
  fi
  HEADING_EMPTY=0
  [ "${body_nonblank:-0}" != "0" ] || { HEADING_EMPTY=1; return 1; }
  return 0
}

report() {
  local label="$1" version="$2" changelog="$3"
  if [ ! -f "$changelog" ]; then
    say "- ❌ **\`$label\` \`$version\`** — \`$changelog\` does not exist."
    echo "::error::$label: $changelog does not exist; every published package keeps a changelog" >&2
    FAILED=1
    return
  fi
  if has_entry "$changelog" "$version"; then
    say "- ✅ \`$label\` \`$version\` — entry present in \`$changelog\` (\`$changelog:$HEADING_LINE\`)."
  elif [ "${HEADING_EMPTY:-0}" = "1" ]; then
    say "- ❌ **\`$label\` \`$version\`** — \`$changelog:$HEADING_LINE\` names \`$version\` but has NO"
    say "  content beneath it before the next heading. A heading that names a"
    say "  version is not an entry for it; describe what shipped."
    echo "::error file=$changelog,line=$HEADING_LINE::$label $version's heading has no body — a heading is not an entry" >&2
    FAILED=1
  else
    say "- ❌ **\`$label\` \`$version\`** — no \`## $version\` heading in \`$changelog\`."
    echo "::error::$label $version has no entry in $changelog" >&2
    FAILED=1
  fi
}

check_npm() {
  local dirs=() d name version private count=0
  # DERIVED, not listed. ts/ is the standalone package; the rest are workspaces.
  [ -f ts/package.json ] && dirs+=(ts)
  for d in web/packages/*/; do
    [ -f "${d}package.json" ] && dirs+=("${d%/}")
  done

  # BEFORE the loop, not after: under `set -u` an empty array makes
  # `for d in "${dirs[@]}"` abort with "unbound variable" — exit 1, no
  # diagnosis — so a post-loop count check is unreachable in exactly the case
  # it exists for. Found by mutating the derivation to return nothing.
  if [ "${#dirs[@]}" -eq 0 ]; then
    echo "::error::changelog-hygiene npm found no ts/ or web/packages/*/package.json at all — run it from the sdk repo root; the derivation is broken, not clean" >&2
    exit 2
  fi

  say "## Changelog hygiene — npm"
  say ""
  for d in "${dirs[@]}"; do
    private=$(grep -cE '^  "private": true' "$d/package.json" || true)
    if [ "$private" != "0" ]; then
      say "- ⏭️  \`$d\` is private — not published, not checked."
      continue
    fi
    name=$(json_field "$d/package.json" name)
    version=$(json_field "$d/package.json" version)
    report "$name" "$version" "$d/CHANGELOG.md"
    count=$((count + 1))
  done

  # The second half of the same rule: the directories exist but every one of
  # them is private, so nothing was actually checked.
  if [ "$count" = "0" ]; then
    echo "::error::changelog-hygiene npm inspected 0 publishable packages — the ts/ + web/packages/* derivation is broken, not clean" >&2
    exit 2
  fi
  say ""
  say "Checked $count publishable npm package(s)."
}

check_maven() {
  local version n
  n=$(grep -cE '^version = "' java/build.gradle.kts || true)
  if [ "$n" != "1" ]; then
    echo "::error::expected exactly 1 'version = ' declaration in java/build.gradle.kts, found $n" >&2
    exit 2
  fi
  version=$(sed -nE 's/^version = "(.*)"$/\1/p' java/build.gradle.kts)
  say "## Changelog hygiene — Maven Central"
  say ""
  # java/CHANGELOG.md heads its entries `## java-v0.35.0`; the token boundary
  # accepts that and `## 0.35.0` alike.
  report "dev.realmid:sdk" "$version" java/CHANGELOG.md
}

check_go() {
  local version n
  n=$(grep -c '^const Version = "' go/realmid.go || true)
  if [ "$n" != "1" ]; then
    echo "::error::expected exactly 1 'const Version =' declaration in go/realmid.go, found $n" >&2
    exit 2
  fi
  version=$(sed -n 's/^const Version = "\(.*\)"$/\1/p' go/realmid.go)
  say "## Changelog hygiene — Go module"
  say ""
  # go/ has no changelog of its own by design: its releases are recorded in the
  # monorepo CHANGELOG, whose headings name each language and version
  # (`… — go \`0.45.0\` · ts \`0.37.0\` …`). So the subject here is that file and
  # the match must name GO's version, not merely the number.
  if grep -qE "^## .*go \`${version//./\\.}\`" CHANGELOG.md; then
    say "- ✅ \`github.com/Realm-ID/sdk/go\` \`$version\` — entry present in \`CHANGELOG.md\`."
  else
    say "- ❌ **\`github.com/Realm-ID/sdk/go\` \`$version\`** — no monorepo \`CHANGELOG.md\` heading names \`go \\\`$version\\\`\`."
    say ""
    say "The Go module publishes by tag push, so this ran AFTER the release. The"
    say "remedy is to write the entry — never to re-point the tag."
    echo "::error::go $version has no entry in CHANGELOG.md" >&2
    FAILED=1
  fi
}

# go-addon <gsm|redis> <version>: a `## ` heading outside a code fence names `go/secrets/<a>/v<version>`
# with the backticks, which also makes the version match as a whole token.
check_go_addon() {
  local name="$1" version="$2"
  say "## Changelog hygiene — Go add-on module"
  say ""
  if fenced_headings CHANGELOG.md | grep -qF -- "\`go/secrets/$name/v$version\`"; then
    say "- ✅ \`go/secrets/$name/v$version\` — entry present in \`CHANGELOG.md\`."
  else
    say "- ❌ **\`go/secrets/$name/v$version\`** — no CHANGELOG.md heading names it."
    echo "::error::no CHANGELOG.md heading names \`go/secrets/$name/v$version\`" >&2
    FAILED=1
  fi
}

# go-tag <tag>: the Go release tag forms, routed to the check that fits.
check_go_tag() {
  local tag="$1"
  case "$tag" in
    go/secrets/gsm/v*)   check_go_addon gsm "${tag#go/secrets/gsm/v}" ;;
    go/secrets/redis/v*) check_go_addon redis "${tag#go/secrets/redis/v}" ;;
    go/secrets/*) echo "unsupported Go release tag: $tag" >&2; exit 2 ;;
    go/v*) check_go ;;
    *) echo "unsupported Go release tag: $tag" >&2; exit 2 ;;
  esac
}

# ── order mode ────────────────────────────────────────────────────────────────
#
# THE FAULT THIS EXISTS FOR, and it is the SAME fault as the modes above wearing
# a different hat. `ts/CHANGELOG.md`'s `0.36.0` (2026-08-06) sat between `0.29.0`
# and `0.28.0`, six releases out of descending order — found 2026-08-25 by hand,
# while verifying the backfill of the seven entries this script's header names.
#
# A reader scanning a descending changelog stops at the first heading below the
# version they want. So a heading in the wrong place is invisible in exactly the
# way a MISSING heading is — present and unreachable reads the same as absent —
# and the modes above cannot see it: they ask whether the version being
# published has a heading, which says nothing about the order of the ones
# beneath it. That is also why the backfill itself could only be spot-checked by
# `grep`.
#
# THE ROOT `CHANGELOG.md` IS DELIBERATELY NOT CHECKED, and the reason is
# measured, not assumed: its headings name up to three languages at once
# (`… go \`0.47.0\` · ts \`0.39.0\` · java \`0.37.0\``), so there is no single
# version to order by, and **15 of its 64 headings carry no date either**. There
# is no total order to assert over that file. Asserting one anyway would mean
# inventing a rule the file has never followed — a gate that fails on correct
# input teaches people to route around it, which is worse than no gate.
#
# `## Unreleased` is accepted ONLY as the first heading, which is the convention
# it belongs to. Anywhere else it is a released entry that never got its number
# (that is exactly what it was in ts/, recovered as `0.13.0` the same day) and
# the file has no order at that point.

# ver_gt <a> <b> — true when version a sorts strictly ABOVE version b.
# Component-wise numeric compare; a missing component reads as 0, so 0.8 and
# 0.8.0 compare equal rather than one being "shorter".
ver_gt() {
  local a="$1" b="$2" i ac bc
  local -a A B
  IFS='.' read -r -a A <<< "$a"
  IFS='.' read -r -a B <<< "$b"
  for ((i = 0; i < ${#A[@]} || i < ${#B[@]}; i++)); do
    ac=${A[i]:-0}; bc=${B[i]:-0}
    if ((10#$ac > 10#$bc)); then return 0; fi
    if ((10#$ac < 10#$bc)); then return 1; fi
  done
  return 1
}

check_order() {
  local files=() d f count=0 headings=0
  # DERIVED, not listed — same rule as check_npm, same reason.
  [ -f ts/CHANGELOG.md ] && files+=(ts/CHANGELOG.md)
  [ -f java/CHANGELOG.md ] && files+=(java/CHANGELOG.md)
  for d in web/packages/*/; do
    [ -f "${d}CHANGELOG.md" ] && files+=("${d}CHANGELOG.md")
  done
  # BEFORE the loop, for the `set -u` reason documented in check_npm.
  if [ "${#files[@]}" -eq 0 ]; then
    echo "::error::changelog-hygiene order found no per-package CHANGELOG.md at all — run it from the sdk repo root; the derivation is broken, not clean" >&2
    exit 2
  fi

  say "## Changelog hygiene — descending order"
  say ""
  for f in "${files[@]}"; do
    local prev="" prev_line="" line no text ver first=1 bad=0
    while IFS= read -r line; do
      no=${line%%:*}
      text=${line#*:}
      headings=$((headings + 1))
      # `## Unreleased` is legal at the top and nowhere else.
      if [[ "$text" =~ ^\#\#[[:space:]]+Unreleased ]]; then
        if [ "$first" = "1" ]; then first=0; continue; fi
        say "- ❌ **\`$f:$no\`** — \`## Unreleased\` below a released entry. It is a release that never got its number; the file has no order from here down."
        echo "::error file=$f,line=$no::## Unreleased appears below a released entry" >&2
        bad=1; FAILED=1
        continue
      fi
      first=0
      # A leading version token, optionally prefixed `java-v` / `ts-v` / `v`.
      ver=$(printf '%s' "$text" | sed -nE 's/^## (java-v|ts-v|v)?([0-9]+(\.[0-9]+)*).*/\2/p')
      if [ -z "$ver" ]; then
        # REFUSE TO SWALLOW UNPARSEABLE INPUT — the rule this script already
        # states for package.json. A heading we cannot read is a heading we
        # cannot order, and "skipped it" would report as "in order".
        say "- ❌ **\`$f:$no\`** — heading names no version: \`$text\`"
        echo "::error file=$f,line=$no::changelog heading names no version, so its order cannot be checked" >&2
        bad=1; FAILED=1
        continue
      fi
      if [ -n "$prev" ]; then
        if ver_gt "$ver" "$prev"; then
          say "- ❌ **\`$f:$no\`** — \`$ver\` sits BELOW \`$prev\` (\`$f:$prev_line\`). A reader scanning down stops before it."
          echo "::error file=$f,line=$no::$ver is out of descending order (below $prev at line $prev_line)" >&2
          bad=1; FAILED=1
        elif [ "$ver" = "$prev" ]; then
          say "- ❌ **\`$f:$no\`** — \`$ver\` appears twice (also \`$f:$prev_line\`)."
          echo "::error file=$f,line=$no::duplicate changelog heading for $ver" >&2
          bad=1; FAILED=1
        fi
      fi
      prev="$ver"; prev_line="$no"
    done < <(fenced_headings "$f")
    [ "$bad" = "0" ] && say "- ✅ \`$f\` — in descending order."
    count=$((count + 1))
  done

  # IT REFUSES TO INSPECT NOTHING, at both levels: files found but no headings
  # in any of them means the `^## ` convention moved and this checked air.
  if [ "$headings" = "0" ]; then
    echo "::error::changelog-hygiene order inspected $count file(s) and 0 headings — the '^## ' convention changed; this is a broken derivation, not a clean run" >&2
    exit 2
  fi
  say ""
  say "Checked $count changelog(s), $headings heading(s)."
}

# ── go-tagged: the REVERSE direction of check_go ──────────────────────────────
#
# check_go asks "does the published version have an entry?". That is the
# direction that had bitten — three packages silently lost history. The reverse
# was unguarded, and on 2026-09-07 it showed: CHANGELOG.md carried a full
# `## go `0.58.1`` section for a version that was NEVER TAGGED. `go/v0.58.1`
# does not exist and proxy.golang.org 404s it, so a partner following this file
# would have run `go get github.com/Realm-ID/sdk/go@v0.58.1` into that 404.
#
# HOW IT HAPPENED, because it was nobody's mistake: 67b6cf3 bumped const Version
# to 0.58.1 BECAUSE tag-hygiene.sh unreleased-go correctly refused a doc change
# under the already-released go/v0.58.0. e9e0e23 then bumped to 0.59.0 the next
# day and shipped that, superseding 0.58.1 before its tag was ever cut. Two
# correct gates, and the hole is the seam between them.
#
# THE NAIVE RULE IS WRONG, which is the whole reason this needs a comment.
# "every `## go X.Y.Z` heading has a go/vX.Y.Z tag" fires on every pre-release
# commit, because writing the entry legitimately PRECEDES cutting the tag. The
# rule that actually holds:
#
#   an entry may be untagged ONLY IF its version equals the current
#   `const Version` in go/realmid.go — i.e. exactly one pending release is
#   allowed, and any OLDER untagged entry is a hole.
#
# GO-SPECIFIC BY CONSTRUCTION. For go/ the tag IS the release and the proxy
# serves it instantly. ts and java publish through a workflow, so their tags are
# triggers and the same rule there would be measuring something else entirely.
#
# IT REFUSES TO INSPECT NOTHING: zero go headings is a hard error, not a pass —
# the derivation silently ceasing to match is exactly how this class of gate
# reports "all fine" while checking air.
check_go_tagged() {
  local version n heading v checked=0 pending_seen=0
  n=$(grep -c '^const Version = "' go/realmid.go || true)
  if [ "$n" != "1" ]; then
    echo "::error::expected exactly 1 'const Version =' declaration in go/realmid.go, found $n" >&2
    exit 2
  fi
  version=$(sed -n 's/^const Version = "\(.*\)"$/\1/p' go/realmid.go)

  # A SHALLOW CHECKOUT MUST NOT LOOK LIKE A TREE FULL OF PHANTOMS.
  # actions/checkout fetches no tags by default, and every `git rev-parse
  # refs/tags/go/v*` would then miss — turning this gate into a generator of
  # false violations on every entry at once. Zero go tags is therefore an
  # ENVIRONMENT error (exit 2), never a run. The job must use
  # `fetch-depth: 0` and fetch tags.
  if [ "$(git tag -l 'go/v*' | wc -l | tr -d ' ')" = "0" ]; then
    echo "::error::changelog-hygiene go-tagged found NO go/v* tags at all — this is a shallow checkout, not a tree of phantom releases. Use fetch-depth: 0 and fetch tags." >&2
    exit 2
  fi

  say "## Changelog hygiene — every \`go\` entry names a real release"
  say ""

  # Headings look like: "## go `0.58.1` — doc-only: …". Take the FIRST
  # backticked version after the `go` token on a `## ` line.
  while IFS= read -r heading; do
    v=$(printf '%s\n' "$heading" | sed -n 's/^## .*go `\([0-9][0-9.]*\)`.*$/\1/p')
    [ -n "$v" ] || continue
    checked=$((checked + 1))
    if git rev-parse -q --verify "refs/tags/go/v$v" >/dev/null; then
      continue
    fi
    # AN ACKNOWLEDGED PHANTOM PASSES. Without this the gate is permanently red
    # on a correctly-handled case, and a permanently red gate gets deleted — or,
    # worse, "fixed" by deleting the entry, which is the one remedy this check's
    # own message tells you not to apply. Saying NEVER RELEASED in the heading
    # is the acknowledgement: the reader is warned, so the partner-facing harm
    # is gone, and the history is kept.
    if printf '%s\n' "$heading" | grep -q 'NEVER RELEASED'; then
      say "- ✅ \`$v\` — no \`go/v$v\` tag, and the heading says NEVER RELEASED."
      continue
    fi
    if [ "$v" = "$version" ]; then
      pending_seen=1
      say "- ⏳ \`$v\` — no \`go/v$v\` tag yet, and it is the current \`const Version\`."
      say "  That is the ONE allowed untagged entry: the pending release."
      continue
    fi
    say "- ❌ **\`$v\` is documented but was never released.** No \`go/v$v\` tag"
    say "  exists, and \`const Version\` is \`$version\`, so this is not a pending"
    say "  release — it is a version that came and went without being cut."
    say ""
    say "  A partner reading this entry will run"
    say "  \`go get github.com/Realm-ID/sdk/go@v$v\` and get a **404**."
    say ""
    say "  Fix by RETITLING the entry to say it was never released and naming the"
    say "  version that actually shipped the change — do NOT delete it, because a"
    say "  silent hole between two versions is what \`check_go\` exists to prevent."
    echo "::error::CHANGELOG.md documents go $v but no go/v$v tag exists" >&2
    FAILED=1
  done < <(grep '^## .*go `' CHANGELOG.md || true)

  if [ "$checked" = "0" ]; then
    echo "::error::changelog-hygiene go-tagged found 0 'go \`x.y.z\`' headings in CHANGELOG.md — the heading convention changed; this is a broken derivation, not a clean run" >&2
    exit 2
  fi

  say ""
  say "Checked $checked \`go\` entr(ies); $pending_seen pending."
}

# ── self-test ────────────────────────────────────────────────────────────────
#
# A gate seen only green is a gate not known to work. This proves the check
# FAILS on a planted phantom entry and PASSES on the pending-release case,
# against a throwaway git repo — never against the real tree.
self_test() {
  local tmp rc pass=0 fail=0
  # Run from the pre-push hook this shell inherits GIT_DIR/GIT_INDEX_FILE, and every git below would
  # act on the HOOKED repo (2026-12-01: core.bare, user.*, a tree-wiping commit and go/v* tags leaked
  # into the real repo). Scrub every local git env var first. Test: scripts/git-env-leak.test.sh.
  # shellcheck disable=SC2046
  unset $(git rev-parse --local-env-vars)
  tmp=$(mktemp -d)
  # shellcheck disable=SC2064
  trap "rm -rf '$tmp'" RETURN

  _fixture() { # $1=const Version  $2...=changelog go versions
    local cv="$1"; shift
    rm -rf "$tmp/r"; mkdir -p "$tmp/r/go"
    ( cd "$tmp/r"
      git init -q .
      git config user.email t@t; git config user.name t
      printf 'const Version = "%s"\n' "$cv" > go/realmid.go
      { echo "# Changelog"; echo; for v in "$@"; do echo "## go \`$v\` — x"; echo; done; } > CHANGELOG.md
      git add -A; git commit -qm x
    )
  }
  _tag() { ( cd "$tmp/r"; git tag -m "$1" "$1" ); }   # -m: tag.annotate is on globally
  _run() { ( cd "$tmp/r"; bash "$SELF" go-tagged >/dev/null 2>&1 ); }
  _case() {
    local want="$1" name="$2"
    # `rc=0; _run || rc=$?` and NOT `_run; rc=$?` — this script runs under
    # `set -e`, so an unguarded call that returns non-zero kills the self-test
    # at the first DELIBERATE failure case, which is the only case that matters.
    rc=0; _run || rc=$?
    if [ "$rc" = "$want" ]; then echo "  ok   $name"; pass=$((pass+1))
    else echo "  FAIL $name (want rc=$want, got $rc)"; fail=$((fail+1)); fi
  }

  echo "changelog-hygiene go-tagged self-test"

  _fixture 0.2.0 0.2.0 0.1.0; _tag go/v0.1.0; _tag go/v0.2.0
  _case 0 "every entry tagged passes"

  _fixture 0.2.0 0.2.0 0.1.0; _tag go/v0.1.0
  _case 0 "the current const Version may be untagged (pending release)"

  # THE CASE THIS GATE EXISTS FOR — the real 0.58.1 shape.
  _fixture 0.3.0 0.3.0 0.2.0 0.1.0; _tag go/v0.1.0; _tag go/v0.3.0
  _case 1 "an OLDER untagged entry FAILS (the phantom-release shape)"

  # The acknowledged-phantom escape. Planted as the REAL 0.58.1 shape plus the
  # NEVER RELEASED marker, so this proves the escape works on exactly the input
  # the case above proves fails without it.
  rm -rf "$tmp/r"; mkdir -p "$tmp/r/go"
  ( cd "$tmp/r"
    git init -q .; git config user.email t@t; git config user.name t
    printf 'const Version = "0.3.0"\n' > go/realmid.go
    { echo "# Changelog"; echo
      echo '## go `0.3.0` — x'; echo
      echo '## go `0.2.0` — NEVER RELEASED; the fix shipped in `0.3.0`'; echo
      echo '## go `0.1.0` — x'; echo; } > CHANGELOG.md
    git add -A; git commit -qm x )
  _tag go/v0.1.0; _tag go/v0.3.0
  _case 0 "an untagged entry marked NEVER RELEASED is acknowledged and passes"

  # No tags at all == a shallow checkout. Must be an environment error, NOT a
  # report that every entry is a phantom.
  _fixture 0.2.0 0.2.0 0.1.0
  _case 2 "no go/v* tags at all is an environment error, not 2 violations"

  _fixture 0.2.0
  ( cd "$tmp/r"; : > CHANGELOG.md; git add -A; git commit -qm empty )
  _case 2 "zero go headings is a hard error, never a pass"

  echo "self-test: $pass passed, $fail failed"
  [ "$fail" = "0" ] || return 1
}

case "${1:-}" in
  npm)   check_npm ;;
  maven) check_maven ;;
  go)         check_go ;;
  go-tagged)  check_go_tagged ;;
  go-addon)
    if [ $# -ne 3 ] || { [ "$2" != gsm ] && [ "$2" != redis ]; }; then
      echo "usage: $0 go-addon <gsm|redis> <version>" >&2; exit 2
    fi
    check_go_addon "$2" "$3" ;;
  go-tag)
    [ $# -eq 2 ] || { echo "usage: $0 go-tag <tag>" >&2; exit 2; }
    check_go_tag "$2" ;;
  order)      check_order ;;
  --self-test) self_test; exit $? ;;
  *)          echo "usage: $0 {npm|maven|go|go-tagged|go-addon <gsm|redis> <version>|go-tag <tag>|order|--self-test}" >&2; exit 2 ;;
esac

if [ "$FAILED" != "0" ]; then
  say ""
  say "**A release may not publish without a changelog entry, and the entries must"
  say "read in descending order.** Add or move the \`## <version>\`"
  say "heading for the version above and re-run. Three packages lost history to this"
  say "exact silence before the gate existed (see the header of this script)."
  exit 1
fi
exit 0
