import { test } from "node:test";
import assert from "node:assert/strict";
import { get } from "svelte/store";
import { installLoadHooks } from "./helpers/load-hooks.mjs";

installLoadHooks();

const { activeMascot } = await import("../../src/lib/themeStore.ts");

test("the shared mascot store starts on the robot, whatever an install saved", () => {
  const store = new Map([["openjot_mascot", "moo"]]);
  globalThis.window = {
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, value),
    },
  };
  assert.equal(get(activeMascot), "robot");
});

test("a component can subscribe to the mascot and follows a later change", () => {
  const seen = [];
  const stop = activeMascot.subscribe((value) => seen.push(value));
  activeMascot.set("moo");
  activeMascot.set("robot");
  stop();
  assert.deepEqual(seen, ["robot", "moo", "robot"]);
  assert.equal(get(activeMascot), "robot");
});
