#!/usr/bin/env python3
"""ci.yml and the Makefile's check lists must agree, by construction.

Local checks used to be retyped by hand and drifted from CI. The fix is one definition per
check: a make target. Every `run:` step in ci.yml must be `make <target>` (the pinned tool
installers, named `install pinned ...`, are the one named exception), every such target must be
in the Makefile's CHECKS (= PREPUSH_CHECKS + CI_ONLY_CHECKS, derived), and every CHECK must be
called by ci.yml. The pre-push hook runs `make prepush` (PREPUSH_CHECKS then LOCAL_CHECKS; a tag
push runs TAG_PUSH_CHECKS) and nothing it reaches may run a suite; the suites run in GitHub CI.

Ported from cli's shipped test_ci_gate.py (cli a037309) for sdk; the contract is
the gate contract in the private root repo.

This file does not assert anything about the tag gate's own behaviour (test_tag_gate.py owns it,
so the tag gate can be reverted alone). Every assertion here holds with and without `tag-gate`
in LOCAL_CHECKS.

Rules for this file: it never imports a script under test (a missing script is one red test,
not an import error); every check names what is missing instead of raising from a fixture; a
refusal is asserted by message as well as status; a check that examines nothing fails.

Usage:  python3 scripts/test_ci_gate.py     (PyYAML needed)
"""
import glob
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
WORKFLOWS = os.path.join(ROOT, ".github", "workflows")
CI_YML = os.path.join(WORKFLOWS, "ci.yml")
VERIFY_GO_YML = os.path.join(WORKFLOWS, "verify-go-release.yml")
MAKEFILE = os.path.join(ROOT, "Makefile")
PARITY = os.path.join(ROOT, ".workflow-preflight.json")
PINS = os.path.join(ROOT, "scripts", "secret_scan_pins.json")
NEEDS_GREEN = os.path.join(ROOT, "scripts", "check_needs_green.py")
RELEASE_CHECK_SH = os.path.join(ROOT, "scripts", "release-check.sh")
SCRATCH = os.path.join(ROOT, ".scratch")

PLUMBING_PREFIX = "install pinned "
MAKE_STEP = re.compile(r"make ([\w-]+)")
AGGREGATOR = "all-green"
SHA40 = re.compile(r"^[0-9a-f]{40}$")

# Contract section 2, in order.
PREPUSH_EXPECTED = ["gofmt", "vet", "go-unreleased", "taxonomy", "changelog-order", "changelog-go-tagged",
                    "doc-claims", "plugin-references", "todo-hygiene", "claude-md", "pinned-actions",
                    "idtoken-guard", "workflow-lint", "workflow-parity"]
LOCAL_REQUIRED = ["secrets", "contract-parity"]
LOCAL_OPTIONAL = ["tag-gate"]            # test_tag_gate.py owns it
CI_ONLY_EXPECTED = ["build-go", "test-go", "dudect-go", "test-go-addons", "build-go-examples", "quickstart-go", "test-ts",
                    "dudect-ts", "quickstart-ts", "build-ts-examples", "test-web", "test-java", "dudect-java",
                    "quickstart-java", "build-java-examples", "test-mcp", "script-tests", "gate-tests", "secrets-selftest",
                    "needs-green"]
REPO_SLUG = "Realm-ID/sdk"

# The retired-target message, exactly as the contract words it.
RETIRED = ("is retired: the hook runs `make prepush`; the suites run in GitHub CI. "
           "By hand: `make prepush PUSH_TAG_COUNT=0`")

SUPERSEDED = [
    ".github/workflows/workflow-hygiene.yml",
    "scripts/preflight-check.sh",
    "scripts/preflight-parity.sh",
]

# Contract section 7: scope words and the exact `if:` texts. Nothing else is allowed.
SCOPE_WORDS = {"taxonomy", "go", "ts", "web", "java"}
IF_FULL = "${{ inputs.scope == '' }}"
IF_ALL_GREEN = "${{ always() && inputs.scope == '' }}"


def if_word(w):
    return "${{ inputs.scope == '' || contains(format(',{0},', inputs.scope), ',%s,') }}" % w


NODE20, NODE22 = "20", "22"
# job -> everything the contract fixes about it.
JOBS = {
    "lint": dict(
        targets=["changelog-order", "changelog-go-tagged", "doc-claims", "plugin-references", "todo-hygiene",
                 "claude-md", "pinned-actions", "idtoken-guard", "workflow-lint", "workflow-parity"],
        ordered=False, minutes=10, if_=IF_FULL, setup=["setup-go"], go_cache_off=False,
        installers=["shellcheck", "actionlint"], fetch0=True, parity={"local": "make workflow-lint"}),
    "taxonomy": dict(
        targets=["taxonomy"], minutes=5, if_=if_word("taxonomy"), setup=[],
        installers=[], parity={"local": "make taxonomy"}),
    "go-lint": dict(
        targets=["go-unreleased", "gofmt", "vet"], minutes=10, if_=if_word("go"), setup=["setup-go"],
        go_cache_off=True, installers=[], fetch0=True, parity={"local": "make gofmt"}),
    "go": dict(
        targets=["build-go", "test-go", "dudect-go", "quickstart-go"], minutes=10, if_=if_word("go"), setup=["setup-go"],
        go_cache_off=True, installers=[], parity="ci-only"),
    "go-addons": dict(
        targets=["test-go-addons", "build-go-examples"], minutes=10, if_=if_word("go"), setup=["setup-go"],
        go_cache_off=True, installers=[], parity="ci-only"),
    "ts": dict(
        targets=["test-ts", "dudect-ts", "quickstart-ts", "build-ts-examples"], minutes=30, if_=if_word("ts"), setup=["setup-node"], node=NODE20,
        installers=[], parity="ci-only"),
    "web": dict(
        targets=["test-web"], minutes=10, if_=if_word("web"), setup=["setup-node"], node=NODE20,
        installers=[], parity="ci-only"),
    "java": dict(
        targets=["test-java", "dudect-java", "quickstart-java", "build-java-examples"], minutes=25, if_=if_word("java"), setup=["setup-java", "setup-gradle"],
        java="17", installers=[], parity="ci-only"),
    "mcp": dict(
        targets=["test-mcp"], minutes=10, if_=IF_FULL, setup=["setup-node"], node=NODE22,
        installers=[], parity="ci-only"),
    "script-tests": dict(
        targets=["script-tests", "gate-tests"], minutes=20, if_=IF_FULL, setup=["setup-go"], go_cache_off=False,
        installers=["shellcheck", "actionlint", "gitleaks"], fetch0=True, parity="ci-only"),
    "secrets-selftest": dict(
        targets=["secrets-selftest"], minutes=10, if_=IF_FULL, setup=[], installers=["gitleaks"], parity="ci-only"),
    "all-green": dict(
        targets=["needs-green"], minutes=5, if_=IF_ALL_GREEN, setup=[], installers=[], parity="ci-only"),
}

# Contract section 7, publisher table: workflow file -> exact scope its `tests` job passes.
CALLERS = {
    "publish-npm.yml": "taxonomy,go,ts,web",
    "publish-maven.yml": "java",
    "verify-go-release.yml": "taxonomy,go",
}

