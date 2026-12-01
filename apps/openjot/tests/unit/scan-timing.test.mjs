import { test } from "node:test";
import assert from "node:assert/strict";
import { PULL_SCAN_MINIMUM_MS, remainingMinimumMs } from "../../src/lib/scanTiming.ts";

test("a scan that has just started holds the whole minimum", () => {
  assert.equal(remainingMinimumMs(1000, 1000), 2500);
  assert.equal(remainingMinimumMs(0, 0), PULL_SCAN_MINIMUM_MS);
});

test("time already spent counts against the minimum", () => {
  assert.equal(remainingMinimumMs(1000, 2000), 1500);
  assert.equal(remainingMinimumMs(500, 1750), 1250);
});

test("a scan that took the minimum or longer waits no more", () => {
  assert.equal(remainingMinimumMs(1000, 3500), 0);
  assert.equal(remainingMinimumMs(1000, 9000), 0);
});

test("a clock that went backwards asks for the minimum, never more", () => {
  assert.equal(remainingMinimumMs(5000, 4000), 2500);
  assert.equal(remainingMinimumMs(5000, 4000, 1800), 1800);
  for (const gone of [-1, -2500, -1e9]) {
    const wait = remainingMinimumMs(0, gone);
    assert.equal(wait, 2500);
    assert.ok(wait <= PULL_SCAN_MINIMUM_MS, `${gone} -> ${wait}`);
  }
});

test("a missing clock reading falls back to the minimum", () => {
  assert.equal(remainingMinimumMs(Number.NaN, 1000), 2500);
  assert.equal(remainingMinimumMs(1000, Number.NaN), 2500);
});

test("a wait is never negative and never above the minimum", () => {
  assert.equal(remainingMinimumMs(1000, 2000, 0), 0);
  assert.equal(remainingMinimumMs(1000, 2000, -500), 0);
  for (const now of [0, 500, 1000, 1500, 2500, 4000, 1e9]) {
    const wait = remainingMinimumMs(1000, now);
    assert.ok(wait >= 0 && wait <= 2500, `${now} -> ${wait}`);
  }
});

test("the pull-down minimum is 2.5 seconds", () => {
  assert.equal(PULL_SCAN_MINIMUM_MS, 2500);
});
