// The Pink & White theme draws a light canvas under white cards, and every word on it clears
// 4.5:1. The figures are computed from the tokens in src/app.css, so a changed colour fails
// here before a screenshot would show it.
//
// Black & Orange is the other half of the promise: it must not change. Its block is held
// byte for byte against the text it had before the depth tokens were added, with only the
// two shared tokens (`--shadow-card`, `--nav-shadow`) allowed in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CSS = readFileSync(new URL("../../src/app.css", import.meta.url), "utf8");

// The Black & Orange block as it was before the Pink & White depth pass.
const ORANGE_BEFORE = `:root[data-theme="orange-black"] {
  color-scheme: dark;

  --bg-canvas: #0a0a0c;
  --bg-card: #141417;
  --bg-card-sub: #1b1b20;
  --bg-input: #0a0a0c;
  --bg-elevated: #1f1f24;
  --border-subtle: rgba(255, 255, 255, 0.1);
  --border-strong: rgba(255, 255, 255, 0.16);

  --text-primary: #ffffff;
  --text-secondary: #d4d4d8;
  --text-muted: #a1a1aa;

  --brand: #ff6b1a;
  --brand-deep: #ea580c;
  --brand-soft: rgba(255, 107, 26, 0.16);
  --brand-border: rgba(255, 107, 26, 0.38);
  --brand-text: #fb923c;

  --hero-from: #ff7a1a;
  --hero-to: #ea580c;
  --hero-btn-bg: #0a0a0c;
  --hero-btn-text: #ffffff;
  --hero-shadow: rgba(124, 45, 18, 0.45);

  --nav-bg: rgba(14, 14, 17, 0.95);
  --track-muted: #26262c;
  --bar-inactive: rgba(255, 255, 255, 0.85);
  --summary-tab-active-bg: #0a0a0c;
  --summary-tab-active-text: #ffffff;
  --btn-contrast-bg: #ffffff;
  --btn-contrast-text: #0a0a0c;
}`;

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

function hex(channel) {
  return Number.parseInt(channel, 16) / 255;
}

/** WCAG relative luminance. */
function luminance(color) {
  const [r, g, b] = color
    .replace("#", "")
    .match(/.{2}/g)
    .map((pair) => {
      const value = hex(pair);
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two `#rrggbb` colours. */
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const WHITE = "#ffffff";
const pink = tokens(themeBlock("pink-white"));
const orange = tokens(themeBlock("orange-black"));

test("Pink & White holds 4.5:1 wherever a word meets a filled colour", () => {
  assert.ok(
    contrast(WHITE, pink["--brand"]) >= 4.5,
    `white on --brand ${pink["--brand"]} must be 4.5:1, is ${contrast(WHITE, pink["--brand"]).toFixed(2)}:1`,
  );
  // #df2572 is the lightest point on the line from #ff4d94 to #d81b6a that clears 4.5:1;
  // the hero's gradient goes darker from there, so the whole hero keeps white text legible.
  assert.ok(
    contrast(WHITE, pink["--hero-from"]) >= 4.5,
    `white on --hero-from ${pink["--hero-from"]} must be 4.5:1, is ${contrast(WHITE, pink["--hero-from"]).toFixed(2)}:1`,
  );
  assert.ok(
    contrast(WHITE, pink["--hero-to"]) >= 4.5,
    `white on --hero-to ${pink["--hero-to"]} must be 4.5:1, is ${contrast(WHITE, pink["--hero-to"]).toFixed(2)}:1`,
  );
});

test("Pink & White words clear 4.5:1 on the canvas and on a white card", () => {
  assert.ok(
    contrast(pink["--text-muted"], pink["--bg-canvas"]) >= 4.5,
    `--text-muted on --bg-canvas must be 4.5:1, is ${contrast(pink["--text-muted"], pink["--bg-canvas"]).toFixed(2)}:1`,
  );
  assert.ok(
    contrast(pink["--brand-text"], pink["--bg-card"]) >= 4.5,
    `--brand-text on --bg-card must be 4.5:1, is ${contrast(pink["--brand-text"], pink["--bg-card"]).toFixed(2)}:1`,
  );
});

test("a white card reads against the Pink & White canvas", () => {
  const ratio = contrast(pink["--bg-card"], pink["--bg-canvas"]);
  assert.ok(ratio >= 1.15, `--bg-card on --bg-canvas must be 1.15:1, is ${ratio.toFixed(2)}:1`);
});

test("Black & Orange is byte for byte the theme it was, plus the two shared tokens", () => {
  const lines = themeBlock("orange-black").split("\n");
  const kept = lines.filter((line) => !/^\s*--(?:shadow-card|nav-shadow):/.test(line)).join("\n");
  assert.equal(kept, ORANGE_BEFORE);
  // The tokens are there so the shared `shadow-xs` and bottom-nav rules draw no depth.
  assert.equal(orange["--nav-shadow"], "none");
  // Byte for byte the `shadow-xs` value the two themes shared before, including its colour hook.
  assert.equal(orange["--shadow-card"], "0 1px 2px 0 var(--tw-shadow-color, #0000000d)");
});

test("Pink & White carries its own card and nav depth", () => {
  assert.match(pink["--shadow-card"], /^0 1px 2px rgba\(90, 20, 50, 0\.06\), 0 6px 16px -6px rgba\(90, 20, 50, 0\.14\)$/);
  assert.equal(pink["--nav-shadow"], "0 -4px 16px rgba(90, 20, 50, 0.06)");
});
