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
    assert.match(name, /^--realmid-(accent|accent-contrast|text|muted|surface|border|danger|danger-fill|radius|font|gap)$/);
    if (tokens.has(name)) assert.equal(fallback, tokens.get(name), `${name} has another fallback than in the device card`);
  }
  const rest = css.replace(/var\([^()]*\)/g, "");
  assert.doesNotMatch(rest, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(|font-family:(?!\s*;)/i);
  for (const s of css.split("{").slice(0, -1).map((s) => s.split("}").pop()!.trim()).filter(Boolean)) {
    if (!s.startsWith("@")) assert.match(s, /realmid-signin/, `selector '${s}' is not scoped`);
  }
});

/** The declarations of every rule whose selector list holds this selector. */
function rule(selector: string): string {
  const css = read("who-can-open.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(",").map((s) => s.trim()).includes(selector)).map((m) => m[2]!);
  assert.ok(found.length > 0, `no rule for ${selector}`);
  return found.join(";");
}

test("the card brings its own colours where a page styles bare labels, fields and messages", () => {
  for (const s of [".realmid-signin .realmid-signin__choices label", ".realmid-signin .realmid-signin__code label"]) {
    assert.match(rule(s), /color: var\(--realmid-text,/, s);
    assert.match(rule(s), /font: inherit/, s);
  }
  for (const s of [".realmid-signin .realmid-signin__search", ".realmid-signin .realmid-signin__code input"]) {
    assert.match(rule(s), /color: var\(--realmid-text,/, s);
    assert.match(rule(s), /background: var\(--realmid-surface,/, s);
  }
  assert.match(rule(".realmid-signin .realmid-signin__search::placeholder"), /color: var\(--realmid-muted,[^;]*;\s*opacity: 1/);
  for (const s of ['.realmid-signin [role="alert"]', '.realmid-signin [role="status"]']) {
    assert.match(rule(s), /background: none/, s);
    assert.match(rule(s), /padding: 0/, s);
  }
  assert.match(rule(".realmid-signin p"), /margin: 0 0 var\(--realmid-gap,/);
});

test("a button that takes something away or shuts people out is filled in the danger colour", () => {
  const r = rule(".realmid-signin__button--danger");
  assert.match(r, /background: var\(--realmid-danger-fill, #b91c1c\)/);
  assert.match(r, /color: var\(--realmid-accent-contrast, #ffffff\)/);
});

test("a disabled button stays readable, also the main one", () => {
  const r = rule(".realmid-signin .realmid-signin__button:disabled");
  assert.match(r, /background: var\(--realmid-surface,/);
  assert.match(r, /color: var\(--realmid-muted,/);
  assert.match(r, /opacity: 1/);
});

test("what lies behind a dialog gets darker under every theme", () => {
  const r = rule(".realmid-signin__overlay::before");
  assert.doesNotMatch(r, /var\(/, "a colour of the theme is light in a dark theme");
  assert.match(r, /background: black/);
  assert.match(rule(".realmid-signin__dialog"), /border: 1px solid var\(--realmid-border,/);
});

test("a dialog taller than the window scrolls and keeps its buttons in sight", () => {
  assert.match(rule(".realmid-signin__dialog"), /max-height: 100%/);
  assert.match(rule(".realmid-signin__dialog"), /overflow: auto/);
  // The row brings the room below it: with a padding of the dialog under it, the last lines stay hidden behind the row.
  assert.match(rule(".realmid-signin__dialog"), /padding: [^;]* 0;/);
  const r = rule(".realmid-signin__dialog > .realmid-signin__actions");
  assert.doesNotMatch(r, /margin-bottom/);
  assert.match(r, /position: sticky/);
  assert.match(r, /bottom: 0/);
  assert.match(r, /background: var\(--realmid-surface,/);
});

test("the stylesheet is exported and built", () => {
  const j = JSON.parse(read("../package.json"));
  assert.equal(j.exports["./who-can-open.css"], "./dist/who-can-open.css");
  assert.match(j.scripts.build, /src\/who-can-open\.css/);
});
