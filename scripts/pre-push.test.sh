#!/usr/bin/env bash
# Tests for .githooks/pre-push: the REAL hook, the REAL make and the REAL tag gate, in a throwaway clone.
#
# WHY. The hook is the last point at which a bad release can be prevented: a `go/vX.Y.Z` tag is
# immutable the instant proxy.golang.org serves it. A hook that silently stopped gating would look
# exactly like a clean repo. Every refusal case here asserts the reason it was refused, never only that
# it was, so a hook that dies for some other cause does not pass for a gate.
#
# SETUP. Clone the repo under .scratch/ (the clone's origin is a local bare repo, never GitHub), copy the
# working tree's hook, scripts, Makefile and friends over it, give it an identity of its own, COMMIT (the
# tag gate runs release-check from the tagged commit's files, not the working tree), and point
# refs/remotes/origin/main at that commit so the secret scan covers only what a case adds (a pull-request
# checkout has no origin/* refs, so without this the scan walks the whole history). A fake `gh` goes first
# on PATH. The hook is fed its stdin lines directly. The one `git push` here goes to that local bare repo;
# nothing creates a tag in the real repo or reaches GitHub.
#
# The last line printed is `pre-push.test.sh: PASS` or `pre-push.test.sh: FAIL ...`; git-env-leak.test.sh
# relies on that.
#
# Usage: scripts/pre-push.test.sh     Exit 0 = all cases pass, 1 = a case failed.

set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT" || exit 1

# Hook-style and make-style variables are scrubbed, and git gets no global or system config.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)
unset MAKEFLAGS MFLAGS GNUMAKEFLAGS MAKEFILES MAKEOVERRIDES MAKELEVEL TAG VERSION LANGUAGE
unset PUSH_RANGES_FILE PUSH_TAGS_FILE PUSH_TAG_COUNT PUSH_KIND RELEASE_CHECK_PUSHING_TAG REALMID_SKIP_PREPUSH
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

ZERO=0000000000000000000000000000000000000000
FAILS=0
TOTAL=0
WORKD="$REPO_ROOT/.scratch/pre-push-test"
ORIGIN="$WORKD/origin.git"
CLONE="$WORKD/clone"
BIN="$WORKD/bin"          # fake gh
FAKEMAKE="$WORKD/fakemake"
rm -rf "$WORKD"
mkdir -p "$WORKD" "$BIN" "$FAKEMAKE"
trap 'rm -rf "$WORKD"' EXIT

cgit() { git -C "$CLONE" -c user.email=t@example.invalid -c user.name=t -c tag.gpgSign=false -c commit.gpgSign=false "$@"; }
pass() { TOTAL=$((TOTAL + 1)); echo "  ok   $1"; }
fail() { TOTAL=$((TOTAL + 1)); echo "  FAIL $1"; FAILS=$((FAILS + 1)); }

echo "pre-push.test.sh"

# ── setup ───────────────────────────────────────────────────────────────────
git init -q --bare "$ORIGIN"
git init -q "$CLONE"
git -C "$CLONE" fetch -q --no-tags "$REPO_ROOT" HEAD || { echo "could not fetch HEAD"; echo "pre-push.test.sh: FAIL — setup"; exit 1; }
git -C "$CLONE" checkout -q -B main FETCH_HEAD
git -C "$CLONE" fetch -q "$REPO_ROOT" '+refs/tags/*:refs/tags/*'
git -C "$CLONE" remote add origin "$ORIGIN"
case "$(git -C "$CLONE" remote get-url origin)" in
  "$REPO_ROOT/.scratch/"*) ;;
  *) echo "refusing to push: the clone's origin is not under .scratch/"; echo "pre-push.test.sh: FAIL — setup"; exit 1 ;;
esac
git -C "$CLONE" push -q origin main 'refs/tags/*:refs/tags/*'

for d in .githooks scripts .github; do
  rm -rf "${CLONE:?}/$d"
  [ -d "$REPO_ROOT/$d" ] && cp -R "$REPO_ROOT/$d" "$CLONE/$d"
done
rm -rf "$CLONE/scripts/__pycache__"
for f in Makefile .gitignore .workflow-preflight.json .secret-scan-waivers.json; do
  if [ -e "$REPO_ROOT/$f" ]; then cp "$REPO_ROOT/$f" "$CLONE/$f"; else rm -f "${CLONE:?}/$f"; fi
