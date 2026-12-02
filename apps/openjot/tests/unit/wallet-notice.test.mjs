import { test } from "node:test";
import assert from "node:assert/strict";
import { belowZeroAfter } from "../../src/lib/walletNotice.ts";

test("a slot that stays at or above zero gets no notice", () => {
  assert.equal(belowZeroAfter(10_000, 10_000), null);
  assert.equal(belowZeroAfter(10_000, 1), null);
  assert.equal(belowZeroAfter(0, 0), null);
});

test("a slot that would go below zero reports the negative result", () => {
  assert.equal(belowZeroAfter(10_000, 15_000), -5_000);
  assert.equal(belowZeroAfter(0, 100), -100);
});

test("an unknown balance never warns", () => {
  assert.equal(belowZeroAfter(null, 500), null);
  assert.equal(belowZeroAfter(null, 500, 1_000), null);
});

test("editing the same slot adds the record's previous amount back first", () => {
  // 200 left, this record already took 50, and now takes 300: 200 + 50 - 300 = -50.
  assert.equal(belowZeroAfter(20_000, 30_000, 5_000), -5_000);
  // The same edit, but the record used to take 150: 200 + 150 - 300 = +50, no notice.
  assert.equal(belowZeroAfter(20_000, 30_000, 15_000), null);
});
