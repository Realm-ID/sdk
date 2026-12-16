#!/usr/bin/env python3
"""scripts/go-addons.sh: the Go add-on modules (go/secrets/gsm, go/secrets/redis) tested locally
and built the way a user gets them.

The two add-ons are separate Go modules with a `replace` line to the monorepo core. CI never ran
them, and a `replace` line hides a symbol the PUBLISHED core lacks. These tests run the script in
throwaway fixtures: a core, two add-ons, and a local module proxy (GOPROXY=file://...) that serves
a fake published core v0.70.0 into the fixture's OWN GOMODCACHE. Nothing here touches the network
or the shared module cache.

Rules for this file: the script is run as a subprocess and never imported; a missing script is a
red test with a message; a check says how many items it examined and fails on zero; no git is
involved, so no identity is needed.

Usage:  python3 scripts/test_go_addons.py     (needs `go` on PATH)
"""
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SCRIPT = os.path.join(HERE, "go-addons.sh")
SCRATCH = os.path.join(ROOT, ".scratch", "test-go-addons")
CORE = "github.com/Realm-ID/sdk/go"
PUBLISHED = "v0.70.0"
MODULES = ["go/secrets/gsm", "go/secrets/redis"]

# The local core has Hello and Extra; the PUBLISHED fake core has only Hello.
CORE_LOCAL = "package realmid\n\nfunc Hello() string { return \"hello\" }\n\nfunc Extra() string { return \"extra\" }\n"
CORE_PUBLISHED = "package realmid\n\nfunc Hello() string { return \"hello\" }\n"


def addon_go_mod(name, extra=""):
    return (f"module {CORE}/secrets/{name}\n\ngo 1.23\n\nrequire {CORE} {PUBLISHED}\n\n"
            f"replace {CORE} => ../..\n{extra}")


def addon_src(name, call="Hello"):
    return (f"package {name}\n\nimport realmid \"{CORE}\"\n\n"
            f"func Greet() string {{ return realmid.{call}() }}\n")


def addon_test(name, n):
    body = "".join(
        f"func TestCase{i}(t *testing.T) {{ if Greet() == \"\" {{ t.Fatal(\"empty\") }} }}\n" for i in range(n))
    return f"package {name}\n\nimport \"testing\"\n\n{body}"


def go_env(proxy, modcache):
    """A scrubbed environment: only what go needs, the fixture's own module cache, no network."""
    keep = {k: v for k, v in os.environ.items()
            if k in ("PATH", "HOME", "USER", "LANG", "TMPDIR", "GOROOT", "SYSTEMROOT")}
    keep.update({"GOPROXY": proxy, "GOSUMDB": "off", "GOMODCACHE": modcache, "GOFLAGS": "",
                 "GOTOOLCHAIN": "local", "GONOSUMCHECK": "1", "GOCACHE": os.path.join(os.path.dirname(modcache), "gocache"),
                 "GOPATH": os.path.join(os.path.dirname(modcache), "gopath")})
    if "TMPDIR" not in keep:
        keep["TMPDIR"] = os.path.dirname(modcache)
    return keep


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as fh:
        fh.write(text)


def make_proxy(proxy_dir):
    """A module proxy directory serving CORE at PUBLISHED, the way the file:// scheme expects it."""
    esc = "github.com/!realm-!i!d/sdk/go/@v"
    d = os.path.join(proxy_dir, *esc.split("/"))
    os.makedirs(d)
    write(os.path.join(d, "list"), PUBLISHED + "\n")
    write(os.path.join(d, PUBLISHED + ".info"), '{"Version":"%s","Time":"2026-01-01T00:00:00Z"}\n' % PUBLISHED)
    mod = f"module {CORE}\n\ngo 1.23\n"
    write(os.path.join(d, PUBLISHED + ".mod"), mod)
    with zipfile.ZipFile(os.path.join(d, PUBLISHED + ".zip"), "w") as z:
        z.writestr(f"{CORE}@{PUBLISHED}/go.mod", mod)
        z.writestr(f"{CORE}@{PUBLISHED}/realmid.go", CORE_PUBLISHED)


def rmtree_rw(path):
    """The module cache is read-only; make it writable first."""
    for dp, dns, fns in os.walk(path):
        for n in dns + fns:
            p = os.path.join(dp, n)
            if not os.path.islink(p):
                os.chmod(p, os.stat(p).st_mode | stat.S_IWUSR | stat.S_IXUSR)
    shutil.rmtree(path, ignore_errors=True)


