import { test } from "node:test";
import assert from "node:assert/strict";
import { installLoadHooks } from "./helpers/load-hooks.mjs";

installLoadHooks();

const { asset } = await import("../../src/lib/assets.ts");

test("an asset path is returned under the app's base", () => {
  // The Android build's base is empty, the hook's stand-in for the real `$app/paths`.
  assert.equal(asset(""), "");
  assert.equal(asset("/mascot/robot/open.webp"), "/mascot/robot/open.webp");
  assert.equal(asset("/mascot/robot/scanning.webp"), "/mascot/robot/scanning.webp");
});
