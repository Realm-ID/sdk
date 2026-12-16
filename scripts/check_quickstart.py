#!/usr/bin/env python3
"""check_quickstart.py: compile the code blocks of a partner document against THIS repo's source.

WHY: docs/quickstart.md is the first thing a partner copies. Its samples went stale unnoticed (a
required `sessionStore` missing in all three, an unused variable, a `.build()` that is not the
filter, a pinned release 25 versions old), because nothing compiled them. This does.

  check_quickstart.py [--doc PATH ...] [--lang ts|go|java|all] [--list]

Per language it extracts every fenced block and compiles it against the source in this repo:
  go    each block in its own module, `replace github.com/Realm-ID/sdk/go => ../go`; go vet + go build
  ts    all blocks in one `tsc --noEmit` (strict), `@realm-id/sdk` mapped to ts/src; whatever the
        page's own `npm install` lines name is installed (unpinned) into a scratch dir
  java  the ```kotlin Gradle block becomes the scratch project's build file (dev.realmid:sdk
        is substituted by this repo's java/ build); every ```java block is compiled with javac

A block that is deliberately NOT a whole program carries, on the line before its fence (blank lines
allowed), an HTML comment, invisible when rendered:

    <!-- quickstart: fragment [prelude: code placed before the body] -->

It is still compiled: imports are hoisted and the rest is wrapped (ts: an async function; go: func
main; java: a method), so a fragment cannot rot either.

It prints, per language, how many blocks it found and how many it compiled; it fails when a checked
language has no block, when any found block was not compiled, and (java) when the dependency version
in the Gradle block differs from `version = "..."` in java/build.gradle.kts (the released version:
the release commit bumps it, the tag follows).

Toolchains: to run one in a container, set QUICKSTART_<LANG>_PREFIX to a command prefix, e.g.
  QUICKSTART_TS_PREFIX='docker run --rm --init -v /repo:/repo -w /repo node:22'
The repo is mounted at the SAME path inside, so every path in a command stays valid.

Exit 0 pass, 1 a block failed or a rule broke, 2 usage / toolchain missing.
"""
import argparse
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEFAULT_DOC = os.path.join(ROOT, "docs", "quickstart.md")
CHECKED = ("ts", "go", "java")
# fence word -> language group. `kotlin` is the Gradle block and belongs to java.
GROUP = {"ts": "ts", "typescript": "ts", "go": "go", "java": "java", "kotlin": "java"}
MARKER = re.compile(r"^\s*<!--\s*quickstart:\s*fragment\b(.*?)-->\s*$")
FENCE = re.compile(r"^(\s*)```\s*([A-Za-z0-9_+-]*)\s*$")


class Block:
    def __init__(self, doc, line, fence, body, fragment, prelude):
        self.doc, self.line, self.fence, self.body = doc, line, fence, body
        self.fragment, self.prelude = fragment, prelude
        self.lang = GROUP.get(fence)

    def where(self):
        return f"{os.path.relpath(self.doc, ROOT)}:{self.line} ({self.fence})"


def extract(path):
    """Every fenced block of the document, in order, with its fragment marker if any."""
    return extract_all(path)[0]


QUOTED_FENCE = re.compile(r"^\s*>\s*(`{3,}|~{3,})")
ANY_FENCE = re.compile(r"^( {0,3})(`{3,}|~{3,})(.*)$")
ALLOW_DEFAULT = ("bash", "text", "json")