class Fixture(unittest.TestCase):
    """root/scripts/go-addons.sh (a copy), root/go (core), root/go/secrets/{gsm,redis}, a proxy."""

    def setUp(self):
        os.makedirs(SCRATCH, exist_ok=True)
        self.d = tempfile.mkdtemp(dir=SCRATCH)
        self.addCleanup(rmtree_rw, self.d)
        self.root = os.path.join(self.d, "root")
        self.proxy_dir = os.path.join(self.d, "proxy")
        self.modcache = os.path.join(self.d, "modcache")
        os.makedirs(self.modcache)
        make_proxy(self.proxy_dir)
        write(os.path.join(self.root, "go", "go.mod"), f"module {CORE}\n\ngo 1.23\n")
        write(os.path.join(self.root, "go", "realmid.go"), CORE_LOCAL)
        for name, n in (("gsm", 2), ("redis", 3)):
            base = os.path.join(self.root, "go", "secrets", name)
            write(os.path.join(base, "go.mod"), addon_go_mod(name))
            write(os.path.join(base, f"{name}.go"), addon_src(name))
            write(os.path.join(base, f"{name}_test.go"), addon_test(name, n))
        # Example modules without tests: never listed, built by `examples`.
        for name in ("admin", "server"):
            write(os.path.join(self.root, "go", "examples", name, "go.mod"), f"module example.com/{name}\n\ngo 1.23\n")
            write(os.path.join(self.root, "go", "examples", name, "main.go"), "package main\n\nfunc main() {}\n")

    def install_script(self):
        if not os.path.exists(SCRIPT):
            self.fail("scripts/go-addons.sh does not exist")
        dst = os.path.join(self.root, "scripts", "go-addons.sh")
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy(SCRIPT, dst)
        os.chmod(dst, 0o755)
        return dst

    def run_script(self, *args, proxy=None):
        script = self.install_script()
        env = go_env(proxy or "file://" + self.proxy_dir, self.modcache)
        r = subprocess.run(["bash", script, *args], cwd=self.root, capture_output=True, text=True, env=env, timeout=300)
        r.out = r.stdout + r.stderr
        return r

    def leftovers(self):
        s = os.path.join(self.root, ".scratch")
        return [n for n in (os.listdir(s) if os.path.isdir(s) else []) if n.startswith("go-addons.")]

    def addon(self, name, *parts):
        return os.path.join(self.root, "go", "secrets", name, *parts)


class List(Fixture):
    def test_list_prints_the_two_modules_one_per_line(self):
        r = self.run_script("list")
        self.assertEqual(r.returncode, 0, r.out)
        lines = [l.strip().removeprefix("./") for l in r.stdout.splitlines() if l.strip()]
        self.assertEqual(lines, MODULES)

    def test_bad_modes_exit_2(self):
        examined = 0
        for args in ((), ("frobnicate",), ("published",), ("published", "vault"), ("published", "gsm", "extra")):
            with self.subTest(args=args):
                r = self.run_script(*args)
                self.assertEqual(r.returncode, 2, f"{args}: {r.out[:200]}")
                examined += 1
        self.assertEqual(examined, 5)

    def test_every_module_under_go_with_tests_is_listed(self):
        """The real repo: every go.mod under go/ except go/go.mod whose module has a *_test.go."""
        r = subprocess.run(["bash", SCRIPT, "list"], capture_output=True, text=True) if os.path.exists(SCRIPT) else None
        self.assertIsNotNone(r, "scripts/go-addons.sh does not exist")
        self.assertEqual(r.returncode, 0, r.stderr)
        listed = {l.strip().removeprefix("./") for l in r.stdout.splitlines() if l.strip()}
        wanted = modules_with_tests(ROOT)
        print(f"  go.mod files with tests examined under go/: {len(wanted)} ({sorted(wanted)})")
        self.assertGreaterEqual(len(wanted), 2, "fewer than the two known add-ons found: the finder is broken")
        self.assertEqual(sorted(unlisted(wanted, listed)), [], "a Go module with tests is not in `go-addons.sh list`")

    def test_the_finder_catches_a_planted_unlisted_module(self):
        write(os.path.join(self.root, "go", "secrets", "vault", "go.mod"), "module example.com/vault\n\ngo 1.23\n")
        write(os.path.join(self.root, "go", "secrets", "vault", "vault_test.go"), "package vault\n")
        wanted = modules_with_tests(self.root)
        self.assertEqual(sorted(wanted), sorted(MODULES + ["go/secrets/vault"]), "the finder missed or invented a module")
        self.assertEqual(unlisted(wanted, set(MODULES)), ["go/secrets/vault"])
        self.assertNotIn("go/examples/server", wanted, "a module with no test file must not be wanted")


