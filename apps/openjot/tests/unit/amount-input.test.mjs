import { test } from "node:test";
import assert from "node:assert/strict";
import { appendAmountKey, clampPastedAmount } from "../../src/lib/amountInput.ts";

test("a second decimal digit is accepted and a third is ignored", () => {
  assert.equal(appendAmountKey("9999999999.9", "9"), "9999999999.99");
  assert.equal(appendAmountKey("9999999999.99", "9"), "9999999999.99");
});

test("one dot per number", () => {
  assert.equal(appendAmountKey("5.", "."), "5.");
  assert.equal(appendAmountKey("", "."), "0.");
  assert.equal(appendAmountKey("0", "."), "0.");
  assert.equal(appendAmountKey("12+", "."), "12+0.");
});

test("ten integer digits at most", () => {
  assert.equal(appendAmountKey("1234567890", "1"), "1234567890");
  assert.equal(appendAmountKey("9999999999", "9"), "9999999999");
});

test("a digit on the starting zero replaces it", () => {
  assert.equal(appendAmountKey("0", "7"), "7");
  assert.equal(appendAmountKey("0", "0"), "0");
});

test("operators append like any other key", () => {
  assert.equal(appendAmountKey("12", "+"), "12+");
  assert.equal(appendAmountKey("12+3", "×"), "12+3×");
  assert.equal(appendAmountKey("12+3×", "4"), "12+3×4");
});

test("pasted text keeps the first number, truncated to two decimals", () => {
  assert.equal(clampPastedAmount("฿1,234.567"), "1234.56");
  assert.equal(clampPastedAmount("12.3"), "12.3");
  assert.equal(clampPastedAmount("spent 250 baht"), "250");
});

test("pasted text over ten integer digits or with no number is refused", () => {
  assert.equal(clampPastedAmount("12345678901"), null);
  assert.equal(clampPastedAmount("abc"), null);
  assert.equal(clampPastedAmount(""), null);
});
