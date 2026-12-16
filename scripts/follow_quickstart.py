#!/usr/bin/env python3
"""follow_quickstart.py: do what docs/quickstart.md says, word for word, in a clean container.

Compiling the page's code (check_quickstart.py) is not running it: a page can compile and still leave
a newcomer with a dead server (an ESM-only package under CommonJS, a /health nothing answers, a missing
`go mod init`). This extracts the page's OWN command blocks and source files, in page order, and runs
them in an empty folder in a fresh container against the PUBLISHED packages (npm, the Go module proxy,
Maven Central), then does what the page tells the reader to do next.

  follow_quickstart.py [--lang ts|go|java|all] [--doc PATH] [--emit-only]

How the page drives it (HTML comments, invisible when rendered):
  <!-- quickstart: serve -->   the next bash block starts the server; it is run in the background
  <!-- quickstart: probe -->   the next bash block is run once the server answers /health; its stdout
                               must equal the ```text block that follows it
  a ts/go/java/kotlin block whose first line is `// path/to/file` is written to that path
  any other bash block is run as written (placeholders like <your API key> get dummy values)

No host port is published: the probes run inside the container. The container reaches the registries
(and, when the server starts, the live issuer with dummy credentials, which it must survive), so this is a
make target (`make follow-quickstart`), not a CI job. Needs docker. Exit 0 pass, 1 a step failed.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import check_quickstart as cq  # noqa: E402

SECTION = {"ts": "## TypeScript / Node", "go": "## Go", "java": "## Java"}
IMAGE = {"ts": "node:22", "go": "golang:1.27", "java": "gradle:8-jdk17"}
DUMMY = {"<your Platform ID>": "00000000-0000-4000-8000-000000000000", "<your API key>": "rk_live_dummy"}
EOF = "__QUICKSTART_EOF__"
MARK = re.compile(r"^\s*<!--\s*quickstart:\s*(serve|probe)\s*-->\s*$")


def section_items(doc, lang):
    """The language section's blocks, in order, as (kind, block, expected)."""
    with open(doc, encoding="utf-8") as f:
        lines = f.read().split("\n")
    start = next(i for i, ln in enumerate(lines) if ln.strip() == SECTION[lang]) + 1
    end = next((i for i in range(start, len(lines)) if lines[i].startswith("## ")), len(lines))
    blocks, problems = cq.extract_all(doc)
    if problems:
        sys.exit("follow: the page has fences the checker does not understand: " + "; ".join(problems))
    mine = [b for b in blocks if start < b.line <= end]
    items = []
    for n, b in enumerate(mine):
        k = b.line - 2
        while k >= 0 and not lines[k].strip():
            k -= 1
        m = MARK.match(lines[k]) if k >= 0 else None
        kind = m.group(1) if m else ("file" if b.fence != "bash" and b.fence != "text" else b.fence)
        expected = None
        if kind == "probe":
            nxt = mine[n + 1] if n + 1 < len(mine) else None
            if not nxt or nxt.fence != "text":
                sys.exit(f"follow: {b.where()}: a probe block must be followed by a ```text block with its output")
            expected = nxt.body
        if kind == "text" and n > 0 and items and items[-1][0] == "probe":
            continue  # consumed as the probe's expected output
        items.append((kind, b, expected))
    return items


def fill(text):
    for k, v in DUMMY.items():
        text = text.replace(k, v)
    return text


def script_for(items):
    out = ["set -euo pipefail", "command -v curl >/dev/null || (apt-get update -qq && apt-get install -y -qq curl >/dev/null)"]
    served = False
    for kind, b, expected in items:
        out.append(f"echo '== {kind}: {b.where()}'")
        if kind == "file":
            first = b.body.split("\n", 1)[0]
            m = re.match(r"^//\s*(\S+)\s*$", first)
            if not m:
                sys.exit(f"follow: {b.where()}: first line must be `// <path>`")
            path = m.group(1)
            out.append(f"mkdir -p \"$(dirname '{path}')\"\ncat > '{path}' <<'{EOF}'\n{b.body}{EOF}")
        elif kind == "bash":
            out.append(fill(b.body))
        elif kind == "serve":
            served = True
            out.append(f"cat > .serve.sh <<'{EOF}'\n{fill(b.body)}{EOF}\n"
                       "(bash .serve.sh > server.log 2>&1 &)\n"
                       "for i in $(seq 1 240); do\n"
                       "  c=$(curl -s -o /dev/null -w '%{http_code}' localhost:3000/health || true)\n"
                       "  [ \"$c\" = 200 ] && break; sleep 1\n"
                       "done\n"
                       "[ \"$c\" = 200 ] || { echo \"server never answered /health 200 (last: $c)\"; tail -40 server.log; exit 1; }")
        elif kind == "probe":
            if not served:
                sys.exit(f"follow: {b.where()}: probe before any serve block")
            out.append(f"cat > .probe.sh <<'{EOF}'\n{b.body}{EOF}\n"
                       f"cat > .expected <<'{EOF}'\n{expected}{EOF}\n"
                       "bash .probe.sh > .actual\n"
                       "diff .expected .actual || { echo 'probe output differs from the page'; tail -40 server.log; exit 1; }\n"
                       "cat .actual")
    out.append("echo FOLLOW-OK")
    return "\n".join(out) + "\n"


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--lang", default="all", choices=("all", "ts", "go", "java"))
    ap.add_argument("--doc", default=cq.DEFAULT_DOC)
    ap.add_argument("--emit-only", action="store_true", help="write the scripts, run nothing")
    args = ap.parse_args(argv)
    langs = ("ts", "go", "java") if args.lang == "all" else (args.lang,)
    bad = 0
    for lang in langs:
        work = os.path.join(ROOT, ".scratch", f"follow-{lang}")
        shutil.rmtree(work, ignore_errors=True)
        os.makedirs(work)
        items = section_items(args.doc, lang)
        script = script_for(items)
        with open(os.path.join(work, "run.sh"), "w") as f:
            f.write(script)
        print(f"follow: {lang}: {len(items)} blocks from the page -> {os.path.relpath(work, ROOT)}/run.sh")
        if args.emit_only:
            continue
        log = os.path.join(work, "follow.log")
        with open(log, "w") as lf:
            p = subprocess.run(["docker", "run", "--rm", "--init", "-v", f"{work}:/work", "-w", "/work", IMAGE[lang],
                                "bash", "run.sh"], stdout=lf, stderr=subprocess.STDOUT)
        text = open(log).read()
        ok = p.returncode == 0 and "FOLLOW-OK" in text
        print(f"follow: {lang}: {'PASS' if ok else 'FAIL'} (rc={p.returncode}, log {os.path.relpath(log, ROOT)})")
        print("\n".join(text.splitlines()[-12:]))
        bad += 0 if ok else 1
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