done
echo ".tools/" >> "$CLONE/.git/info/exclude"
[ -d "$REPO_ROOT/.tools" ] && cp -R "$REPO_ROOT/.tools" "$CLONE/.tools"
grep -qx '\.scratch/' "$CLONE/.gitignore" || { echo "the repo's .gitignore does not list .scratch/"; echo "pre-push.test.sh: FAIL — setup"; exit 1; }
cgit add -A
cgit commit -q --allow-empty -m "test: working tree of the repo under test"
cgit update-ref refs/remotes/origin/main HEAD

# fake gh: answers the two read calls require_green.py makes; the mode (green|red) and sha are in ./answer
cat > "$BIN/gh" <<'EOF'
#!/usr/bin/env python3
import json, os, sys
here = os.path.dirname(os.path.abspath(__file__))
mode, sha = open(os.path.join(here, "answer")).read().split()
a = sys.argv[1:]
runs = "repos/Realm-ID/sdk/actions/runs?head_sha=%s&per_page=100" % sha
jobs = "repos/Realm-ID/sdk/actions/runs/7/jobs?per_page=100"
if a == ["api", runs]:
    if mode == "red":
        print(json.dumps({"total_count": 0, "workflow_runs": []}))
    else:
        print(json.dumps({"total_count": 1, "workflow_runs": [{"id": 7, "path": ".github/workflows/ci.yml",
              "head_sha": sha, "event": "push", "head_branch": "main", "status": "completed",
              "conclusion": "success", "run_attempt": 1}]}))
    sys.exit(0)
if a == ["api", jobs]:
    print(json.dumps({"total_count": 1, "jobs": [{"name": "all green", "status": "completed", "conclusion": "success"}]}))
    sys.exit(0)
sys.stderr.write("fake gh: unexpected call: %r\n" % (a,))
sys.exit(99)
EOF
chmod +x "$BIN/gh"
gh_answers() { printf '%s %s\n' "$1" "$(cgit rev-parse HEAD)" > "$BIN/answer"; }   # green|red, for the clone's HEAD

# fake make for the branch cases: records its arguments, exits with the code in ./rc
cat > "$FAKEMAKE/make" <<'EOF'
#!/usr/bin/env bash
here="$(cd "$(dirname "$0")" && pwd)"
echo "$*" >> "$here/calls"
exit "$(cat "$here/rc")"
EOF
chmod +x "$FAKEMAKE/make"

# run_hook <local_ref> <local_sha> <remote_ref> [PATH prefix]: feeds the hook one ref line from inside the clone.
run_hook() {
  local pre="${4:-$BIN}"
  OUT=$(cd "$CLONE" && printf '%s %s %s %s\n' "$1" "$2" "$3" "$ZERO" \
        | PATH="$pre:$PATH" "$CLONE/.githooks/pre-push" origin "$ORIGIN" 2>&1)
  RC=$?
}

# expect_refused <desc> <needle...>: the last run_hook was refused and its output has every needle.
expect_refused() {
  local desc="$1" n; shift
  if [ "$RC" = 0 ]; then fail "$desc: was ACCEPTED"; return; fi
  for n in "$@"; do
    case "$OUT" in
      *"$n"*) ;;
      *) fail "$desc: refused (rc=$RC) but the output lacks [$n]: $(printf '%s' "$OUT" | tail -8)"; return ;;
    esac
  done
  pass "$desc"
}

tag_case() { # <tag> <desc> <needle...>: an annotated tag at HEAD, pushed to the same name, must be refused for the reason given
  local tag="$1" desc="$2"; shift 2
  cgit tag -a "$tag" -m "$tag" HEAD
  gh_answers green
  run_hook "refs/tags/$tag" "$(cgit rev-parse "refs/tags/$tag")" "refs/tags/$tag"
  expect_refused "$desc" "$@"
  cgit tag -d "$tag" >/dev/null
}

# ── tag pushes ───────────────────────────────────────────────────────────────
# `tag.annotate` may be on, so a lightweight tag is made with update-ref
cgit update-ref refs/tags/go/v9.9.9 "$(cgit rev-parse HEAD)"
gh_answers green
run_hook refs/tags/go/v9.9.9 "$(cgit rev-parse HEAD)" refs/tags/go/v9.9.9
expect_refused "a lightweight go/v9.9.9 tag is refused as lightweight" "lightweight tag"
cgit update-ref -d refs/tags/go/v9.9.9

