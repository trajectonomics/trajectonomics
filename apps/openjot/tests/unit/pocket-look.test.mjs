import { test } from "node:test";
import assert from "node:assert/strict";
import { pocketLook } from "../../src/lib/pocketLook.ts";
import { CAT_ICONS } from "../../src/lib/styleChoices.ts";

const kbank = { color: "#138f2d" };

test("a pocket keeps its own icon and colour", () => {
  assert.deepEqual(pocketLook({ icon: "trending-up", color: "#22c55e" }, kbank), {
    icon: "trending-up",
    color: "#22c55e",
  });
});

test("a pocket without a style follows its wallet", () => {
  assert.deepEqual(pocketLook({ icon: null, color: null }, kbank), {
    icon: CAT_ICONS.includes("piggy-bank") ? "piggy-bank" : "wallet",
    color: "#138f2d",
  });
});

test("an unknown wallet still gets a readable default", () => {
  const look = pocketLook({ icon: null, color: null }, null);
  assert.equal(look.icon, "wallet");
  assert.equal(look.color, "#64748b");
});

test("only a missing field falls back: an empty stored string is kept as it is", () => {
  assert.deepEqual(pocketLook({ icon: "", color: "" }, kbank), { icon: "", color: "" });
});