# Contract section 2: recipe lines, one per line, a leading @ ignored.
RECIPES = {
    "vet": ["cd go && go vet ./..."],
    "go-unreleased": ["./scripts/tag-hygiene.sh unreleased-go"],
    "taxonomy": ["python3 scripts/taxonomy-parity.py"],
    "changelog-order": ["./scripts/changelog-hygiene.sh order"],
    "changelog-go-tagged": ["./scripts/changelog-hygiene.sh go-tagged"],
    "doc-claims": ["python3 scripts/check-doc-claims.py"],
    "plugin-references": ["python3 claude-plugin/scripts/sync-references.py --check"],
    "todo-hygiene": ["python3 scripts/todo_hygiene.py"],
    "claude-md": ["python3 scripts/claude_md_hygiene.py"],
    "pinned-actions": ["./scripts/workflow-hygiene.sh"],
    "idtoken-guard": ["python3 scripts/workflow-idtoken-guard.py"],
    "workflow-lint": ["python3 scripts/workflow_preflight.py lint"],
    "workflow-parity": ["python3 scripts/workflow_preflight.py parity", "python3 scripts/workflow_preflight.py caches"],
    "contract-parity": ["python3 scripts/contract-parity.py"],
    "build-go": ["cd go && go build ./..."],
    "test-go": ["cd go && go test ./..."],
    "dudect-go": ["cd go && go test -tags dudect -run Dudect -count=1 -timeout 8m ./..."],
    "test-go-addons": ["./scripts/go-addons.sh test"],
    "build-go-examples": ["./scripts/go-addons.sh examples"],
    "test-ts": ["cd ts && npm ci", "cd ts && npm run typecheck", "cd ts && npm test"],
    "dudect-ts": ["lscpu 2>/dev/null | grep -E 'Model name|Vendor ID' || true", "cd ts && npm run dudect"],
    "test-web": ["cd ts && npm ci", "cd ts && npm run build", "cd web && npm ci",
                 "cd web && npm run build -w @realm-id/web", "cd web && npm run typecheck", "cd web && npm test"],
    "test-java": ["cd java && ./gradlew test --no-daemon"],
    "dudect-java": ["lscpu 2>/dev/null | grep -E 'Model name|Vendor ID' || true", "cd java && ./gradlew dudect --no-daemon"],
    "test-mcp": ["cd mcp && npm ci", "cd mcp && npm test"],
}

SCRIPT_TESTS_LINES = [
    "python3 scripts/test_workflow_preflight.py",
    "python3 scripts/test_command_calls.py",
    "python3 scripts/test_hookaudit.py",
    "python3 scripts/test_todo_hygiene.py",
    "python3 scripts/test_check_quickstart.py",
    "python3 scripts/claude_md_hygiene.py --self-test",
    "./scripts/workflow-hygiene.sh --self-test",
    "python3 scripts/workflow-idtoken-guard.py --self-test",
    "./scripts/changelog-hygiene.sh --self-test",
    "python3 scripts/contract-parity.test.py",
    "bash scripts/git-env-leak.test.sh",
    "bash scripts/release-check.test.sh",
    "bash scripts/tag-hygiene.test.sh",
]
GATE_TESTS_ALWAYS = ["python3 scripts/test_ci_gate.py", "python3 scripts/test_pre_push_hook.py",
                     "python3 scripts/test_go_addons.py"]
GATE_TESTS_WITH_TAG_GATE = ["python3 scripts/test_tag_gate.py", "python3 scripts/test_require_green.py",
                            "bash scripts/pre-push.test.sh"]

# What counts as a suite. Each alternative has its own self-test below (SELF_TEST_LINES).
SUITE_PATTERNS = {
    "tests dir": re.compile(r"(?<![\w./-])tests/[\w./-]+"),
    "test_ script": re.compile(r"(?<![\w-])scripts/test_[\w./-]+"),
    "_test.sh script": re.compile(r"[\w./-]*_test\.sh\b"),
    ".test.sh script": re.compile(r"[\w./-]*\.test\.sh\b"),
    ".test.py script": re.compile(r"[\w./-]*\.test\.py\b"),
    "selftest argument": re.compile(r"(?<=\s)selftest(?=\s|$)"),
    "--self-test": re.compile(r"(?<=\s)--self-test(?=\s|$)"),
    "go test": re.compile(r"\bgo\s+test\b"),
    "npm test": re.compile(r"\bnpm\s+test\b"),
    "npm run dudect": re.compile(r"\bnpm\s+run\s+dudect\b"),
    "gradlew test": re.compile(r"\bgradlew\s+test\b"),
    "gradlew dudect": re.compile(r"\bgradlew\s+dudect\b"),
    "go-addons.sh test": re.compile(r"go-addons\.sh\s+test\b"),
}
SELF_TEST_LINES = {
    "tests dir": "tests/run_x.py",
    "test_ script": "python3 scripts/test_x.py",
    "_test.sh script": "./scripts/x_test.sh",
    ".test.sh script": "bash scripts/x.test.sh",
    ".test.py script": "python3 scripts/x.test.py",
    "selftest argument": "./scripts/x.sh selftest",
    "--self-test": "./scripts/x.sh --self-test",
    "go test": "cd go && go test ./...",
    "npm test": "cd ts && npm test",
    "npm run dudect": "cd ts && npm run dudect",
    "gradlew test": "cd java && ./gradlew test --no-daemon",
    "gradlew dudect": "cd java && ./gradlew dudect --no-daemon",
    "go-addons.sh test": "./scripts/go-addons.sh test",
}
# The hook's own commands: none of these may be flagged.
NOT_SUITES = ["cd go && go vet ./...", "cd go && go build ./...", "python3 scripts/check_secrets.py --root .",
              "python3 scripts/tag_gate.py --root . --repo Realm-ID/sdk",
              "python3 scripts/workflow_preflight.py parity", "./scripts/changelog-hygiene.sh order",
              "make secrets-selftest", "./scripts/go-addons.sh published gsm", "./scripts/go-addons.sh list",
              "python3 claude-plugin/scripts/sync-references.py --check", "python3 scripts/todo_hygiene.py",
              "python3 scripts/contract-parity.py", "./scripts/tag-hygiene.sh unreleased-go",
              "./scripts/release-check.sh go 0.0.0"]

COMPARED = set()          # distinct make targets this run compared against something
COMPARISONS = [0]


def note(*targets):
    COMPARED.update(targets)
    COMPARISONS[0] += len(targets)


# ---------- readers: every one fails with a message naming what is missing ----------

def need_file(path, what=None):
    if not os.path.exists(path):
        raise AssertionError(f"{what or os.path.relpath(path, ROOT)} does not exist")
    return path


def read_text(path):
    need_file(path)
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def load_yaml(path):
    try:
        data = yaml.safe_load(read_text(path))
    except yaml.YAMLError as e:
        raise AssertionError(f"{os.path.relpath(path, ROOT)} is not valid YAML: {e}")
    if not isinstance(data, dict) or not isinstance(data.get("jobs"), dict) or not data["jobs"]:
        raise AssertionError(f"{os.path.relpath(path, ROOT)} has no jobs")
    return data


def ci_jobs():
    return load_yaml(CI_YML)["jobs"]


def load_json(path):
    try:
        return json.loads(read_text(path))
    except ValueError as e:
        raise AssertionError(f"{os.path.relpath(path, ROOT)} is not valid JSON: {e}")


def parity_json():
    return load_json(PARITY)


def parity_jobs():
    jobs = parity_json().get("jobs")
    assert isinstance(jobs, dict), ".workflow-preflight.json has no `jobs` object"
    return jobs


def make_list(name, root=ROOT):
    """The words of a Makefile variable as make itself expands them (no regex on the text).
    Works on make 3.81 (no --eval): the print rule comes in on stdin as a second makefile."""
    need_file(os.path.join(root, "Makefile"), "Makefile")
    cmd = ["make", "-s", "-C", root, "-f", "Makefile", "-f", "/dev/stdin", f"print-{name}"]
    r = subprocess.run(cmd, capture_output=True, text=True, input="print-%: ; @echo $($*)\n", env=clean_env())
    assert r.returncode == 0, f"reading {name} through make failed (rc {r.returncode}): {r.stderr.strip()[:200]}"
    words = r.stdout.split()
    assert words, f"Makefile variable {name} is undefined or empty (make said {r.stderr.strip()[:200]!r})"
    return words


def clean_env(**extra):
    """The ambient environment minus what could change what make or git does: git's local vars
    (this file may run inside a hook) and the make family. LANGUAGE/VERSION/TAG are make inputs here."""
    out = subprocess.run(["git", "rev-parse", "--local-env-vars"], capture_output=True, text=True)
    drop = set(out.stdout.split()) | {"MAKEFLAGS", "MFLAGS", "GNUMAKEFLAGS", "MAKEFILES", "MAKEOVERRIDES",
                                      "MAKELEVEL", "TAG", "VERSION", "LANGUAGE"}
    env = {k: v for k, v in os.environ.items() if k not in drop and not k.startswith("PUSH_")}
    env.update(extra)
    return env


def checks():
    return make_list("CHECKS")


def prepush_checks():
    return make_list("PREPUSH_CHECKS")


def ci_only():
    return make_list("CI_ONLY_CHECKS")


def local_checks():
    return make_list("LOCAL_CHECKS")


def job_make_targets(job):
    return [m.group(1) for s in job.get("steps", []) if "run" in s
            for m in [MAKE_STEP.fullmatch(s["run"].strip())] if m]


