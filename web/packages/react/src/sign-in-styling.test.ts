/** The optional stylesheet of `<WhoCanOpen/>`: the package's custom properties only, scoped to its own classes. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f: string) => readFileSync(join(here, f), "utf8");

test("who-can-open.css: documented properties with fallbacks, no own colour or font, scoped selectors", () => {
  const css = read("who-can-open.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens = new Map([...read("device-approval.css").matchAll(/var\((--realmid-[a-z-]+), ([^()]*)\)/g)].map((v) => [v[1], v[2]]));
  const used = [...css.matchAll(/var\((--[a-z-]+), ([^()]*)\)/g)];
  assert.ok(used.length > 0);
  for (const [, name, fallback] of used) {
    assert.match(name, /^--realmid-(accent|accent-contrast|text|muted|surface|border|danger|radius|font|gap)$/);
    if (tokens.has(name)) assert.equal(fallback, tokens.get(name), `${name} has another fallback than in the device card`);
  }
  const rest = css.replace(/var\([^()]*\)/g, "");
  assert.doesNotMatch(rest, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(|font-family:(?!\s*;)/i);
  for (const s of css.split("{").slice(0, -1).map((s) => s.split("}").pop()!.trim()).filter(Boolean)) {
    if (!s.startsWith("@")) assert.match(s, /realmid-signin/, `selector '${s}' is not scoped`);
  }
});

test("the stylesheet is exported and built", () => {
  const j = JSON.parse(read("../package.json"));
  assert.equal(j.exports["./who-can-open.css"], "./dist/who-can-open.css");
  assert.match(j.scripts.build, /src\/who-can-open\.css/);
});