tag_case ts-v9.9.9 "annotated ts-v9.9.9 is refused by release-check" "release-check failed"
tag_case java-v9.9.9 "annotated java-v9.9.9 is refused by release-check" "release-check failed"
tag_case web-v9.9.9 "annotated web-v9.9.9 is refused by release-check, naming the web core package" "release-check failed" "web/packages/core"
tag_case go/secrets/gsm/v9.9.9 "annotated gsm tag is refused: no changelog entry" "release-check failed" "no CHANGELOG.md heading names"
tag_case go/secrets/redis/v9.9.9 "annotated redis tag is refused: no changelog entry" "release-check failed" "no CHANGELOG.md heading names"
tag_case go/secrets/vault/v0.1.0 "an unknown add-on tag is refused as an unknown form" "unknown tag form"
tag_case web-bff-realmid-v9.9.9 "a tag form no workflow acts on is refused as an unknown form" "unknown tag form"

# ── control: a releasable go tag passes; the same tag with red CI does not ───────────────────────
sed -i.bak 's/^const Version = ".*"$/const Version = "9.9.9"/' "$CLONE/go/realmid.go" && rm -f "$CLONE/go/realmid.go.bak"
printf '\n## go `9.9.9` — pre-push test control\n\ntest control entry\n' >> "$CLONE/CHANGELOG.md"
cgit add -A
cgit commit -q -m "test: control release go 9.9.9"
cgit update-ref refs/remotes/origin/main HEAD
cgit tag -a go/v9.9.9 -m go/v9.9.9 HEAD
tagobj=$(cgit rev-parse refs/tags/go/v9.9.9)

gh_answers green
run_hook refs/tags/go/v9.9.9 "$tagobj" refs/tags/go/v9.9.9
if [ "$RC" = 0 ] && [[ "$OUT" == *"examined 1 of 1 tags"* ]]; then
  pass "control: an annotated go/v9.9.9 with green CI passes and the gate examined 1 of 1 tags"
else
  fail "control: a releasable go/v9.9.9 was not accepted (rc=$RC): $(printf '%s' "$OUT" | tail -8)"
fi

gh_answers red
run_hook refs/tags/go/v9.9.9 "$tagobj" refs/tags/go/v9.9.9
expect_refused "the same tag with red CI is refused" "CI is not green"
cgit tag -d go/v9.9.9 >/dev/null

# ── branch pushes, with a fake make ──────────────────────────────────────────
headsha=$(cgit rev-parse HEAD)
: > "$FAKEMAKE/calls"; echo 0 > "$FAKEMAKE/rc"
run_hook refs/heads/main "$headsha" refs/heads/main "$FAKEMAKE"
if [ "$RC" = 0 ] && [ "$(cat "$FAKEMAKE/calls")" = "prepush" ]; then
  pass "a branch push runs exactly 'make prepush', and never 'make check'"
else
  fail "a branch push ran [$(tr '\n' ';' < "$FAKEMAKE/calls")] rc=$RC: $OUT"
fi

: > "$FAKEMAKE/calls"; echo 1 > "$FAKEMAKE/rc"
OUT=$(cd "$CLONE" && printf 'refs/heads/main %s refs/heads/main %s\n' "$headsha" "$ZERO" \
      | REALMID_SKIP_PREPUSH=1 PATH="$FAKEMAKE:$PATH" "$CLONE/.githooks/pre-push" origin "$ORIGIN" 2>&1)
RC=$?
if [ "$RC" != 0 ] && [[ "$OUT" != *SKIPPED* ]] && [ "$(cat "$FAKEMAKE/calls")" = "prepush" ]; then
  pass "REALMID_SKIP_PREPUSH=1 no longer skips: make prepush ran, failed, and the push is refused"
else
  fail "the retired bypass still works or the gate did not run (rc=$RC, calls=[$(tr '\n' ';' < "$FAKEMAKE/calls")]): $OUT"
fi

echo ""
echo "pre-push.test.sh: examined $TOTAL cases"
if [ "$TOTAL" -lt 12 ]; then
  echo "pre-push.test.sh: FAIL — examined only $TOTAL cases, expected 12"
  exit 1
fi
if [ "$FAILS" -eq 0 ]; then
  echo "pre-push.test.sh: PASS"
  exit 0
fi
echo "pre-push.test.sh: FAIL — $FAILS case(s)"
exit 1