def extract_all(path, allow=ALLOW_DEFAULT):
    """(blocks, problems). A fence this checker does not understand is a PROBLEM, never skipped
    silently: ~~~, four backticks, attributes after the language, inside a blockquote, a bare
    opener, or a language that is neither checked nor on the allow-list (tsx, js, golang, gradle...).
    """
    known = set(GROUP) | set(allow)
    with open(path, encoding="utf-8") as f:
        lines = f.read().split("\n")
    blocks, problems, i = [], [], 0
    rel = os.path.relpath(path, ROOT)
    while i < len(lines):
        if QUOTED_FENCE.match(lines[i]):
            problems.append(f"{rel}:{i + 1}: a fence inside a blockquote is not checked: move it out of the quote")
            i += 1
            continue
        a = ANY_FENCE.match(lines[i])
        if not a:
            i += 1
            continue
        marker, info = a.group(2), a.group(3).strip()
        ok = marker == "```" and re.fullmatch(r"[A-Za-z0-9_+-]+", info) and info.lower() in known
        if not ok:
            problems.append(f"{rel}:{i + 1}: unrecognised fence {lines[i].strip()!r}: use ```<lang> with lang one of "
                            f"{sorted(set(GROUP) | set(allow))}")
            j = i + 1
            while j < len(lines) and not lines[j].strip().startswith(marker[0] * len(marker)):
                j += 1
            i = j + 1
            continue
        fence, start = info.lower(), i
        j = i + 1
        while j < len(lines) and not re.match(r"^\s*```\s*$", lines[j]):
            j += 1
        if j >= len(lines):
            problems.append(f"{rel}:{i + 1}: fence is never closed")
        k = start - 1
        while k >= 0 and not lines[k].strip():
            k -= 1
        mk = MARKER.match(lines[k]) if k >= 0 else None
        prelude = ""
        if mk:
            prelude = re.sub(r"^\s*prelude:\s*", "", mk.group(1).strip())
        blocks.append(Block(path, start + 1, fence, "\n".join(lines[start + 1:j]) + "\n", bool(mk), prelude))
        i = j + 1
    return blocks, problems


PAGE_NPM = []  # packages the page's own `npm install` lines name, set by main()


def npm_packages(blocks):
    """Package names on the page's `npm install` lines (flags and the SDK itself dropped)."""
    pkgs = []
    for b in blocks:
        if b.fence != "bash":
            continue
        for ln in b.body.splitlines():
            m = re.match(r"^\s*npm\s+(?:install|i)\s+(.*)$", ln)
            if not m:
                continue
            for tok in m.group(1).split():
                if not tok.startswith("-") and tok != "@realm-id/sdk" and tok not in pkgs:
                    pkgs.append(tok)
    return pkgs


def sdk_exports():
    """Every name ts/src/index.ts exports."""
    with open(os.path.join(ROOT, "ts", "src", "index.ts"), encoding="utf-8") as f:
        text = f.read()
    names = set()
    for body in re.findall(r"export\s+(?:type\s+)?\{([^}]*)\}", text):
        for part in body.split(","):
            part = part.strip().split(" as ")[-1].strip()
            if part:
                names.add(part)
    return names


def prelude_problems(block):
    """A prelude may declare what the sample assumes, never weaken a type or shadow the SDK."""
    if not block.prelude:
        return []
    out = []
    if re.search(r"\bany\b|\binterface\s*\{\s*\}", block.prelude):
        out.append("prelude declares a value as `any`: give it its real type")
    if block.lang == "ts":
        for name in re.findall(r"\b(?:const|let|var|function|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)", block.prelude):
            if name in sdk_exports():
                out.append(f"prelude redeclares the SDK's own `{name}`")
    return out


def split_imports(body, lang):
    """(imports, rest): import lines hoisted so the rest can be wrapped."""
    imps, rest = [], []
    lines = body.split("\n")
    i = 0
    while i < len(lines):
        ln = lines[i]
        s = ln.strip()
        if lang == "go" and re.match(r"^import\s*\($", s):
            while i < len(lines):
                imps.append(lines[i])
                if lines[i].strip() == ")":
                    break
                i += 1
        elif (lang == "go" and s.startswith("import ")) or (lang == "java" and re.match(r"^(import|package)\s", s)):
            imps.append(ln)
        elif lang == "ts" and s.startswith("import "):
            imps.append(ln)
            while ";" not in lines[i] and i + 1 < len(lines):
                i += 1
                imps.append(lines[i])
        else:
            rest.append(ln)
        i += 1
    return "\n".join(imps), "\n".join(rest)