def targets_called():
    called = []
    for jid, job in ci_jobs().items():
        for step in job.get("steps", []):
            if "run" not in step:
                continue
            name, body = step.get("name", ""), step["run"].strip()
            m = MAKE_STEP.fullmatch(body)
            if m:
                called.append(m.group(1))
            elif not name.startswith(PLUMBING_PREFIX):
                raise AssertionError(
                    f"ci.yml job {jid} step {name or body.splitlines()[0]!r} is not `make <target>`; move the "
                    "check into the Makefile (or name it 'install pinned ...' if it only installs a pinned tool)")
    assert called, "ci.yml has no `make <target>` steps"
    return called


def has_target(text, t):
    return re.search(rf"^{re.escape(t)}\s*:(?!=)", text, re.M) is not None


def makefile_text():
    return read_text(MAKEFILE)


def target_recipe(text, target):
    m = re.search(rf"^{re.escape(target)}\s*:([^\n]*)\n((?:\t[^\n]*\n|[ \t]*\n)*)", text, re.M)
    assert m, f"no Makefile target {target!r}"
    return m.group(1), m.group(2)


def recipe_lines(target):
    """The recipe's lines, blank ones dropped, a leading @ removed."""
    return [l.strip().lstrip("@").strip() for l in target_recipe(makefile_text(), target)[1].splitlines() if l.strip()]


def triggers(wf):
    return wf.get("on", wf.get(True)) or {}   # PyYAML reads the bare key `on` as True


def as_list(v):
    return [v] if isinstance(v, str) else (v or [])


def strip_expr(s):
    """`${{ x }}` or bare `x`, whitespace trimmed."""
    s = str(s).strip()
    m = re.fullmatch(r"\$\{\{\s*(.*?)\s*\}\}", s, re.S)
    return m.group(1) if m else s


# ---------- pure helpers, each with its own planted-failure test ----------

def scope_problems(scope):
    """Why a caller's scope string would misbehave. A misspelled word skips every job."""
    if not isinstance(scope, str) or not scope.strip():
        return ["empty scope: the call would be a full run"]
    words = scope.split(",")
    bad = [w for w in words if w not in SCOPE_WORDS]
    return [f"unknown scope word {w!r}" for w in bad]


def fail_open_problems(jobs, allowed_job_ifs):
    """(examined, problems): a job or step that may fail open (`continue-on-error`) or may not run
    (`if`). allowed_job_ifs maps job id -> the one exact `if` it may carry (None = no `if`)."""
    examined, problems = 0, []
    for jid, job in jobs.items():
        examined += 1
        if "continue-on-error" in job:
            problems.append(f"job {jid} has continue-on-error")
        want = allowed_job_ifs.get(jid)
        have = job.get("if")
        if have is None and want is not None:
            problems.append(f"job {jid} has no `if` (want {want!r})")
        elif have is not None and str(have).strip() != want:
            problems.append(f"job {jid} `if` is {have!r}, want {want!r}")
        for i, step in enumerate(job.get("steps", [])):
            examined += 1
            what = step.get("name") or step.get("run") or step.get("uses") or i
            if "continue-on-error" in step:
                problems.append(f"job {jid} step {what!r} has continue-on-error")
            if "if" in step:
                problems.append(f"job {jid} step {what!r} has an `if`: {step['if']!r}")
    return examined, problems


# ---------- the hook-reach walk, usable on a fixture directory ----------

def suite_refs(text):
    """(pattern name, matched text) for every suite reference in recipe text."""
    found = []
    for name, pat in SUITE_PATTERNS.items():
        for m in pat.finditer(text):
            found.append((name, m.group(0)))
    return found


