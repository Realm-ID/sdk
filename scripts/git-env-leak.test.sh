#!/usr/bin/env bash
# Regression test: a self-test that runs git in a throwaway repo must not write into the repo the
# CALLER's git environment points at.
#
# WHY. Run from a git hook (pre-push), a script inherits GIT_DIR / GIT_INDEX_FILE / GIT_WORK_TREE.
# `git init` / `git config` / `git commit` / `git tag` in a temp dir then act on the HOOKED repo:
# 2026-12-01 a push from a worktree had changelog-hygiene.sh --self-test set core.bare=true, user.name=t,
# commit a tree-wiping `x` and create local tags go/v0.1.0, go/v0.2.0 in the real repo. go/v* tags are
# immutable on the module proxy, so that is one `git push --tags` from catastrophe.
#
# Here the hook environment is simulated: GIT_* point at a sentinel repo, each self-test runs, and the
# sentinel's config, refs, tags and HEAD must be byte-identical afterwards.
#
# Usage: scripts/git-env-leak.test.sh      Exit 0 = no leak.

set -uo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$REPO_ROOT/.scratch/git-env-leak-test"
FAILED=0

# Clean our own env first so building the sentinel is not itself subject to inheritance.
unset $(git rev-parse --local-env-vars)

rm -rf "$WORK"; mkdir -p "$WORK/s"
git -C "$WORK/s" init -q
git -C "$WORK/s" -c user.email=s@s -c user.name=s commit -q --allow-empty -m sentinel
git -C "$WORK/s" -c user.email=s@s -c user.name=s tag -a sentinel-tag -m sentinel-tag

snapshot() {
  { cat "$WORK/s/.git/config"; git -C "$WORK/s" for-each-ref; git -C "$WORK/s" rev-parse HEAD
    git -C "$WORK/s" ls-files; git -C "$WORK/s" log --format=%H%an; } 2>&1
}

# leak_case <name> <command...>   (run with the hook-style environment)
# A case that merely survives is no evidence the script RAN: the command must exit 0 (unless
# LEAK_ALLOW_FAIL=1) and, when LEAK_VERDICT is set, its output must match that final verdict line.
LEAK_EXAMINED=0
leak_case() {
  local name="$1"; shift
  local before after rc
  LEAK_EXAMINED=$((LEAK_EXAMINED + 1))
  before=$(snapshot)
  ( export GIT_DIR="$WORK/s/.git" GIT_WORK_TREE="$WORK/s" GIT_INDEX_FILE="$WORK/s/.git/index"
    "$@" >"$WORK/out.log" 2>&1 )
  rc=$?
  if [ "${LEAK_ALLOW_FAIL:-0}" != 1 ] && [ "$rc" != 0 ]; then
    echo "  FAIL $name: the command exited $rc, so it may have died before doing anything"
    tail -5 "$WORK/out.log" | sed 's/^/       /'
    FAILED=1
  fi
  if [ -n "${LEAK_VERDICT:-}" ] && ! grep -Eq "$LEAK_VERDICT" "$WORK/out.log"; then
    echo "  FAIL $name: output has no verdict line matching '$LEAK_VERDICT'"
    tail -5 "$WORK/out.log" | sed 's/^/       /'
    FAILED=1
  fi
  after=$(snapshot)
  if [ "$before" = "$after" ]; then
    echo "  ok   $name: sentinel repo untouched"
  else
    echo "  FAIL $name: sentinel repo was modified"
    diff <(echo "$before") <(echo "$after") | head -10
    FAILED=1
    # repair so the next case starts clean
    rm -rf "$WORK/s"; mkdir -p "$WORK/s"
    git -C "$WORK/s" init -q
    git -C "$WORK/s" -c user.email=s@s -c user.name=s commit -q --allow-empty -m sentinel
    git -C "$WORK/s" -c user.email=s@s -c user.name=s tag -a sentinel-tag -m sentinel-tag
    snapshot >/dev/null
  fi
}

echo "git-env-leak.test.sh"
leak_case "changelog-hygiene --self-test" bash "$REPO_ROOT/scripts/changelog-hygiene.sh" --self-test
leak_case "tag-hygiene.test.sh" bash "$REPO_ROOT/scripts/tag-hygiene.test.sh"
# pre-push.test.sh builds clones and tags of its own. Its exit status is not required here (it can be red
# while the gate is being built), but it must reach its last line: `pre-push.test.sh: PASS` or `: FAIL`.
LEAK_ALLOW_FAIL=1 LEAK_VERDICT='pre-push\.test\.sh: (PASS|FAIL)' leak_case "pre-push.test.sh" bash "$REPO_ROOT/scripts/pre-push.test.sh"
if [ "$LEAK_EXAMINED" -lt 3 ]; then echo "  FAIL examined only $LEAK_EXAMINED cases, expected 3"; FAILED=1; else echo "  examined $LEAK_EXAMINED cases"; fi

rm -rf "$WORK"
if [ "$FAILED" != 0 ]; then echo "git-env-leak.test.sh: FAILED"; exit 1; fi
echo "git-env-leak.test.sh: PASS"
