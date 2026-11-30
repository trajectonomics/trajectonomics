import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { hasSavedMascot, loadSavedMascot, mascotForTheme, saveMascot } from "../../src/lib/mascot.ts";

// mascot.ts reads the browser globals when it is called, so a tiny fake is enough.
// The Android bridge is added per test; without it the app runs on the desktop build.
const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  },
};

beforeEach(() => {
  store.clear();
  delete globalThis.window.MooJotAndroid;
});

// Moo is hidden for now (owner, 2026-12-01): the app always draws the robot, but the
// saved choice, the Moo assets and the launcher alias stay so it can come back.
test("every install draws the robot, whatever was saved", () => {
  store.set("openjot_mascot", "moo");
  assert.equal(loadSavedMascot(), "robot");

  store.set("openjot_mascot", "robot");
  assert.equal(loadSavedMascot(), "robot");

  store.delete("openjot_mascot");
  assert.equal(loadSavedMascot(), "robot");
});

test("the theme no longer decides the mascot: every theme shows the robot", () => {
  for (const theme of ["trajectonomics", "pink-white", "orange-black"]) {
    store.set("moojot_theme", theme);
    assert.equal(loadSavedMascot(), "robot", theme);
  }
});

test("an unknown saved mascot still gives the robot", () => {
  for (const value of ["", "pig", "ROBOT", "robot ", "null"]) {
    store.set("openjot_mascot", value);
    assert.equal(loadSavedMascot(), "robot", JSON.stringify(value));
  }
});

test("saving still writes openjot_mascot and hands it to the Android bridge", () => {
  const calls = [];
  globalThis.window.MooJotAndroid = { setMascot: (mascot) => calls.push(mascot) };

  saveMascot("moo");
  assert.equal(store.get("openjot_mascot"), "moo");
  saveMascot("robot");
  assert.equal(store.get("openjot_mascot"), "robot");
  assert.deepEqual(calls, ["moo", "robot"]);
});

test("saving does not throw when the Android bridge is absent", () => {
  assert.doesNotThrow(() => saveMascot("robot"));
  assert.equal(store.get("openjot_mascot"), "robot");

  // An older bridge without the method is just as harmless.
  globalThis.window.MooJotAndroid = { hasGalleryPermission: () => true };
  assert.doesNotThrow(() => saveMascot("moo"));
  assert.equal(store.get("openjot_mascot"), "moo");
});

test("mascotForTheme gives the robot for every theme", () => {
  assert.equal(mascotForTheme("trajectonomics"), "robot");
  assert.equal(mascotForTheme("pink-white"), "robot");
  assert.equal(mascotForTheme("orange-black"), "robot");
});

test("hasSavedMascot is true only once a valid mascot is saved", () => {
  assert.equal(hasSavedMascot(), false);
  store.set("openjot_mascot", "cat");
  assert.equal(hasSavedMascot(), false);
  saveMascot("moo");
  assert.equal(hasSavedMascot(), true);
});
