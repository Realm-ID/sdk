#!/usr/bin/env python3
"""scripts/check_quickstart.py: the extractor, the fragment marker, the version rule, and (with `go`
on PATH) the proof that a broken block goes red and a good one green.

Rules for this file: the script is run as a subprocess and never imported; a missing script is a
red test with a message; a check says how many items it examined and fails on zero.

Usage:  python3 scripts/test_check_quickstart.py     (needs `go` on PATH for the compile tests)
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SCRIPT = os.path.join(HERE, "check_quickstart.py")
SCRATCH = os.path.join(ROOT, ".scratch", "test-check-quickstart")

GOOD_GO = '''package main

import "fmt"

func main() { fmt.Println("ok") }
'''
BAD_GO = '''package main

func main() {
    unused := 1
}
'''


def java_version():
    with open(os.path.join(ROOT, "java", "build.gradle.kts"), encoding="utf-8") as f:
        return re.search(r'^version\s*=\s*"([^"]+)"', f.read(), re.M).group(1)


def doc(*parts):
    """A markdown document from (fence, body, marker) triples; marker may be None."""
    out = ["# t", ""]
    for fence, body, marker in parts:
        if marker is not None:
            out += [marker, ""]
        out += ["```" + fence, body.rstrip("\n"), "```", ""]
    return "\n".join(out)


def gradle(version):
    return f'dependencies {{\n    implementation("dev.realmid:sdk:{version}")\n}}\n'


class CheckQuickstart(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.path.exists(SCRIPT):
            raise AssertionError(f"missing {SCRIPT}")
        shutil.rmtree(SCRATCH, ignore_errors=True)
        os.makedirs(SCRATCH)

    def write(self, name, text):
        p = os.path.join(SCRATCH, name)
        with open(p, "w", encoding="utf-8") as f:
            f.write(text)
        return p

    def run_script(self, *args):
        p = subprocess.run([sys.executable, SCRIPT, *args], cwd=ROOT, capture_output=True, text=True)
        return p.returncode, p.stdout + p.stderr

    def test_list_counts_every_checked_language(self):
        d = self.write("all.md", doc(("ts", "const a = 1;", None), ("go", GOOD_GO, None),
                                     ("java", "public class A {}", None), ("kotlin", gradle(java_version()), None),
                                     ("bash", "echo hi", None)))
        rc, out = self.run_script("--doc", d, "--list")
        self.assertEqual(rc, 0, out)
        self.assertIn("ts: found 1 blocks", out)
        self.assertIn("go: found 1 blocks", out)
        self.assertIn("java: found 2 blocks", out)  # the Gradle block belongs to java
        self.assertIn("bash x1", out)

    def test_a_language_with_no_block_fails(self):
        d = self.write("nogo.md", doc(("ts", "const a = 1;", None)))
        rc, out = self.run_script("--doc", d, "--lang", "go", "--list")
        self.assertEqual(rc, 1, out)
        self.assertIn("go: examined 0 blocks: FAIL", out)

    def test_fragment_marker_is_an_html_comment_and_is_counted(self):
        d = self.write("frag.md", doc(("go", 'fmt.Println("x")', "<!-- quickstart: fragment -->")))
        text = open(d, encoding="utf-8").read()
        self.assertIn("<!--", text)  # invisible when rendered
        rc, out = self.run_script("--doc", d, "--lang", "go", "--list")
        self.assertEqual(rc, 0, out)
        self.assertIn("go: found 1 blocks (1 fragments)", out)

    def test_java_version_must_match_the_released_version(self):
        old = self.write("oldver.md", doc(("java", "public class A {}", None), ("kotlin", gradle("0.0.1"), None)))
        rc, out = self.run_script("--doc", old, "--lang", "java", "--list")
        self.assertEqual(rc, 1, out)
        self.assertIn("differs from the released version " + java_version(), out)
        cur = self.write("curver.md", doc(("java", "public class A {}", None), ("kotlin", gradle(java_version()), None)))
        rc, out = self.run_script("--doc", cur, "--lang", "java", "--list")
        self.assertEqual(rc, 0, out)

    @unittest.skipUnless(shutil.which("go"), "go not on PATH")
    def test_a_good_go_block_is_green_and_a_broken_one_is_red(self):
        good = self.write("goodgo.md", doc(("go", GOOD_GO, None)))
        rc, out = self.run_script("--doc", good, "--lang", "go")
        self.assertEqual(rc, 0, out)
        self.assertIn("go: examined 1 blocks (0 fragments), compiled 1: ok", out)
        bad = self.write("badgo.md", doc(("go", GOOD_GO, None), ("go", BAD_GO, None)))
        rc, out = self.run_script("--doc", bad, "--lang", "go")
        self.assertEqual(rc, 1, out)
        self.assertIn("examined 2 blocks (0 fragments), compiled 1: FAIL", out)
        self.assertIn("declared and not used: unused", out)
        self.assertIn("badgo.md:", out)  # names the block

    @unittest.skipUnless(shutil.which("go"), "go not on PATH")
    def test_a_fragment_is_still_type_checked_by_wrapping(self):
        ok = self.write("fragok.md", doc(("go", 'import "fmt"\n\nfmt.Println("x")', "<!-- quickstart: fragment -->")))
        rc, out = self.run_script("--doc", ok, "--lang", "go")
        self.assertEqual(rc, 0, out)
        self.assertIn("(1 fragments), compiled 1: ok", out)
        bad = self.write("fragbad.md", doc(("go", 'import "fmt"\n\nfmt.Println(nope)', "<!-- quickstart: fragment -->")))
        rc, out = self.run_script("--doc", bad, "--lang", "go")
        self.assertEqual(rc, 1, out)
        self.assertIn("undefined: nope", out)

    @unittest.skipUnless(shutil.which("go"), "go not on PATH")
    def test_a_go_block_can_use_this_repos_sdk(self):
        src = 'package main\n\nimport realmid "github.com/Realm-ID/sdk/go"\n\nfunc main() { _ = realmid.NewMemorySessionStore() }\n'
        d = self.write("sdk.md", doc(("go", src, None)))
        rc, out = self.run_script("--doc", d, "--lang", "go")
        self.assertEqual(rc, 0, out)

    def test_the_real_quickstart_has_every_checked_language(self):
        rc, out = self.run_script("--list")
        for lang in ("ts", "go", "java"):
            self.assertRegex(out, rf"{lang}: found [1-9]", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