def file_suite_refs(text):
    """Suite references in a script's text, skipping lines whose first non-blank character is `#`.
    Returns (lines examined, refs as (line number, pattern name, matched text))."""
    refs, examined = [], 0
    for n, line in enumerate(text.splitlines(), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        examined += 1
        refs.extend((n, name, s) for name, s in suite_refs(line))
    return examined, refs


def make_db_prereqs(root):
    r = subprocess.run(["make", "-s", "-C", root, "-pqRr"], capture_output=True, text=True, env=clean_env())
    graph = {}
    for line in r.stdout.splitlines():
        m = re.match(r"^([\w][\w.-]*)\s*:(?!=)\s*(.*)$", line)
        if m:
            graph.setdefault(m.group(1), set()).update(m.group(2).split("|")[0].split())
    assert graph, f"`make -pqRr` listed no rules (rc {r.returncode}): {r.stderr[:200]}"
    return graph


def walk_hook(root, roots):
    """Targets reachable from the roots, and the suite references their recipes contain.
    Reachability: make's rule database plus `$(MAKE) x` calls inside recipes. Recipe text: the
    dry run `make -n -B <root>` (make expands the variables and lists prerequisites' recipes).
    release-check gets LANGUAGE and VERSION, as the hook passes them."""
    text = read_text(os.path.join(root, "Makefile"))
    graph = make_db_prereqs(root)
    for r_ in roots:
        assert r_ in graph or has_target(text, r_), f"no Makefile target {r_!r}"
    seen, stack = set(), list(roots)
    while stack:
        t = stack.pop()
        if t in seen:
            continue
        seen.add(t)
        stack.extend(graph.get(t, ()))
        if has_target(text, t):
            body = target_recipe(text, t)[1]
            stack.extend(re.findall(r"\$\(MAKE\)(?:\s+-\S+)*\s+([a-z][\w-]*)", body))
    refs = []
    for r_ in roots:
        dry = subprocess.run(["make", "-n", "-B", "-C", root, r_, "LANGUAGE=go", "VERSION=0.0.0"],
                             capture_output=True, text=True, env=clean_env())
        assert dry.returncode == 0, f"`make -n -B {r_}` failed: {dry.stderr.strip()[:200]}"
        refs.extend((r_, n, s) for n, s in suite_refs(dry.stdout))
    return seen, refs


# ======================= Makefile lists =======================

class Lists(unittest.TestCase):
    def test_lists_come_from_make_and_an_undefined_list_is_loud(self):
        """The helper expands through make (continuation, derived list) and refuses an empty or
        undefined variable instead of returning []."""
        os.makedirs(SCRATCH, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=SCRATCH) as d:
            with open(os.path.join(d, "Makefile"), "w", encoding="utf-8") as fh:
                fh.write("A := a b \\\n  c\nB := x\nC := $(A) $(B)\nE :=\nfoo:\n\t@true\n")
            self.assertEqual(make_list("A", d), ["a", "b", "c"])
            self.assertEqual(make_list("C", d), ["a", "b", "c", "x"])
            for name in ("E", "NOPE"):
                with self.assertRaises(AssertionError, msg=f"{name} was accepted"):
                    make_list(name, d)

    def test_the_lists_are_defined(self):
        for name in ("PREPUSH_CHECKS", "LOCAL_CHECKS", "CI_ONLY_CHECKS", "CHECKS", "TAG_PUSH_CHECKS", "REPO_SLUG"):
            self.assertTrue(make_list(name), name)

    def test_the_three_lists_are_disjoint_and_checks_is_prepush_plus_ci_only(self):
        pre, ci, loc, chk = prepush_checks(), ci_only(), local_checks(), checks()
        note(*pre, *ci, *loc)
        print(f"  lists: PREPUSH_CHECKS={len(pre)} CI_ONLY_CHECKS={len(ci)} LOCAL_CHECKS={len(loc)} "
              f"CHECKS={len(chk)}")
        self.assertGreater(len(pre) + len(ci) + len(loc), 0)
        for a, b, an, bn in ((pre, ci, "PREPUSH_CHECKS", "CI_ONLY_CHECKS"),
                             (pre, loc, "PREPUSH_CHECKS", "LOCAL_CHECKS"),
                             (ci, loc, "CI_ONLY_CHECKS", "LOCAL_CHECKS")):
            self.assertFalse(set(a) & set(b), f"{an} and {bn} share {sorted(set(a) & set(b))}")
        for name, lst in (("PREPUSH_CHECKS", pre), ("CI_ONLY_CHECKS", ci), ("LOCAL_CHECKS", loc)):
            self.assertEqual(len(lst), len(set(lst)), f"{name} repeats a target")
        self.assertEqual(len(chk), len(pre) + len(ci), (len(chk), len(pre), len(ci)))
        self.assertEqual(set(chk), set(pre) | set(ci), "CHECKS is not PREPUSH_CHECKS + CI_ONLY_CHECKS")
        self.assertFalse(set(loc) & set(chk), "LOCAL_CHECKS is laptop-only and must stay out of CHECKS")

    def test_the_members_match_the_contract(self):
        pre, ci, loc = prepush_checks(), ci_only(), local_checks()
        self.assertEqual(pre, PREPUSH_EXPECTED, "PREPUSH_CHECKS members, in the contract's order")
        self.assertEqual(sorted(ci), sorted(CI_ONLY_EXPECTED), "CI_ONLY_CHECKS members")
        for t in LOCAL_REQUIRED:
            self.assertIn(t, loc, f"LOCAL_CHECKS lacks {t}")
        self.assertFalse(set(loc) - set(LOCAL_REQUIRED) - set(LOCAL_OPTIONAL),
                         f"LOCAL_CHECKS has unexpected members {sorted(set(loc) - set(LOCAL_REQUIRED) - set(LOCAL_OPTIONAL))}")
        text = makefile_text()
        for t in pre + ci + loc:
            self.assertTrue(has_target(text, t), f"no Makefile target {t!r}")

    def test_tag_push_checks_and_repo_slug(self):
        self.assertEqual(make_list("TAG_PUSH_CHECKS"), [t for t in local_checks() if t != "contract-parity"])
        self.assertEqual(make_list("REPO_SLUG"), [REPO_SLUG])

    def test_every_target_is_phony(self):
        makefile_text()
        # make's own database lists .PHONY already expanded, so `.PHONY: $(CHECKS)` counts.
        db = subprocess.run(["make", "-s", "-C", ROOT, "-pqRr"], capture_output=True, text=True, env=clean_env()).stdout
        phony = set(" ".join(re.findall(r"^\.PHONY\s*:(.*)$", db, re.M)).split())
        want = set(prepush_checks() + ci_only() + local_checks()) | {
            "prepush", "check", "tools-gitleaks", "release-check", "install-hooks", "mcp-test", "mcp-dev"}
        note(*want)
        self.assertFalse(want - phony, f"not .PHONY: {sorted(want - phony)}")

    def test_the_recipes_are_the_contracts(self):
        examined = 0
        for target, lines in RECIPES.items():
            self.assertEqual(recipe_lines(target), lines, f"recipe of `{target}`")
            examined += 1
            note(target)
        self.assertEqual(examined, len(RECIPES))
        self.assertGreater(examined, 20)

    def test_script_tests_and_gate_tests_recipes_are_exact(self):
        self.assertEqual(recipe_lines("script-tests"), SCRIPT_TESTS_LINES, "script-tests")
        want = list(GATE_TESTS_ALWAYS)
        if "tag-gate" in local_checks():       # the tag gate is one commit that can be reverted alone
            want += GATE_TESTS_WITH_TAG_GATE
        self.assertEqual(recipe_lines("gate-tests"), want, "gate-tests")
        note("script-tests", "gate-tests")

    def test_recipes_never_use_the_hook_s_variables(self):
        text = makefile_text()
        for bad in ("$(TAG)", "$(PUSH_TAG_COUNT)", "$(PUSH_KIND)"):
            self.assertNotIn(bad, text, f"the Makefile uses {bad}: make would read it from the environment")

    def test_release_check_usage_names_the_six_languages_and_install_hooks_says_prepush(self):
        text = makefile_text()
        self.assertIn("LANGUAGE={go|ts|java|web|gsm|redis} VERSION=x.y.z", text)
        lines = recipe_lines("install-hooks")
        self.assertEqual(len(lines), 2, lines)
        self.assertEqual(lines[0], "git config core.hooksPath .githooks")
        self.assertIn("core.hooksPath -> .githooks (pre-push now runs 'make prepush')", lines[1])

    def test_the_header_comments_no_longer_describe_make_check(self):
        examined = 0
        for line in makefile_text().splitlines():
            if not line.startswith("#"):
                if line.strip():
                    break
                continue
            examined += 1
            if "make check" in line:
                self.assertIn("retired", line, f"a header comment still describes `make check`: {line!r}")
            self.assertNotIn("`check` mirrors", line)
        self.assertGreater(examined, 0, "no header comment examined")

    def test_the_taxonomy_recipe_does_not_write_the_job_summary(self):
        self.assertNotIn("GITHUB_STEP_SUMMARY", "\n".join(recipe_lines("taxonomy")))

    def test_gofmt_fails_on_drift_in_go_and_in_go_secrets_and_passes_when_formatted(self):
        recipe = "\n".join(recipe_lines("gofmt"))
        self.assertIn("gofmt -l .", recipe)
        self.assertIn("gofmt -d .", recipe)
        os.makedirs(SCRATCH, exist_ok=True)
        cases = [("go/x.go", "x.go"), ("go/secrets/gsm/y.go", "y.go")]
        examined = 0
        for rel, base in cases:
            with tempfile.TemporaryDirectory(dir=SCRATCH) as d:
                os.makedirs(os.path.join(d, os.path.dirname(rel)))
                src = os.path.join(d, rel)
                with open(src, "w") as fh:
                    fh.write("package x\n\nfunc F() int { return 1 }\n")
                run = lambda: subprocess.run(["make", "-s", "-C", d, "-f", MAKEFILE, "gofmt"],
                                             capture_output=True, text=True, env=clean_env())
                r = run()
                self.assertEqual(r.returncode, 0, f"a formatted file failed gofmt: {r.stdout + r.stderr}"[:300])
                with open(src, "w") as fh:
                    fh.write("package x\nfunc F()   int {return 1}\n")
                r = run()
                self.assertNotEqual(r.returncode, 0, f"gofmt passed on an unformatted {rel}")
                self.assertIn(base, r.stdout + r.stderr, "gofmt failed without naming the file")
                # gofmt prints a syntax error on stderr and nothing on stdout: that is a failure, not "clean".
                with open(src, "w") as fh:
                    fh.write("package x\n\nfunc F( {\n")
                r = run()
                self.assertNotEqual(r.returncode, 0, f"gofmt passed on a syntax error in {rel}")
                examined += 1
        self.assertEqual(examined, len(cases))
        note("gofmt")


# ======================= ci.yml =======================

class CiYml(unittest.TestCase):
    def test_ci_yml_calls_every_check_and_only_checks(self):
        listed, called = checks(), targets_called()
        text = makefile_text()
        note(*called)
        self.assertFalse(set(called) - set(listed),
                         f"ci.yml calls {sorted(set(called) - set(listed))}, not in CHECKS={listed}")
        self.assertFalse(set(listed) - set(called),
                         f"CHECKS lists {sorted(set(listed) - set(called))}, which ci.yml never calls")
        for t in called:
            self.assertTrue(has_target(text, t), f"no Makefile target {t!r}")

    def test_triggers_have_no_paths_ignore_no_tag_and_stay_callable(self):
        wf = load_yaml(CI_YML)
        on = triggers(wf)
        self.assertIsInstance(on, dict, "ci.yml has no `on:` triggers")
        for t in ("push", "pull_request", "workflow_call", "workflow_dispatch"):
            self.assertIn(t, on, f"ci.yml `on:` lacks {t}")
        self.assertIn("main", (on["push"] or {}).get("branches") or [], "push does not run on main")
        for t, cfg in on.items():
            cfg = cfg or {}
            self.assertNotIn("paths-ignore", cfg, f"{t} has paths-ignore: a docs-only commit would get no run")
            self.assertNotIn("tags", cfg, f"{t} has a tag trigger: ci.yml must not run on tag pushes")
            self.assertNotIn("tags-ignore", cfg, f"{t} has tags-ignore")
        self.assertNotIn("paths-ignore", read_text(CI_YML), "paths-ignore appears in ci.yml")

    def test_scope_is_a_workflow_call_input_only(self):
        on = triggers(load_yaml(CI_YML))
        scope = ((on.get("workflow_call") or {}).get("inputs") or {}).get("scope")
        self.assertIsInstance(scope, dict, "workflow_call has no `scope` input")
        self.assertEqual(scope.get("type"), "string")
        self.assertEqual(scope.get("default"), "")
        dispatch_inputs = (on.get("workflow_dispatch") or {}).get("inputs") or {}
        self.assertNotIn("scope", dispatch_inputs,
                         "workflow_dispatch has a `scope` input: a manual run counts for the tag gate, so it must be a full run")

    def test_concurrency_never_cancels_a_run_on_main(self):
        conc = load_yaml(CI_YML).get("concurrency")
        self.assertIsInstance(conc, dict, "ci.yml has no top-level `concurrency:`")
        norm = lambda s: re.sub(r"\s+", "", str(s))
        want_group = ("ci-${{ github.workflow }}-${{ github.event_name == 'pull_request' && github.ref || "
                      "format('{0}-{1}', github.ref, github.sha) }}")
        self.assertEqual(norm(conc.get("group")), norm(want_group), f"concurrency.group is {conc.get('group')!r}")
        self.assertEqual(norm(conc.get("cancel-in-progress")), norm("${{ github.event_name == 'pull_request' }}"),
                         f"cancel-in-progress is {conc.get('cancel-in-progress')!r}: runs on main must never be cancelled")

    def test_permissions_shell_runner_timeouts_and_checkouts(self):
        wf = load_yaml(CI_YML)
        self.assertEqual(wf.get("permissions"), {"contents": "read"}, "top-level permissions")
        self.assertEqual((wf.get("defaults") or {}).get("run", {}).get("shell"), "bash",
                         "ci.yml needs a top-level `defaults: run: shell: bash` (the implicit shell has no pipefail)")
        self.assertEqual(wf.get("name"), "CI")
        examined = 0
        for jid, job in wf["jobs"].items():
            examined += 1
            self.assertEqual(job.get("runs-on"), "ubuntu-24.04", f"job {jid} runs-on")
            self.assertTrue(job.get("timeout-minutes"), f"job {jid} has no timeout-minutes")
            self.assertNotIn("defaults", job, f"job {jid} sets its own defaults (working directory)")
            checkouts = 0
            for s in job.get("steps", []):
                self.assertNotIn("working-directory", s, f"job {jid} has a step with its own working-directory")
                uses = str(s.get("uses", ""))
                if uses:
                    self.assertTrue(SHA40.match(uses.split("@")[1]) if "@" in uses else False,
                                    f"job {jid}: {uses} is not pinned to a full SHA")
                if uses.startswith("actions/checkout@"):
                    checkouts += 1
                    self.assertIs((s.get("with") or {}).get("persist-credentials"), False,
                                  f"job {jid}: checkout must set persist-credentials: false")
            self.assertEqual(checkouts, 1, f"job {jid} must have exactly one checkout")
        self.assertGreater(examined, 0)
        self.assertNotIn("working-directory", read_text(CI_YML))
        st = wf["jobs"].get("script-tests")
        self.assertIsNotNone(st, "ci.yml has no job `script-tests`")
        self.assertNotIn("GH_TOKEN", json.dumps(st), "script-tests must not carry GH_TOKEN")

    def test_job_table_ids_timeouts_make_steps_and_fetch_depth(self):
        jobs = ci_jobs()
        self.assertEqual(sorted(jobs), sorted(JOBS), "ci.yml job ids")
        examined = 0
        for jid, spec in JOBS.items():
            job = jobs[jid]
            got = job_make_targets(job)
            want = spec["targets"]
            self.assertEqual(sorted(got) if not spec.get("ordered", True) else got,
                             sorted(want) if not spec.get("ordered", True) else want, f"job {jid} make steps")
            self.assertEqual(job.get("timeout-minutes"), spec["minutes"], f"job {jid} timeout-minutes")
            depth = [s for s in job.get("steps", []) if str(s.get("uses", "")).startswith("actions/checkout@")]
            fd = (depth[0].get("with") or {}).get("fetch-depth") if depth else "no checkout"
            if spec.get("fetch0"):
                self.assertEqual(fd, 0, f"job {jid}: checkout needs fetch-depth: 0")
            note(*want)
            examined += 1
        self.assertEqual(examined, 12)

    def test_job_ifs_are_exactly_the_contracts_and_nothing_else_may_skip_or_fail_open(self):
        jobs = ci_jobs()
        allowed = {jid: spec["if_"] for jid, spec in JOBS.items()}
        examined, problems = fail_open_problems(jobs, allowed)
        print(f"  fail-open scan: {examined} jobs and steps examined")
        self.assertFalse(problems, "; ".join(problems))
        self.assertGreater(examined, 40, "too few jobs and steps examined")
        for job in jobs.values():
            self.assertNotIn("changelogs", str(job.get("if", "")), "the `changelogs` scope word is gone")

    def test_the_fail_open_scan_catches_each_planted_fault(self):
        base = {"a": {"if": "X", "steps": [{"run": "make a"}]}}
        for label, jobs in (
            ("job continue-on-error", {"a": {"if": "X", "continue-on-error": True, "steps": []}}),
            ("step continue-on-error", {"a": {"if": "X", "steps": [{"run": "x", "continue-on-error": True}]}}),
            ("step if", {"a": {"if": "X", "steps": [{"run": "x", "if": "always()"}]}}),
            ("job if differs", {"a": {"if": "Y", "steps": []}}),
            ("job if missing", {"a": {"steps": []}}),
        ):
            with self.subTest(fault=label):
                _, problems = fail_open_problems(jobs, {"a": "X"})
                self.assertTrue(problems, f"{label} was not caught")
        ex, problems = fail_open_problems(base, {"a": "X"})
        self.assertEqual((ex, problems), (2, []))

    def test_setup_versions_and_toolchains_per_job(self):
        jobs = ci_jobs()
        examined = 0
        for jid, spec in JOBS.items():
            self.assertIn(jid, jobs, f"ci.yml has no job `{jid}`")
            steps = jobs[jid].get("steps", [])
            setups = [str(s["uses"]).split("@")[0].split("/")[-1] for s in steps
                      if "uses" in s and not str(s["uses"]).startswith("actions/checkout@")]
            self.assertEqual(setups, spec["setup"], f"job {jid} setup actions")
            for s in steps:
                u, w = str(s.get("uses", "")), (s.get("with") or {})
                if u.startswith("actions/setup-go@"):
                    self.assertEqual(str(w.get("go-version")), "1.27.2", f"job {jid} go-version")
                    if spec.get("go_cache_off"):
                        self.assertIs(w.get("cache"), False, f"job {jid}: setup-go needs cache: false (no go.sum anywhere)")
                if u.startswith("actions/setup-node@"):
                    self.assertEqual(str(w.get("node-version")), spec["node"], f"job {jid} node-version")
                if u.startswith("actions/setup-java@"):
                    self.assertEqual(str(w.get("java-version")), spec["java"], f"job {jid} java-version")
            examined += 1
        self.assertEqual(examined, 12)

    def test_installers_per_job_come_before_every_make_step(self):
        examined = 0
        for jid, spec in JOBS.items():
            self.assertIn(jid, ci_jobs(), f"ci.yml has no job `{jid}`")
            job = ci_jobs()[jid]
            names = [s["name"][len(PLUMBING_PREFIX):] for s in job.get("steps", [])
                     if str(s.get("name", "")).startswith(PLUMBING_PREFIX)]
            self.assertEqual(names, spec["installers"], f"job {jid} installer steps")
            seen_make = None
            for step in job.get("steps", []):
                if "run" not in step:
                    continue
                examined += 1
                if MAKE_STEP.fullmatch(step["run"].strip()):
                    seen_make = seen_make or step["run"].strip()
                elif step.get("name", "").startswith(PLUMBING_PREFIX) and seen_make:
                    self.fail(f"job {jid}: {step['name']!r} comes after `{seen_make}`; install first")
        self.assertGreater(examined, 20, "no run: steps examined")

    def test_every_run_is_make_or_a_named_installer(self):
        examined = 0
        for jid, job in ci_jobs().items():
            for s in job.get("steps", []):
                if "run" in s:
                    examined += 1
                    ok = MAKE_STEP.fullmatch(s["run"].strip()) or str(s.get("name", "")).startswith(PLUMBING_PREFIX)
                    self.assertTrue(ok, f"job {jid}: step {s.get('name') or s['run'][:40]!r} is neither make <target> nor an installer")
        self.assertGreater(examined, 25)

    def test_aggregator_needs_every_job_runs_when_the_scope_is_empty_and_runs_make_needs_green(self):
        jobs = ci_jobs()
        agg = jobs.get(AGGREGATOR)
        self.assertIsNotNone(agg, f"ci.yml has no job `{AGGREGATOR}`")
        self.assertEqual(agg.get("name"), "all green", "the aggregator's check name")
        others = {j for j in jobs if j != AGGREGATOR}
        self.assertEqual(len(others), 11, "the aggregator must wait for the eleven other jobs")
        needs = as_list(agg.get("needs"))
        self.assertEqual(sorted(needs), sorted(others),
                         f"{AGGREGATOR}.needs differs: missing {sorted(others - set(needs))}, extra {sorted(set(needs) - others)}")
        self.assertEqual(str(agg.get("if", "")).strip(), IF_ALL_GREEN)
        steps = agg["steps"]
        self.assertEqual(len(steps), 2, f"{AGGREGATOR} must have exactly two steps (checkout, make needs-green)")
        self.assertTrue(str(steps[0].get("uses", "")).startswith("actions/checkout@"), steps[0])
        run = steps[1]
        self.assertEqual(str(run.get("run", "")).strip(), "make needs-green")
        self.assertEqual((run.get("env") or {}).get("NEEDS_JSON"), "${{ toJSON(needs) }}",
                         f"{AGGREGATOR} must pass NEEDS_JSON through env: {run.get('env')}")

    def test_gitleaks_pin_in_ci_equals_the_vendored_pins_file(self):
        pins = load_json(PINS)
        examined = 0
        for jid in ("script-tests", "secrets-selftest"):
            self.assertIn(jid, ci_jobs(), f"ci.yml has no job `{jid}`")
            step = [s for s in ci_jobs()[jid]["steps"] if s.get("name") == "install pinned gitleaks"]
            self.assertEqual(len(step), 1, f"{jid} needs exactly one step named `install pinned gitleaks`")
            env = step[0].get("env") or {}
            self.assertEqual(env.get("GITLEAKS_VERSION"), pins.get("version"), f"{jid}: GITLEAKS_VERSION vs the pins file")
            self.assertEqual(env.get("GITLEAKS_SHA256"), (pins.get("sha256") or {}).get("linux_x64"),
                             f"{jid}: GITLEAKS_SHA256 vs the pins file linux_x64")
            examined += 1
        self.assertEqual(examined, 2)

    def test_other_tool_pins_match_workflow_preflight_tools(self):
        tools = parity_json().get("tools")
        self.assertIsInstance(tools, dict, ".workflow-preflight.json has no `tools` object")
        jobs = ci_jobs()
        examined = 0
        for tool in ("shellcheck", "actionlint"):
            self.assertIn(tool, tools, f".workflow-preflight.json tools lacks {tool}")
            ver = tools[tool]
            pat = re.compile(rf"(?<![\d.]){re.escape('v')}?{re.escape(ver)}(?![\d.])")
            steps = [s for j in jobs.values() for s in j.get("steps", [])
                     if s.get("name") == f"install pinned {tool}"]
            self.assertEqual(len(steps), 2, f"ci.yml must install {tool} in lint and script-tests (found {len(steps)})")
            for s in steps:
                examined += 1
                blob = json.dumps({"env": s.get("env"), "run": s.get("run"), "with": s.get("with")})
                self.assertRegex(blob, pat, f"`install pinned {tool}` does not carry version {ver}")
        self.assertEqual(examined, 4)


# ======================= the publishers =======================

class Callers(unittest.TestCase):
    def callers(self):
        found = {}
        for path in sorted(glob.glob(os.path.join(WORKFLOWS, "*.yml"))):
            wf = load_yaml(path)
            for jid, job in wf["jobs"].items():
                if str(job.get("uses", "")) == "./.github/workflows/ci.yml":
                    found[os.path.basename(path)] = (wf, jid, job)
        return found

    def test_scope_validator_catches_each_bad_scope(self):
        for bad in ("", "  ", "taxonomy,gos", "go, ts", "changelogs", "Go", None):
            with self.subTest(scope=bad):
                self.assertTrue(scope_problems(bad), f"{bad!r} was accepted")
        self.assertEqual(scope_problems("taxonomy,go,ts,web"), [])

    def test_every_workflow_calling_ci_yml_has_a_valid_scope_and_its_jobs_need_the_call(self):
        found = self.callers()
        print(f"  workflows calling ci.yml: {sorted(found)}")
        self.assertEqual(sorted(found), sorted(CALLERS), "the workflows that call ci.yml")
        for name, (wf, jid, job) in found.items():
            scope = (job.get("with") or {}).get("scope")
            self.assertEqual(scope_problems(scope), [], f"{name}: scope {scope!r}")
            self.assertEqual(scope, CALLERS[name], f"{name}: scope")
            self.assertEqual(jid, "tests", f"{name}: the calling job is `tests`")
            others = {k: v for k, v in wf["jobs"].items() if k != jid}
            self.assertTrue(others, f"{name} has no publishing job")
            for k, v in others.items():
                self.assertIn(jid, as_list(v.get("needs")), f"{name}: job {k} must need `{jid}`")

    def test_deploy_mcp_does_not_call_ci_yml(self):
        self.assertNotIn("deploy-mcp.yml", self.callers())
        self.assertNotIn("ci.yml", read_text(os.path.join(WORKFLOWS, "deploy-mcp.yml")))

    def test_publishers_never_call_a_make_target_that_runs_npm_ci(self):
        examined = 0
        for name in ("publish-npm.yml", "publish-maven.yml", "verify-go-release.yml"):
            for jid, job in load_yaml(os.path.join(WORKFLOWS, name))["jobs"].items():
                for s in job.get("steps", []):
                    examined += 1
                    self.assertIsNone(re.search(r"\bmake\s+(test-ts|test-web|test-mcp|dudect-ts)\b", str(s.get("run", ""))),
                                      f"{name}:{jid} runs a make target that does `npm ci` where the id-token guard cannot see it")
        self.assertGreater(examined, 10)


class VerifyGoRelease(unittest.TestCase):
    def steps(self):
        steps = load_yaml(VERIFY_GO_YML)["jobs"]["verify"]["steps"]
        by = {s.get("name"): s for s in steps if s.get("name")}
        by.update({s["id"]: s for s in steps if s.get("id")})
        return by

    def test_the_tag_step_asks_tag_hygiene_which_rule_applies(self):
        tag = self.steps().get("tag")
        self.assertIsNotNone(tag, "verify-go-release.yml has no step with id `tag`")
        lines = [l.strip() for l in tag["run"].splitlines()]
        a = [i for i, l in enumerate(lines) if l == 'rule=$(./scripts/tag-hygiene.sh core-version "$REF")']
        b = [i for i, l in enumerate(lines) if re.fullmatch(r'echo "core=\$rule"\s*>>\s*"\$GITHUB_OUTPUT"', l)]
        self.assertEqual(len(a), 1, "the `tag` step lacks `rule=$(./scripts/tag-hygiene.sh core-version \"$REF\")` on its own line")
        self.assertEqual(len(b), 1, 'the `tag` step lacks echo "core=$rule" >> "$GITHUB_OUTPUT"')
        self.assertLess(a[0], b[0], "the core output is written before the rule is read")
        self.assertNotIn("${REF#go/v}", tag["run"].replace('"want=${REF#go/v}"', ""),
                         "the tag step strips only go/v for something other than `want`")

    def test_the_changelog_step_uses_go_tag_with_the_resolved_ref(self):
        s = self.steps().get("The released version has a changelog entry")
        self.assertIsNotNone(s, "no step named `The released version has a changelog entry`")
        self.assertEqual(s["run"].strip(), './scripts/changelog-hygiene.sh go-tag "${{ steps.tag.outputs.ref }}"')
        self.assertEqual(strip_expr(s.get("if", "")), "always() && steps.tag.outcome == 'success'")

    def test_the_const_steps_run_only_when_the_rule_is_compare(self):
        examined = 0
        for name in ("Read the const", "Assert they match"):
            s = self.steps().get(name)
            self.assertIsNotNone(s, f"no step named {name!r}")
            self.assertIn("steps.tag.outputs.core == 'compare'", str(s.get("if", "")), f"{name!r} if")
            self.assertIn("always()", str(s.get("if", "")), f"{name!r} must keep its present condition")
            examined += 1
        self.assertEqual(examined, 2)

    def test_annotated_and_immutable_steps_are_unchanged(self):
        examined = 0
        for name in ("The tag is annotated", "The tag has not been re-pointed since publication"):
            s = self.steps().get(name)
            self.assertIsNotNone(s, f"no step named {name!r}")
            self.assertNotIn("core", str(s.get("if", "")), f"{name!r} must not depend on the core rule")
            examined += 1
        self.assertEqual(examined, 2)


# ======================= parity config =======================

class Parity(unittest.TestCase):
    def test_local_gate_is_make_prepush(self):
        self.assertEqual(parity_json().get("local_gate"), "make prepush")

    def test_the_jobs_object_has_exactly_the_twelve_ci_entries_and_no_marker_or_stale_keys(self):
        jobs = parity_jobs()
        ci_keys = sorted(k for k in jobs if k.startswith("ci.yml:"))
        self.assertEqual(ci_keys, sorted(f"ci.yml:{j}" for j in JOBS), "ci.yml:* keys")
        self.assertFalse([k for k in jobs if k.startswith("workflow-hygiene.yml:")], "workflow-hygiene.yml:* entries")
        self.assertNotIn("ci.yml:changelogs", jobs)
        marked = [k for k, v in jobs.items() if "marker" in v]
        self.assertFalse(marked, f"entries still carry a `marker`: {marked}")

    def test_each_job_has_the_contracts_parity_entry(self):
        jobs = parity_jobs()
        examined = 0
        for jid, spec in JOBS.items():
            e = jobs.get(f"ci.yml:{jid}")
            self.assertTrue(e, f".workflow-preflight.json has no entry for ci.yml:{jid}")
            if spec["parity"] == "ci-only":
                self.assertEqual(e.get("waiver"), "ci-only", f"ci.yml:{jid}: {e}")
                self.assertNotIn("local", e)
                reason = e.get("reason", "")
                self.assertGreaterEqual(len(reason), 20, f"ci.yml:{jid} waiver reason is shorter than 20 chars")
                for t in spec["targets"]:
                    self.assertIn(f"make {t}", reason, f"the waiver for ci.yml:{jid} must name `make {t}`")
            else:
                self.assertEqual({k: v for k, v in e.items() if k in ("local", "waiver")}, spec["parity"], f"ci.yml:{jid}")
            examined += 1
        self.assertEqual(examined, 12)

    def test_hook_set_is_exactly_the_jobs_the_parity_config_marks_local(self):
        pre = set(prepush_checks())
        jobs, parity = ci_jobs(), parity_jobs()
        local_targets, n_local, n_waived = set(), 0, 0
        for jid, job in jobs.items():
            e = parity.get(f"ci.yml:{jid}")
            self.assertTrue(e, f".workflow-preflight.json has no entry for ci.yml:{jid}")
            targets = set(job_make_targets(job))
            if "local" in e:
                n_local += 1
                self.assertTrue(targets <= pre, f"local job {jid} runs {sorted(targets - pre)}, not in PREPUSH_CHECKS")
                local_targets |= targets
            else:
                n_waived += 1
                self.assertEqual(e.get("waiver"), "ci-only", f"ci.yml:{jid} is neither local nor waived ci-only: {e}")
                self.assertFalse(targets & pre, f"waived job {jid} runs a hook check: {sorted(targets & pre)}")
        print(f"  parity: {len(jobs)} jobs, {n_local} local, {n_waived} waived ci-only")
        self.assertEqual((n_local, n_waived), (3, 9))
        self.assertEqual(local_targets, pre, f"PREPUSH_CHECKS differs from the local jobs' targets: "
                         f"only in list {sorted(pre - local_targets)}, only in jobs {sorted(local_targets - pre)}")
        note(*local_targets)

    def test_ci_only_targets_are_called_waived_and_kept_off_the_hook(self):
        text = makefile_text()
        only, hook = ci_only(), prepush_checks() + local_checks()
        jobs, parity = ci_jobs(), parity_jobs()
        self.assertEqual(len(only), len(CI_ONLY_EXPECTED))
        for t in only:
            note(t)
            self.assertNotIn(t, hook, f"CI-only target {t!r} is also run by the hook")
            self.assertIn(t, targets_called(), f"CI_ONLY_CHECKS lists {t!r}, which ci.yml never calls")
            self.assertTrue(has_target(text, t), f"no Makefile target {t!r}")
            ids = [jid for jid, job in jobs.items() if t in job_make_targets(job)]
            self.assertTrue(ids, f"no ci.yml job runs `make {t}`")
            for jid in ids:
                e = parity.get(f"ci.yml:{jid}")
                self.assertTrue(e and e.get("waiver") == "ci-only",
                                f"ci.yml:{jid} (runs `make {t}`) needs a `waiver: ci-only`")
                self.assertIn(f"make {t}", e.get("reason", ""), f"the waiver for ci.yml:{jid} must name `make {t}`")

    def test_the_mcp_job_keeps_node_22_and_the_publishers_keep_theirs(self):
        ov = parity_json().get("toolchain_overrides") or {}
        e = ov.get("ci.yml:mcp")
        self.assertTrue(e, "toolchain_overrides lacks ci.yml:mcp")
        self.assertEqual(str(e.get("node")), "22")
        self.assertGreaterEqual(len(e.get("reason", "")), 20)
        for k in ("publish-npm.yml:publish", "deploy-mcp.yml:deploy"):
            self.assertEqual(str((ov.get(k) or {}).get("node")), "22", f"{k} override")

    def test_release_only_entries_name_the_tag_gate_not_the_old_hook(self):
        jobs = parity_jobs()
        keys = ["publish-maven.yml:publish", "publish-npm.yml:publish", "publish-maven.yml:tests",
                "publish-npm.yml:tests", "verify-go-release.yml:tests", "verify-go-release.yml:verify"]
        examined = 0
        for k in keys:
            e = jobs.get(k)
            self.assertTrue(e, f"parity lacks {k}")
            self.assertEqual(e.get("waiver"), "release-only", k)
            for bad in ("pre-push tag half", "make check", "make self-test"):
                self.assertNotIn(bad, e.get("reason", ""), f"{k}: reason still says {bad!r}")
            if k.endswith((":publish", ":verify")):
                self.assertIn("tag gate", e.get("reason", "").lower(), f"{k}: reason must name the tag gate")
            examined += 1
        self.assertEqual(examined, 6)

    def test_ci_yml_java_is_ci_only_no_longer_opt_in_slow(self):
        e = parity_jobs().get("ci.yml:java") or {}
        self.assertEqual(e.get("waiver"), "ci-only")


# ======================= superseded files =======================

class Retired(unittest.TestCase):
    def test_superseded_files_are_gone(self):
        present = [p for p in SUPERSEDED if os.path.exists(os.path.join(ROOT, p))]
        print(f"  superseded files examined: {len(SUPERSEDED)}")
        self.assertFalse(present, f"superseded files still exist: {present}")


# ======================= make check stub =======================

class Stubs(unittest.TestCase):
    def test_make_check_is_the_retired_stub(self):
        # Dry run first: it prints the recipe without running it. Today `make check` is the real
        # gate, and a test must never start that. Only a recipe that already holds the stub text runs.
        dry = subprocess.run(["make", "-n", "-C", ROOT, "check"], capture_output=True, text=True, env=clean_env())
        self.assertIn(RETIRED, dry.stdout, f"`make check` is not the retired stub yet (dry run: "
                      f"{(dry.stdout + dry.stderr)[:160]!r}); not running it")
        r = subprocess.run(["make", "-C", ROOT, "check"], capture_output=True, text=True, env=clean_env())
        self.assertNotEqual(r.returncode, 0, "`make check` must fail")
        self.assertIn(f"make check {RETIRED}", r.stdout + r.stderr, "`make check` message")

    def test_there_is_no_ci_target_and_no_self_test_alias(self):
        r = subprocess.run(["make", "-n", "-C", ROOT, "ci"], capture_output=True, text=True, env=clean_env())
        self.assertNotEqual(r.returncode, 0, "`make ci` exists")
        self.assertIn("No rule to make target", r.stderr)
        text = makefile_text()
        self.assertNotRegex(text, r"(?m)^ci\s*:", "a `ci` target exists")
        self.assertNotRegex(text, r"(?m)^self-test\s*:", "`self-test` was removed with no alias")
        self.assertNotRegex(text, r"(?m)^check\s+ci\s*:", "`check ci:` still shares a rule")


# ======================= the hook runs no suite =======================

class HookReach(unittest.TestCase):
    def test_nothing_the_hook_can_reach_runs_a_suite(self):
        """Roots: PREPUSH_CHECKS, LOCAL_CHECKS, and release-check (tag-gate reaches it through
        Python, where make's dry run cannot see it). The hook's own `make prepush` loop is covered
        by its roots."""
        roots = prepush_checks() + local_checks() + ["release-check"]
        seen, refs = walk_hook(ROOT, roots)
        note(*roots)
        print(f"  walked {len(seen)} targets reachable from {len(roots)} roots")
        self.assertGreaterEqual(len(seen), len(roots))
        self.assertFalse(refs, "the hook reaches a suite: " + "; ".join(
            f"`make {r}` runs {s!r} ({n})" for r, n, s in refs[:5]))
        extra = seen & set(ci_only())
        self.assertFalse(extra, f"the hook reaches CI-only targets {sorted(extra)}")

    def test_release_check_script_runs_no_suite(self):
        """make's dry run cannot see inside release-check.sh, so search the file itself."""
        examined, refs = file_suite_refs(read_text(RELEASE_CHECK_SH))
        print(f"  release-check.sh: {examined} code lines examined")
        self.assertGreater(examined, 50, "too few lines examined")
        self.assertFalse(refs, "release-check.sh runs a suite: " + "; ".join(f"line {n}: {s!r} ({p})" for n, p, s in refs[:5]))

    def test_the_file_search_skips_comments_and_catches_a_planted_call(self):
        text = read_text(RELEASE_CHECK_SH) if os.path.exists(RELEASE_CHECK_SH) else "echo hi\n"
        ex0, refs0 = file_suite_refs("# a comment naming scripts/test_x.py and go test ./...\n  # indented comment: npm test\n")
        self.assertEqual((ex0, refs0), (0, []), "comment lines must be skipped and not counted")
        for name, line in SELF_TEST_LINES.items():
            with self.subTest(pattern=name):
                ex, refs = file_suite_refs(text + "\n" + line + "\n")
                self.assertTrue([r for r in refs if r[1] == name], f"a planted `{line}` was not caught as {name!r}")

    def test_walk_catches_each_suite_pattern_in_a_fixture(self):
        # One self-test per pattern, each through the real walk on a throwaway Makefile.
        self.assertEqual(sorted(SELF_TEST_LINES), sorted(SUITE_PATTERNS), "a pattern has no self-test")
        os.makedirs(SCRATCH, exist_ok=True)
        for name, line in SELF_TEST_LINES.items():
            with self.subTest(pattern=name):
                with tempfile.TemporaryDirectory(dir=SCRATCH) as d:
                    with open(os.path.join(d, "Makefile"), "w", encoding="utf-8") as fh:
                        fh.write(f"root: dep\n\t@true\ndep:\n\t{line}\n")
                    seen, refs = walk_hook(d, ["root"])
                    self.assertIn("dep", seen)
                    self.assertTrue([r for r in refs if r[1] == name],
                                    f"pattern {name!r} did not catch {line!r}: {refs}")

    def test_walk_follows_a_make_call_in_a_recipe(self):
        os.makedirs(SCRATCH, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=SCRATCH) as d:
            with open(os.path.join(d, "Makefile"), "w", encoding="utf-8") as fh:
                fh.write("root:\n\t@$(MAKE) --no-print-directory inner\ninner:\n\t@echo go test ./...\n")
            seen, refs = walk_hook(d, ["root"])
            self.assertIn("inner", seen)
            self.assertTrue(refs, "a suite run by a `$(MAKE) inner` call was not found")

    def test_patterns_do_not_flag_the_hook_s_own_commands(self):
        for line in NOT_SUITES:
            self.assertEqual(suite_refs(line), [], f"{line!r} is wrongly flagged as a suite")
        self.assertGreater(len(NOT_SUITES), 10)
        for name, sample in SELF_TEST_LINES.items():
            self.assertIn(name, [n for n, _ in suite_refs(sample)], f"{sample!r} not caught as {name}")


# ======================= secrets and needs-green =======================

class Scanners(unittest.TestCase):
    def test_secrets_is_laptop_only_and_runs_the_scanner_not_a_suite(self):
        self.assertIn("secrets", local_checks(), "secrets is not in LOCAL_CHECKS")
        self.assertNotIn("secrets", prepush_checks() + ci_only(), "secrets is also in another list")
        text = makefile_text()
        prereqs, recipe = target_recipe(text, "secrets")
        self.assertIn("tools-gitleaks", prereqs.split(), "`secrets` needs the prerequisite tools-gitleaks")
        self.assertIn("python3 scripts/check_secrets.py --root .", recipe)
        self.assertFalse(suite_refs(recipe.replace("scripts/check_secrets.py", "")), "the secrets recipe runs a suite")
        _, tools = target_recipe(text, "tools-gitleaks")
        self.assertIn("python3 scripts/check_secrets.py --install", tools)
        note("secrets", "tools-gitleaks")

    def test_contract_parity_is_laptop_only_and_off_the_tag_push(self):
        self.assertIn("contract-parity", local_checks())
        self.assertNotIn("contract-parity", make_list("TAG_PUSH_CHECKS"))
        self.assertNotIn("contract-parity", ci_only() + prepush_checks())

    def test_secrets_selftest_runs_the_scanner_tests_and_is_ci_only(self):
        self.assertIn("secrets-selftest", ci_only())
        _, recipe = target_recipe(makefile_text(), "secrets-selftest")
        self.assertIn("python3 scripts/test_check_secrets.py", recipe)
        note("secrets-selftest")

    def test_needs_green_is_ci_only_and_never_reached_by_the_hook(self):
        self.assertIn("needs-green", ci_only(), "needs-green is not in CI_ONLY_CHECKS")
        self.assertNotIn("needs-green", prepush_checks() + local_checks())
        _, recipe = target_recipe(makefile_text(), "needs-green")
        self.assertIn("python3 scripts/check_needs_green.py", recipe)
        note("needs-green")

    def _needs_green(self, needs_json):
        need_file(NEEDS_GREEN, "scripts/check_needs_green.py")
        env = {k: v for k, v in os.environ.items() if k != "NEEDS_JSON"}
        if needs_json is not None:
            env["NEEDS_JSON"] = needs_json
        r = subprocess.run([sys.executable, NEEDS_GREEN], capture_output=True, text=True, env=env)
        return r.returncode, r.stdout + r.stderr

    def test_needs_green_checker_fails_closed_and_names_the_job(self):
        rc, out = self._needs_green(None)
        self.assertEqual(rc, 1, f"no NEEDS_JSON must exit 1: {out[:200]}")
        rc, out = self._needs_green("not json")
        self.assertEqual(rc, 1, f"unparseable NEEDS_JSON must exit 1: {out[:200]}")
        rc, out = self._needs_green("{}")
        self.assertEqual(rc, 1, out[:200])
        self.assertIn("examined 0 jobs", out)
        for bad in ("failure", "cancelled", "skipped"):
            rc, out = self._needs_green(json.dumps({"a": {"result": "success"}, "b-job": {"result": bad}}))
            self.assertEqual(rc, 1, f"result {bad!r} must exit 1")
            self.assertTrue("b-job" in out and bad in out, f"output must name the job and {bad!r}: {out[:200]}")
            self.assertNotRegex(out, r"\ba\b.*(failure|cancelled|skipped)", f"the green job was blamed: {out[:200]}")
        rc, out = self._needs_green(json.dumps({k: {"result": "success"} for k in "abc"}))
        self.assertEqual(rc, 0, out[:200])
        self.assertIn("all green: 3 of 3 jobs succeeded", out)


def main():
    suite = unittest.defaultTestLoader.loadTestsFromModule(sys.modules[__name__])
    result = unittest.TextTestRunner(verbosity=1).run(suite)
    print(f"ci gate: compared {len(COMPARED)} distinct make targets ({COMPARISONS[0]} comparisons), "
          f"{result.testsRun - len(result.failures) - len(result.errors)} of {result.testsRun} tests passed")
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
