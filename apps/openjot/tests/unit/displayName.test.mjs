import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  loadDisplayName,
  normalizeDisplayName,
  saveDisplayName,
} from "../../src/lib/displayName.ts";

// displayName.ts reads the browser globals when it is called, so a tiny fake is enough
// (as in mascot.test.mjs).
const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  },
};

beforeEach(() => {
  store.clear();
});

test("a fresh install has no name", () => {
  assert.equal(loadDisplayName(), "");
});

test("normalizing trims the ends and collapses inner whitespace", () => {
  assert.equal(normalizeDisplayName("  Prame  "), "Prame");
  assert.equal(normalizeDisplayName("Prame\t\tT."), "Prame T.");
  assert.equal(normalizeDisplayName("  Nong   Moo  "), "Nong Moo");
  assert.equal(normalizeDisplayName(""), "");
  assert.equal(normalizeDisplayName("   \n\t "), "");
});

test("normalizing caps the name at 30 characters", () => {
  const long = "a".repeat(40);
  assert.equal(normalizeDisplayName(long), "a".repeat(30));
  assert.equal(normalizeDisplayName(long).length, 30);
  // A trailing space that the cap exposes is trimmed away.
  assert.equal(normalizeDisplayName(`${"a".repeat(29)} b`), "a".repeat(29));
});

test("the cap never splits an emoji in half", () => {
  // 29 letters plus an emoji: the emoji is the 31st and 32nd UTF-16 unit.
  const name = `${"a".repeat(29)}🐷`;
  const normalized = normalizeDisplayName(name);
  assert.equal(normalized, "a".repeat(29));
  assert.ok(!/[\uD800-\uDBFF]$/.test(normalized), "no lone high surrogate");
});

test("a saved name is read back", () => {
  saveDisplayName("  Prame  ");
  assert.equal(store.get("openjot_display_name"), "Prame");
  assert.equal(loadDisplayName(), "Prame");
});

test("saving an empty name removes the key", () => {
  saveDisplayName("Prame");
  assert.equal(store.has("openjot_display_name"), true);

  saveDisplayName("   ");
  assert.equal(store.has("openjot_display_name"), false);
  assert.equal(loadDisplayName(), "");
});

test("a stored value is normalized when it is read", () => {
  store.set("openjot_display_name", "  Prame   T.  ");
  assert.equal(loadDisplayName(), "Prame T.");
});

test("a missing or blocked localStorage gives an empty name", () => {
  const saved = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    },
  };
  try {
    assert.equal(loadDisplayName(), "");
    assert.doesNotThrow(() => saveDisplayName("Prame"));
  } finally {
    globalThis.window = saved;
  }
});
