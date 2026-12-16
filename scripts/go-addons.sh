#!/usr/bin/env bash
# go-addons.sh: the Go add-on modules (go/secrets/gsm, go/secrets/redis), tested locally and built
# the way a user gets them.
#
# WHY: each add-on is its own Go module with a `replace` line to the monorepo core. CI never ran
# them, and a `replace` line hides a symbol the PUBLISHED core lacks.
#
#   go-addons.sh list                 the modules, one per line
#   go-addons.sh test                 vet, build and test every module against the local core
#   go-addons.sh examples             vet and build the example modules (go/examples/*), which have no tests
#   go-addons.sh published <gsm|redis>  build one module against the published core (no replace line)
#
# Exit 0 pass, 1 a check failed, 2 usage or the published core could not be fetched.
set -euo pipefail

# The one place the module list is written.
MODULES=(go/secrets/gsm go/secrets/redis)
# The example modules: no tests, so `test` skips them. A go.mod added under go/examples must be added here
# (scripts/test_go_addons.py fails otherwise).
EXAMPLES=(go/examples/admin go/examples/server)

work=""
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CORE=github.com/Realm-ID/sdk/go

# Every go call: no workspace, no inherited flags. GOPROXY, GOSUMDB and GOMODCACHE stay the caller's.
export GOWORK=off GOFLAGS=

usage() { echo "usage: $0 {list|test|examples|published <gsm|redis>}" >&2; exit 2; }

cmd_list() { printf '%s\n' "${MODULES[@]}"; }

cmd_test() {
  local dir out n failed=0 ran=0
  for dir in "${MODULES[@]}"; do
    ran=$((ran + 1))
    out="$(mktemp)"
    if ! ( cd "$ROOT/$dir" && go vet ./... && go build ./... && go test -count=1 -v ./... ) >"$out" 2>&1; then
      cat "$out"
      echo "go-addons: $dir: FAILED"
      failed=$((failed + 1)); rm -f "$out"; continue
    fi
    n=$(grep -c '^=== RUN' "$out" || true)
    rm -f "$out"
    if [ "$n" = 0 ]; then
      echo "go-addons: $dir: 0 tests ran"
      echo "go-addons: $dir: FAILED"
      failed=$((failed + 1)); continue
    fi
    echo "go-addons: $dir: $n tests ran"
  done
  echo "go-addons: tested $ran of ${#MODULES[@]} modules"
  [ "$failed" = 0 ]
}

cmd_examples() {
  local dir out built=0 failed=0
  for dir in "${EXAMPLES[@]}"; do
    out="$(mktemp)"
    # -o /dev/null compiles and links a main package without writing a binary into the tree.
    if ! ( cd "$ROOT/$dir" && go vet ./... && go build -o /dev/null . ) >"$out" 2>&1; then
      cat "$out"
      echo "go-addons: $dir: FAILED"
      failed=$((failed + 1)); rm -f "$out"; continue
    fi
    rm -f "$out"
    built=$((built + 1))
  done
  echo "go-addons: built $built of ${#EXAMPLES[@]} examples"
  [ "$failed" = 0 ]
}

cmd_published() {
  local name="${1:-}" dir="" m version out
  for m in "${MODULES[@]}"; do [ "${m##*/}" = "$name" ] && dir="$m"; done
  [ -n "$dir" ] || usage
  mkdir -p "$ROOT/.scratch"
  work="$(mktemp -d "$ROOT/.scratch/go-addons.XXXXXX")"
  trap 'rm -rf "$work"' EXIT
  cp -R "$ROOT/$dir/." "$work/"
  version=$(sed -nE "s|^[[:space:]]*(require[[:space:]]+)?${CORE//./\\.}[[:space:]]+(v[^[:space:]]+).*|\2|p" "$work/go.mod" | head -n 1)
  ( cd "$work" && go mod edit -dropreplace="$CORE" )
  if grep -q '^[[:space:]]*replace\b' "$work/go.mod"; then
    echo "go-addons: $dir: go.mod still has a replace line" >&2
    exit 1
  fi
  # A module with no go.sum cannot build once the replace line is gone until the core is fetched.
  if ! out=$(cd "$work" && go mod download "$CORE" 2>&1); then
    echo "$out" >&2
    echo "go-addons: CANNOT VERIFY: could not download the published core $version" >&2
    exit 2
  fi
  if ! out=$(cd "$work" && go build -mod=readonly ./... 2>&1); then
    echo "$out" >&2
    echo "go-addons: $dir: does not build against the published core $version" >&2
    exit 1
  fi
  echo "go-addons: $dir: builds against the published core $version"
}

case "${1:-}" in
  list)      [ $# -eq 1 ] || usage; cmd_list ;;
  test)      [ $# -eq 1 ] || usage; cmd_test ;;
  examples)  [ $# -eq 1 ] || usage; cmd_examples ;;
  published) [ $# -eq 2 ] || usage; cmd_published "$2" ;;
  *)         usage ;;
esac
