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
leak_case() {
  local name="$1"; shift
  local before after
  before=$(snapshot)
  ( export GIT_DIR="$WORK/s/.git" GIT_WORK_TREE="$WORK/s" GIT_INDEX_FILE="$WORK/s/.git/index"
    "$@" >"$WORK/out.log" 2>&1 )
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

rm -rf "$WORK"
if [ "$FAILED" != 0 ]; then echo "git-env-leak.test.sh: FAILED"; exit 1; fi
echo "git-env-leak.test.sh: PASS"
