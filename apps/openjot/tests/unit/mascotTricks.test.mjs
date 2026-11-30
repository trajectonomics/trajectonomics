import { test } from "node:test";
import assert from "node:assert/strict";
import {
  IDLE_TRICK_NAMES,
  IDLE_TRICKS,
  TAP_TRICKS,
  TRICKS,
  nextIdleDelayMs,
  pickIdleTrick,
  pickTrick,
  prefersReducedMotion,
  trickAnimationClass,
  trickFace,
} from "../../src/lib/mascotTricks.ts";

test("a tap trick never repeats the one just played", () => {
  for (const last of TAP_TRICKS) {
    for (const value of [0, 0.1, 0.33, 0.5, 0.77, 0.999999, 1]) {
      const next = pickTrick(last, () => value);
      assert.notEqual(next, last, `last ${last}, rand ${value}`);
      assert.ok(TAP_TRICKS.includes(next), next);
    }
  }
});

test("a tap trick is deterministic for a fixed rand()", () => {
  const fixed = () => 0.42;
  assert.equal(pickTrick(null, fixed), pickTrick(null, fixed));
  assert.equal(pickTrick("hop", fixed), pickTrick("hop", fixed));
  assert.equal(pickTrick(null, () => 0), pickTrick(null, () => 0));
  assert.equal(pickTrick(null, () => 1), TAP_TRICKS.at(-1));
});

test("idle tricks are only the gentle ones", () => {
  for (const value of [0, 0.2, 0.4, 0.6, 0.8, 0.999999, 1]) {
    assert.ok(IDLE_TRICK_NAMES.includes(pickIdleTrick(() => value)));
  }
  assert.deepEqual([...IDLE_TRICK_NAMES].sort(), [
    "flip",
    "hopSmall",
    "lookLeft",
    "lookRight",
    "nod",
    "sleepy",
  ]);
});

test("idle delays stay in 8000–15000 ms and are deterministic", () => {
  for (const value of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.999999, 1]) {
    const delay = nextIdleDelayMs(() => value);
    assert.ok(delay >= 8000 && delay <= 15000, `${value} -> ${delay}`);
  }
  const fixed = () => 0.5;
  assert.equal(nextIdleDelayMs(fixed), nextIdleDelayMs(fixed));
});

test("every trick pairs a move with a face", () => {
  for (const [name, trick] of [...Object.entries(TRICKS), ...Object.entries(IDLE_TRICKS)]) {
    assert.equal(typeof trick.face, "string", name);
    assert.ok(trick.face.length > 0, name);
    assert.ok(trick.durationMs > 0, name);
  }
  for (const name of TAP_TRICKS) {
    assert.equal(trickFace(name), TRICKS[name].face);
  }
  // The stroll mirrors the body with scaleX, so a glance would point backwards.
  assert.equal(TRICKS.stroll.face, "happy");
});

test("moving tricks have a keyframe class; face-only idle tricks do not", () => {
  for (const name of TAP_TRICKS) {
    assert.ok(trickAnimationClass(name), name);
  }
  assert.equal(trickAnimationClass("sleepy"), null);
  assert.equal(trickAnimationClass("lookLeft"), null);
  assert.equal(trickAnimationClass("lookRight"), null);
  assert.ok(trickAnimationClass("nod"));
  assert.ok(trickAnimationClass("hopSmall"));
  assert.equal(trickAnimationClass(null), null);
});

test("reduced motion is read safely without a browser", () => {
  assert.equal(prefersReducedMotion(), false);
});
