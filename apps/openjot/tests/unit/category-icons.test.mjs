// Stored category icon keys are user data: every key the old {#if} chain handled must still draw
// an icon, and a key we have never heard of must fall back instead of breaking the screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORY_ICON, categoryIcon } from "../../src/lib/categoryIcons.ts";
import { ICON_NAMES } from "../../../../packages/brand/src/icons/names.ts";

// The 32 keys the old CategoryIcon.svelte chain matched, with the Slab Cut name each keeps.
const OLD_KEYS = {
  utensils: "utensils",
  coffee: "coffee",
  car: "car",
  "shopping-basket": "shopping-basket",
  "shopping-bag": "shopping-bag",
  shirt: "shirt",
  film: "film",
  "gamepad-2": "gamepad",
  music: "music",
  home: "house",
  "heart-pulse": "heart-pulse",
  dumbbell: "dumbbell",
  users: "users",
  "paw-print": "paw-print",
  gift: "gift",
  plane: "plane",
  "graduation-cap": "graduation-cap",
  "book-open": "book-open",
  briefcase: "briefcase",
  "trending-up": "trending-up",
  "credit-card": "credit-card",
  wallet: "wallet",
  "hand-coins": "hand-coins",
  store: "store",
  "rotate-ccw": "rotate-ccw",
  smartphone: "smartphone",
  sparkles: "sparkles",
  star: "star",
  hash: "hash",
  transfer: "arrow-left-right",
  ellipsis: "ellipsis",
  leaf: "leaf",
};

test("every stored category key maps to a brand Slab Cut icon", () => {
  assert.deepEqual({ ...CATEGORY_ICON }, OLD_KEYS);
  for (const [key, name] of Object.entries(OLD_KEYS)) {
    assert.ok(ICON_NAMES.includes(name), `${key} maps to ${name}, which is not in the brand set`);
    assert.equal(categoryIcon(key), name, `${key} does not resolve to ${name}`);
  }
});

test("an unknown key falls back to circle", () => {
  for (const key of ["unknown", "", "gamepad", "some-old-icon", "circle-alert"]) {
    assert.equal(categoryIcon(key), "circle", `${key} should fall back`);
  }
  assert.equal(categoryIcon("home"), "house", "the home key must still be house, not the fallback");
});