def modules_with_tests(root):
    found = set()
    base = os.path.join(root, "go")
    for dp, dns, fns in os.walk(base):
        dns[:] = [n for n in dns if n not in ("node_modules", ".git", "testdata")]
        if "go.mod" in fns and os.path.abspath(dp) != os.path.abspath(base):
            has_test = any(f.endswith("_test.go") for _, _, fs in os.walk(dp) for f in fs)
            if has_test:
                found.add(os.path.relpath(dp, root))
    return found


def unlisted(wanted, listed):
    return [m for m in wanted if m not in listed]


class TestMode(Fixture):
    def test_test_runs_both_modules_and_counts_the_tests(self):
        r = self.run_script("test")
        self.assertEqual(r.returncode, 0, r.out[-800:])
        self.assertRegex(r.out, r"go-addons: \S*gsm: 2 tests ran")
        self.assertRegex(r.out, r"go-addons: \S*redis: 3 tests ran")
        self.assertEqual(r.out.strip().splitlines()[-1], "go-addons: tested 2 of 2 modules")
        self.assertNotIn("FAILED", r.out)

    def test_zero_tests_fails_the_module_and_the_other_still_runs(self):
        os.remove(self.addon("redis", "redis_test.go"))
        r = self.run_script("test")
        self.assertEqual(r.returncode, 1, r.out[-800:])
        self.assertRegex(r.out, r"go-addons: \S*redis: FAILED")
        self.assertRegex(r.out, r"go-addons: \S*gsm: 2 tests ran")
        self.assertRegex(r.out.strip().splitlines()[-1], r"^go-addons: tested \d+ of 2 modules$")

    def test_one_failing_module_exits_1_and_the_other_still_runs(self):
        write(self.addon("gsm", "gsm_test.go"), addon_test("gsm", 2) + "func TestBroken(t *testing.T) { t.Fatal(\"boom\") }\n")
        r = self.run_script("test")
        self.assertEqual(r.returncode, 1, r.out[-800:])
        self.assertRegex(r.out, r"go-addons: \S*gsm: FAILED")
        self.assertRegex(r.out, r"go-addons: \S*redis: 3 tests ran", "the second module did not run after the first failed")
        self.assertRegex(r.out.strip().splitlines()[-1], r"^go-addons: tested \d+ of 2 modules$")

    def test_a_vet_failure_fails_the_module(self):
        write(self.addon("redis", "vetme.go"), "package redis\n\nimport \"fmt\"\n\nfunc V() { fmt.Printf(\"%d\", \"s\") }\n")
        r = self.run_script("test")
        self.assertEqual(r.returncode, 1, r.out[-800:])
        self.assertRegex(r.out, r"go-addons: \S*redis: FAILED")

    def test_test_leaves_the_fixture_s_go_mod_files_alone(self):
        before = {n: open(self.addon(n, "go.mod")).read() for n in ("gsm", "redis")}
        self.run_script("test")
        for n, text in before.items():
            self.assertEqual(open(self.addon(n, "go.mod")).read(), text, f"{n}/go.mod changed")


EXAMPLES = ["go/examples/admin", "go/examples/server"]


def tree(root):
    return sorted(os.path.relpath(os.path.join(dp, f), root) for dp, _, fns in os.walk(root) for f in fns)


