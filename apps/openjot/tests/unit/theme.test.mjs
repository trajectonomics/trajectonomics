import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { loadSavedTheme, normalizeTheme, saveTheme } from "../../src/lib/theme.ts";

// theme.ts reads the browser globals when it is called, so a tiny fake is enough.
const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  },
};
globalThis.document = { documentElement: { dataset: {} } };

beforeEach(() => {
  store.clear();
  globalThis.document.documentElement.dataset = {};
});

test("a fresh install defaults to the Black & Orange theme", () => {
  assert.equal(loadSavedTheme(), "orange-black");
});

test("pink and orange choices survive", () => {
  store.set("moojot_theme", "pink-white");
  assert.equal(loadSavedTheme(), "pink-white");
  store.set("moojot_theme", "orange-black");
  assert.equal(loadSavedTheme(), "orange-black");
});

test("a saved Trajectonomics theme moves to Black & Orange and is written back", () => {
  store.set("moojot_theme", "trajectonomics");
  assert.equal(loadSavedTheme(), "orange-black");
  // The same key, rewritten, so the next cold start paints orange before the app runs.
  assert.equal(store.get("moojot_theme"), "orange-black");
});

test("an unknown saved value falls back to Black & Orange", () => {
  for (const value of ["", "dark", "light", "pink", "null"]) {
    store.set("moojot_theme", value);
    assert.equal(loadSavedTheme(), "orange-black", JSON.stringify(value));
  }
});

test("normalizeTheme keeps only Pink & White and sends everything else to Black & Orange", () => {
  assert.equal(normalizeTheme("trajectonomics"), "orange-black");
  assert.equal(normalizeTheme(undefined), "orange-black");
  assert.equal(normalizeTheme(null), "orange-black");
  assert.equal(normalizeTheme("dark"), "orange-black");
  assert.equal(normalizeTheme("orange-black"), "orange-black");
  assert.equal(normalizeTheme("pink-white"), "pink-white");
});

test("without a window the default is Black & Orange", () => {
  const saved = globalThis.window;
  globalThis.window = undefined;
  try {
    assert.equal(loadSavedTheme(), "orange-black");
  } finally {
    globalThis.window = saved;
  }
});

test("a storage that throws falls back to Black & Orange", () => {
  const saved = globalThis.window.localStorage;
  globalThis.window.localStorage = {
    getItem: () => {
      throw new Error("storage restricted");
    },
    setItem: () => {
      throw new Error("storage restricted");
    },
  };
  try {
    assert.equal(loadSavedTheme(), "orange-black");
  } finally {
    globalThis.window.localStorage = saved;
  }
});

test("saving keeps the old key and paints the theme id itself", () => {
  saveTheme("orange-black");
  assert.equal(store.get("moojot_theme"), "orange-black");
  assert.equal(globalThis.document.documentElement.dataset.theme, "orange-black");

  saveTheme("pink-white");
  assert.equal(store.get("moojot_theme"), "pink-white");
  assert.equal(globalThis.document.documentElement.dataset.theme, "pink-white");
});

const { loadSavedHand, saveHand } = await import("../../src/lib/theme.ts");

test("the hand choice defaults to right and keeps a saved right or left", () => {
  assert.equal(loadSavedHand(), "right");
  store.set("moojot_hand", "left");
  assert.equal(loadSavedHand(), "left");
  store.set("moojot_hand", "right");
  assert.equal(loadSavedHand(), "right");
  for (const value of ["", "Left", "centre", "null"]) {
    store.set("moojot_hand", value);
    assert.equal(loadSavedHand(), "right", JSON.stringify(value));
  }
});

test("the hand choice is right when storage throws, and without a window", () => {
  const saved = globalThis.window.localStorage;
  globalThis.window.localStorage = {
    getItem() {
      throw new Error("storage restricted");
    },
    setItem() {
      throw new Error("storage restricted");
    },
  };
  try {
    assert.equal(loadSavedHand(), "right");
  } finally {
    globalThis.window.localStorage = saved;
  }

  const savedWindow = globalThis.window;
  try {
    globalThis.window = undefined;
    assert.equal(loadSavedHand(), "right");
    assert.doesNotThrow(() => saveHand("left"));
    assert.doesNotThrow(() => saveTheme("pink-white"));
  } finally {
    globalThis.window = savedWindow;
  }
});

test("saving the hand keeps the key and a refused write does not throw", () => {
  saveHand("left");
  assert.equal(store.get("moojot_hand"), "left");
  saveHand("right");
  assert.equal(store.get("moojot_hand"), "right");

  const saved = globalThis.window.localStorage;
  globalThis.window.localStorage = {
    getItem: () => null,
    setItem() {
      throw new Error("storage restricted");
    },
  };
  try {
    assert.doesNotThrow(() => saveHand("left"));
    // A refused theme write still paints the page for this session.
    globalThis.document.documentElement.dataset = {};
    assert.doesNotThrow(() => saveTheme("pink-white"));
    assert.equal(globalThis.document.documentElement.dataset.theme, "pink-white");
  } finally {
    globalThis.window.localStorage = saved;
  }
});
