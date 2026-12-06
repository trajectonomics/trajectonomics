import { test } from "node:test";
import assert from "node:assert/strict";
import { amountNeedle } from "../../src/lib/searchAmount.ts";

test("a number is cleaned into the needle an amount is matched with", () => {
  assert.equal(amountNeedle("539"), "539");
  assert.equal(amountNeedle("1,539"), "1539");
  assert.equal(amountNeedle("฿ 539"), "539");
  assert.equal(amountNeedle("539 baht"), "539");
  assert.equal(amountNeedle("539 บาท"), "539");
  assert.equal(amountNeedle("539.5"), "539.5");
  assert.equal(amountNeedle("539."), "539");
});

test("a single digit is not an amount, so the text search still runs for it", () => {
  assert.equal(amountNeedle("5"), null);
});

test("anything that is not a number has no amount needle", () => {
  assert.equal(amountNeedle("food"), null);
  assert.equal(amountNeedle(""), null);
  assert.equal(amountNeedle("539.555"), null);
});
