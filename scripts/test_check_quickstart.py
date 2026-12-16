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

    # 8: a fence the checker does not understand is a failure, never a silent skip.
    def test_an_unrecognised_fence_fails(self):
        cases = {
            "tilde": "~~~ts\nconst a = 1;\n~~~",
            "four backticks": "````ts\nconst a = 1;\n````",
            "attributes": "```ts title=server.ts\nconst a = 1;\n```",
            "blockquote": "> ```ts\n> const a = 1;\n> ```",
            "bare": "```\nconst a = 1;\n```",
            "tsx": "```tsx\nconst a = 1;\n```",
            "js": "```js\nconst a = 1;\n```",
            "golang": "```golang\npackage main\n```",
            "gradle": "```gradle\nplugins {}\n```",
        }
        for name, fence in cases.items():
            d = self.write("fence.md", "# t\n\n" + fence + "\n\n```go\n" + GOOD_GO + "```\n")
            rc, out = self.run_script("--doc", d, "--lang", "go", "--list")
            self.assertEqual(rc, 1, f"{name}: {out}")
            self.assertIn("FAIL", out, name)
        ok = self.write("fence-ok.md", "# t\n\n```bash\nls\n```\n\n```text\n200\n```\n\n```json\n{}\n```\n\n```go\n" + GOOD_GO + "```\n")
        rc, out = self.run_script("--doc", ok, "--lang", "go", "--list")
        self.assertEqual(rc, 0, out)

    # 9: the Gradle block is compiled AS WRITTEN; the harness adds nothing to the build file.
    def test_the_gradle_block_is_written_verbatim(self):
        sys.path.insert(0, HERE)
        import check_quickstart as cq
        blk = cq.Block("x.md", 1, "kotlin", 'plugins { java }\ndependencies {\n    implementation("dev.realmid:sdk:1")\n}\n', False, "")
        tmp = tempfile.mkdtemp(dir=SCRATCH)
        cq.write_java_project(tmp, blk, None)
        with open(os.path.join(tmp, "build.gradle.kts"), encoding="utf-8") as f:
            self.assertEqual(f.read(), blk.body)

    # 10: a prelude may not weaken a type or shadow the SDK.
    def test_a_prelude_may_not_declare_any_or_shadow_the_sdk(self):
        for prelude in ("declare const token: any;", "declare const createRealm: string;", "declare function createVerifier(): void;"):
            d = self.write("prelude.md", doc(("ts", "const a = 1;", f"<!-- quickstart: fragment prelude: {prelude} -->")))
            rc, out = self.run_script("--doc", d, "--lang", "ts", "--list")
            self.assertEqual(rc, 1, f"{prelude}: {out}")
            self.assertIn("prelude", out)
        good = self.write("prelude-ok.md", doc(("ts", "const a = 1;", "<!-- quickstart: fragment prelude: declare const token: string; -->")))
        rc, out = self.run_script("--doc", good, "--lang", "ts", "--list")
        self.assertEqual(rc, 0, out)

    # The follow script runs the page's own commands: what it emits is extracted, not retyped.
    def test_follow_script_emits_the_pages_own_commands(self):
        p = subprocess.run([sys.executable, os.path.join(HERE, "follow_quickstart.py"), "--emit-only"],
                           cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
        with open(os.path.join(ROOT, "docs", "quickstart.md"), encoding="utf-8") as f:
            page = f.read()
        for lang, needle in (("ts", "npm pkg set type=module"), ("go", "go mod init realm-demo"), ("java", "gradle run")):
            self.assertIn(needle, page)
            with open(os.path.join(ROOT, ".scratch", f"follow-{lang}", "run.sh"), encoding="utf-8") as f:
                self.assertIn(needle, f.read(), lang)
                self.assertIn("localhost:3000/me", open(os.path.join(ROOT, ".scratch", f"follow-{lang}", "run.sh")).read())

    def test_the_real_quickstart_has_every_checked_language(self):
        rc, out = self.run_script("--list")
        for lang in ("ts", "go", "java"):
            self.assertRegex(out, rf"{lang}: found [1-9]", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