class Examples(Fixture):
    def example(self, name, *parts):
        return os.path.join(self.root, "go", "examples", name, *parts)

    def test_examples_builds_both(self):
        r = self.run_script("examples")
        self.assertEqual(r.returncode, 0, r.out[-800:])
        self.assertEqual(r.out.strip().splitlines()[-1], "go-addons: built 2 of 2 examples")
        self.assertNotIn("FAILED", r.out)

    def test_a_compile_error_fails_that_example_and_the_other_still_builds(self):
        write(self.example("admin", "main.go"), "package main\n\nfunc main() { undefinedSymbol() }\n")
        r = self.run_script("examples")
        self.assertEqual(r.returncode, 1, r.out[-800:])
        self.assertIn("go-addons: go/examples/admin: FAILED", r.out)
        self.assertNotIn("go/examples/server: FAILED", r.out)
        self.assertEqual(r.out.strip().splitlines()[-1], "go-addons: built 1 of 2 examples")

    def test_a_vet_failure_fails_the_example(self):
        write(self.example("server", "main.go"),
              "package main\n\nimport \"fmt\"\n\nfunc main() { fmt.Printf(\"%d\", \"s\") }\n")
        r = self.run_script("examples")
        self.assertEqual(r.returncode, 1, r.out[-800:])
        self.assertIn("go-addons: go/examples/server: FAILED", r.out)

    def test_examples_leaves_no_binary_in_the_tree(self):
        self.install_script()
        before = tree(self.root)
        r = self.run_script("examples")
        self.assertEqual(r.returncode, 0, r.out[-800:])
        self.assertEqual(tree(self.root), before, "examples wrote a file into the tree")

    def test_every_go_mod_under_go_examples_is_in_the_examples_list(self):
        """The real repo: a new example module must be added to EXAMPLES or CI never builds it."""
        self.assertTrue(os.path.exists(SCRIPT), "scripts/go-addons.sh does not exist")
        m = re.search(r"^EXAMPLES=\(([^)]*)\)", open(SCRIPT).read(), re.M)
        self.assertIsNotNone(m, "scripts/go-addons.sh has no EXAMPLES array")
        listed = set(m.group(1).split())
        found = set()
        for dp, dns, fns in os.walk(os.path.join(ROOT, "go", "examples")):
            if "go.mod" in fns:
                found.add(os.path.relpath(dp, ROOT))
        print(f"  go.mod files examined under go/examples: {len(found)} ({sorted(found)})")
        self.assertGreaterEqual(len(found), 2, "fewer than the two known examples found: the finder is broken")
        self.assertEqual(sorted(found - listed), [], "an example module is not in EXAMPLES")
        self.assertEqual(sorted(listed), EXAMPLES)

    def test_list_is_unchanged_by_examples(self):
        r = self.run_script("list")
        self.assertEqual([l.strip() for l in r.stdout.splitlines() if l.strip()], MODULES)


class Published(Fixture):
    def test_published_builds_against_the_published_core(self):
        examined = 0
        for name in ("gsm", "redis"):
            r = self.run_script("published", name)
            self.assertEqual(r.returncode, 0, f"{name}: {r.out[-800:]}")
            self.assertRegex(r.out, rf"go-addons: \S*{name}: builds against the published core {PUBLISHED}")
            examined += 1
        self.assertEqual(examined, 2)
        self.assertEqual(self.leftovers(), [], "the temporary copy was not deleted")
        self.assertIn("replace", open(self.addon("gsm", "go.mod")).read(), "published edited the real go.mod")

    def test_code_using_a_symbol_the_published_core_lacks_fails_but_passes_test(self):
        write(self.addon("gsm", "gsm.go"), addon_src("gsm", call="Extra"))
        ok = self.run_script("test")
        self.assertRegex(ok.out, r"go-addons: \S*gsm: 2 tests ran", "with the local core, only the replace line makes it build")
        r = self.run_script("published", "gsm")
        self.assertEqual(r.returncode, 1, r.out[-800:])
        self.assertIn(f"does not build against the published core {PUBLISHED}", r.out)
        self.assertIn("undefined", r.out)
        self.assertEqual(self.leftovers(), [])

    def test_missing_proxy_is_cannot_verify_exit_2(self):
        r = self.run_script("published", "gsm", proxy="file://" + os.path.join(self.d, "no-such-proxy"))
        self.assertEqual(r.returncode, 2, r.out[-800:])
        self.assertIn(f"go-addons: CANNOT VERIFY: could not download the published core {PUBLISHED}", r.out)
        self.assertNotIn("builds against the published core", r.out)
        self.assertEqual(self.leftovers(), [])

    def test_a_second_replace_line_is_refused(self):
        write(self.addon("redis", "go.mod"), addon_go_mod("redis", extra="replace example.com/other => ../other\n"))
        r = self.run_script("published", "redis")
        self.assertEqual(r.returncode, 1, r.out[-800:])
        self.assertIn("go.mod still has a replace line", r.out)
        self.assertNotIn("builds against the published core", r.out)
        self.assertEqual(self.leftovers(), [])

    def test_published_does_not_touch_the_shared_module_cache_or_network_settings(self):
        """The fixture's GOMODCACHE got the fake core; the caller's GOPROXY was honoured."""
        r = self.run_script("published", "gsm")
        self.assertEqual(r.returncode, 0, r.out[-800:])
        cached = [p for p, _, _ in os.walk(self.modcache) if p.endswith("sdk/go@" + PUBLISHED)]
        self.assertTrue(cached, "the published core was not fetched into the caller's GOMODCACHE")


def main():
    suite = unittest.defaultTestLoader.loadTestsFromModule(sys.modules[__name__])
    result = unittest.TextTestRunner(verbosity=1).run(suite)
    print(f"go-addons: {result.testsRun - len(result.failures) - len(result.errors)} of {result.testsRun} tests passed")
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
