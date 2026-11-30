import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EYE_CENTRES,
  EXPRESSIONS,
  nextBlinkDelayMs,
  nextGlance,
  nextGlanceDelayMs,
} from "../../src/lib/robotFace.ts";

test("every specified expression is in the known set", () => {
  for (const expression of [
    "neutral",
    "blink",
    "happy",
    "surprised",
    "wink",
    "love",
    "sleepy",
    "lookLeft",
    "lookRight",
    "off",
    "boot",
  ]) {
    assert.ok(EXPRESSIONS.includes(expression), expression);
  }
  assert.equal(new Set(EXPRESSIONS).size, EXPRESSIONS.length);
});

test("the eyes sit where wave.webp had them", () => {
  assert.deepEqual(EYE_CENTRES, [
    { x: 102, y: 119 },
    { x: 172.5, y: 119 },
  ]);
});

test("blink delays stay in 2800–6000 ms", () => {
  for (const value of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.999999, 1]) {
    const delay = nextBlinkDelayMs(() => value);
    assert.ok(delay >= 2800 && delay <= 6000, `${value} -> ${delay}`);
  }
});

test("glance delays stay in 9000–18000 ms", () => {
  for (const value of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.999999, 1]) {
    const delay = nextGlanceDelayMs(() => value);
    assert.ok(delay >= 9000 && delay <= 18000, `${value} -> ${delay}`);
  }
});

test("a fixed rand() always gives the same delays", () => {
  const fixed = () => 0.42;
  assert.equal(nextBlinkDelayMs(fixed), nextBlinkDelayMs(fixed));
  assert.equal(nextGlanceDelayMs(fixed), nextGlanceDelayMs(fixed));
  // Different rand() values do move the answer.
  assert.notEqual(nextBlinkDelayMs(() => 0), nextBlinkDelayMs(() => 1));
});

test("a glance looks one way or the other", () => {
  assert.equal(nextGlance(() => 0.2), "lookLeft");
  assert.equal(nextGlance(() => 0.8), "lookRight");
  assert.equal(nextGlance(() => 0.2), nextGlance(() => 0.2));
});
