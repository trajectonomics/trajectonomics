// The splash that paints before JavaScript carries literal colours: the theme tokens in
// app.css have not loaded yet. This test fails when those literals drift from each
// theme's --hero-from/--hero-to, which would flash a different orange or pink between the
// system splash and LaunchIntro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const HTML = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../../src/app.css", import.meta.url), "utf8");

/** The `:root[data-theme="…"]` block, braces included. */
function themeBlock(theme) {
  const start = CSS.indexOf(`:root[data-theme="${theme}"]`);
  assert.notEqual(start, -1, `src/app.css has no ${theme} block`);
  const end = CSS.indexOf("\n}", start);
  assert.notEqual(end, -1, `the ${theme} block never closes`);
  return CSS.slice(start, end + 2);
}

/** The custom properties a block declares. */
function tokens(block) {
  const found = {};
  for (const [, name, value] of block.matchAll(/^\s*(--[\w-]+):\s*(.+);$/gm)) {
    found[name] = value.trim();
  }
  return found;
}

const pink = tokens(themeBlock("pink-white"));
const orange = tokens(themeBlock("orange-black"));

test("the static paint's orange matches Black & Orange's hero", () => {
  assert.ok(
    HTML.includes(`linear-gradient(180deg, ${orange["--hero-from"]}, ${orange["--hero-to"]})`),
    `app.html must paint ${orange["--hero-from"]} → ${orange["--hero-to"]}`,
  );
});

test("the static paint's pink matches Pink & White's hero", () => {
  assert.ok(
    HTML.includes(`linear-gradient(180deg, ${pink["--hero-from"]}, ${pink["--hero-to"]})`),
    `app.html must paint ${pink["--hero-from"]} → ${pink["--hero-to"]} under pink-white`,
  );
});

test("the paint is the hero's shape, shown only while the intro will play", () => {
  assert.match(HTML, /id="launch-paint"/);
  // The same two wave paths as the Home hero in src/routes/+page.svelte.
  assert.ok(HTML.includes("M0 150 C90 118 150 176 230 146"));
  assert.ok(HTML.includes("M0 184 C100 158 170 206 250 178"));
  assert.ok(HTML.includes("border-radius: 0 0 28px 28px;"));
  assert.match(HTML, /html\[data-launch\] #launch-paint\s*\{\s*display: block;/);
});

test("the inline script never sets data-launch under reduced motion or openjot_skip_intro", () => {
  assert.match(HTML, /openjot_skip_intro/);
  assert.match(HTML, /prefers-reduced-motion: reduce/);
  assert.match(HTML, /if \(!skipped && !reduced\) document\.documentElement\.dataset\.launch = "1";/);
});