def wrap(block):
    """The block as a compilable unit; a whole program is returned unchanged."""
    if not block.fragment:
        return block.body
    imps, rest = split_imports(block.body, block.lang)
    pre = block.prelude + "\n" if block.prelude else ""
    if block.lang == "ts":
        return f"{imps}\n{pre}export async function quickstartFragment(): Promise<void> {{\n{rest}\n}}\n"
    if block.lang == "go":
        return f"package main\n\n{imps}\n\n{pre}func main() {{\n{rest}\n}}\n"
    return f"{imps}\n\nclass QuickstartFragment {{\n{pre}    static void run() throws Exception {{\n{rest}\n    }}\n}}\n"


def run(cmd, cwd, prefix, out):
    """Run cmd (a list) under an optional container prefix; returns (rc, text)."""
    # In a container the prefix fixes the working directory, so cd inside it.
    full = shlex.split(prefix) + ["sh", "-c", 'cd "$0" && exec "$@"', cwd] + cmd if prefix else cmd
    if not shutil.which(full[0]):
        print(f"quickstart: toolchain missing: {full[0]}", file=sys.stderr)
        sys.exit(2)
    p = subprocess.run(full, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    out.append(p.stdout)
    return p.returncode, p.stdout


def scratch():
    base = os.path.join(ROOT, ".scratch")
    os.makedirs(base, exist_ok=True)
    return tempfile.mkdtemp(prefix="quickstart-", dir=base)


def check_go(blocks):
    prefix = os.environ.get("QUICKSTART_GO_PREFIX", "")
    gomod = open(os.path.join(ROOT, "go", "go.mod"), encoding="utf-8").read()
    gover = re.search(r"^go\s+(\S+)", gomod, re.M).group(1)
    tmp, failures, ok = scratch(), [], 0
    try:
        for n, b in enumerate(blocks):
            d = os.path.join(tmp, f"go{n}")
            os.makedirs(d)
            with open(os.path.join(d, "go.mod"), "w") as f:
                f.write(f"module quickstart{n}\n\ngo {gover}\n\nrequire github.com/Realm-ID/sdk/go v0.0.0\n\n"
                        f"replace github.com/Realm-ID/sdk/go => {os.path.join(ROOT, 'go')}\n")
            with open(os.path.join(d, "main.go"), "w") as f:
                f.write(wrap(b))
            out = []
            env = {"GOWORK": "off", "GOFLAGS": "-mod=mod"}
            os.environ.update(env)
            rc, text = run(["go", "vet", "./..."], d, prefix, out)
            if rc == 0:
                rc, text = run(["go", "build", "-o", os.devnull, "."], d, prefix, out)
            if rc == 0:
                ok += 1
            else:
                failures.append((b, text))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return ok, failures


def check_ts(blocks):
    prefix = os.environ.get("QUICKSTART_TS_PREFIX", "")
    tsc = os.path.join(ROOT, "ts", "node_modules", ".bin", "tsc")
    if not os.path.exists(tsc):
        print("quickstart: ts/node_modules missing: run `cd ts && npm ci` first", file=sys.stderr)
        sys.exit(2)
    tmp, failures, ok, out = scratch(), [], 0, []
    try:
        with open(os.path.join(tmp, "package.json"), "w") as f:
            f.write('{"name":"quickstart-scratch","private":true,"type":"module"}\n')
        # What the page's own `npm install` lines install, unpinned: a major bump (express 5) is seen here.
        if not PAGE_NPM:
            print("quickstart: ts: the page has no `npm install` line to take the dependencies from", file=sys.stderr)
            sys.exit(2)
        rc, text = run(["npm", "install", "--no-save", "--ignore-scripts", "--no-audit", "--no-fund"] + PAGE_NPM,
                       tmp, prefix, out)
        if rc != 0:
            print(text, file=sys.stderr)
            sys.exit(2)
        names = {}
        for n, b in enumerate(blocks):
            name = f"block{n}.ts"
            names[name] = b
            with open(os.path.join(tmp, name), "w") as f:
                f.write(wrap(b))
        tsconfig = {
            "compilerOptions": {
                "target": "ES2022", "module": "ESNext", "moduleResolution": "bundler", "lib": ["ES2022", "DOM"],
                "strict": True, "noImplicitAny": True, "noUncheckedIndexedAccess": True, "noEmit": True,
                "skipLibCheck": True, "esModuleInterop": True, "types": ["node"],
                "typeRoots": [os.path.join(tmp, "node_modules", "@types")],
                "baseUrl": ".", "paths": {"@realm-id/sdk": [os.path.join(ROOT, "ts", "src", "index.ts")]},
            },
            "files": sorted(names),
        }
        import json
        with open(os.path.join(tmp, "tsconfig.json"), "w") as f:
            json.dump(tsconfig, f)
        rc, text = run([tsc, "-p", tmp, "--pretty", "false"], tmp, prefix, out)
        per, cur = {}, None
        for ln in text.splitlines():
            m = re.match(r"^(block\d+\.ts)\(", ln)
            if m:
                cur = m.group(1)
            if cur and (m or ln.startswith(" ")):
                per.setdefault(cur, []).append(ln)
            elif not m:
                cur = None
        if rc != 0 and not per:
            per = {name: [text] for name in names}
        for name, b in names.items():
            if name in per:
                failures.append((b, "\n".join(per[name])))
            else:
                ok += 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return ok, failures


def sdk_version():
    with open(os.path.join(ROOT, "java", "build.gradle.kts"), encoding="utf-8") as f:
        return re.search(r'^version\s*=\s*"([^"]+)"', f.read(), re.M).group(1)


def version_failures(gradle_block):
    """The Gradle block must pin the version java/build.gradle.kts declares (the released one)."""
    want = sdk_version()
    pins = re.findall(r'dev\.realmid:sdk:([0-9][^"\')\s]*)', gradle_block.body)
    if pins == [want]:
        return []
    return [(gradle_block, f"dependency version {pins} differs from the released version {want} "
                           f"(derived from `version =` in java/build.gradle.kts)")]


def write_java_project(tmp, gradle_block, settings_block):
    """The page's settings block plus the ONE thing the harness adds (this tree's java/ in place of the
    published jar), and the page's build block BYTE FOR BYTE: nothing the page omits is supplied."""
    with open(os.path.join(tmp, "settings.gradle.kts"), "w") as f:
        f.write((settings_block.body if settings_block else 'rootProject.name = "quickstart"\n')
                + '\nincludeBuild("%s") {\n    dependencySubstitution {\n'
                '        substitute(module("dev.realmid:sdk")).using(project(":"))\n    }\n}\n'
                % os.path.join(ROOT, "java"))
    with open(os.path.join(tmp, "build.gradle.kts"), "w") as f:
        f.write(gradle_block.body)


def check_java(blocks):
    prefix = os.environ.get("QUICKSTART_JAVA_PREFIX", "")
    kotlin = [b for b in blocks if b.fence == "kotlin"]
    gradle = [b for b in kotlin if "dev.realmid:sdk" in b.body]
    settings = [b for b in kotlin if "dev.realmid:sdk" not in b.body]
    sources = [b for b in blocks if b.fence == "java"]
    failures, ok = [], 0
    if len(gradle) != 1:
        failures.append((gradle[0] if gradle else sources[0], f"expected exactly one ```kotlin Gradle block, found {len(gradle)}"))
        return 0, failures
    failures += version_failures(gradle[0])
    tmp = scratch()
    try:
        write_java_project(tmp, gradle[0], settings[0] if settings else None)
        srcdir = os.path.join(tmp, "src", "main", "java")
        os.makedirs(srcdir)
        names = {}
        for n, b in enumerate(sources):
            text = wrap(b)
            m = re.search(r"^public\s+(?:final\s+)?class\s+(\w+)", text, re.M)
            cls = m.group(1) if m else ("QuickstartFragment" if b.fragment else f"Block{n}")
            if cls == "QuickstartFragment":
                cls = f"QuickstartFragment{n}"
                text = text.replace("class QuickstartFragment ", f"class {cls} ")
            names[cls + ".java"] = b
            with open(os.path.join(srcdir, cls + ".java"), "w") as f:
                f.write(text)
        out = []
        gradlew = os.path.join(ROOT, "java", "gradlew")
        rc, text = run([gradlew, "-p", tmp, "compileJava", "--no-daemon", "--console=plain", "-q"], tmp, prefix, out)
        bad = set()
        for ln in text.splitlines():
            m = re.search(r"/(\w+\.java):\d+: error", ln)
            if m:
                bad.add(m.group(1))
        if rc != 0 and not bad:
            bad = set(names)
        for name, b in names.items():
            if name in bad:
                failures.append((b, "\n".join(ln for ln in text.splitlines() if name in ln or "error" in ln.lower())[:2000]))
            else:
                ok += 1
        if rc != 0 and not [f for f in failures if f[0] in names.values()]:
            failures.append((gradle[0], text[-2000:]))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return ok, failures


CHECKERS = {"go": check_go, "ts": check_ts, "java": check_java}


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--doc", action="append", help="document to check (default docs/quickstart.md)")
    ap.add_argument("--lang", default="all", choices=("all",) + CHECKED)
    ap.add_argument("--list", action="store_true", help="only extract and count; compile nothing")
    ap.add_argument("--allow-fence", default=",".join(ALLOW_DEFAULT),
                    help="comma list of fence languages that are valid but not compiled (default bash,text,json)")
    args = ap.parse_args(argv)
    docs = args.doc or [DEFAULT_DOC]
    blocks, failed = [], 0
    allow = tuple(args.allow_fence.split(","))
    for d in docs:
        if not os.path.isfile(d):
            print(f"quickstart: no such document: {d}", file=sys.stderr)
            return 2
        got, problems = extract_all(d, allow)
        blocks += got
        for p in problems:
            print(f"quickstart: FAIL {p}")
            failed += 1
    for b in blocks:
        for p in prelude_problems(b):
            print(f"quickstart: FAIL {b.where()}: {p}")
            failed += 1
    PAGE_NPM[:] = npm_packages(blocks)
    langs = CHECKED if args.lang == "all" else (args.lang,)
    other = {}
    for b in blocks:
        if b.lang is None:
            other[b.fence] = other.get(b.fence, 0) + 1
    for lang in langs:
        mine = [b for b in blocks if b.lang == lang]
        frag = sum(1 for b in mine if b.fragment)
        if not mine:
            print(f"quickstart: {lang}: examined 0 blocks: FAIL (a checked language has no block)")
            failed += 1
            continue
        if args.list:
            print(f"quickstart: {lang}: found {len(mine)} blocks ({frag} fragments)")
            if lang == "java":
                gr = [b for b in mine if b.fence == "kotlin" and "dev.realmid:sdk" in b.body]
                vf = version_failures(gr[0]) if gr else [(mine[0], "no ```kotlin Gradle block")]
                for b, text in vf:
                    print(f"--- {b.where()}\n{text}")
                failed += 1 if vf else 0
            continue
        if lang == "java":
            ok, failures = check_java(mine)
            compiled_total = len([b for b in mine if b.fence == "java"])
            found = compiled_total
        else:
            ok, failures = CHECKERS[lang](mine)
            found = len(mine)
        verdict = "ok" if not failures and ok == found else "FAIL"
        print(f"quickstart: {lang}: examined {found} blocks ({frag} fragments), compiled {ok}: {verdict}")
        for b, text in failures:
            print(f"--- {b.where()}\n{text.rstrip()}")
        if verdict != "ok":
            failed += 1
    if other:
        print("quickstart: not compiled (not a checked language): "
              + ", ".join(f"{k} x{v}" for k, v in sorted(other.items())))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
