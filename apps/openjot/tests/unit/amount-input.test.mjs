import { test } from "node:test";
import assert from "node:assert/strict";
import {
  amountSatang,
  appendAmountKey,
  clampPastedAmount,
  MAX_AMOUNT_SATANG,
} from "../../src/lib/amountInput.ts";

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

test("a pasted leading-dot decimal keeps its leading zero", () => {
  assert.equal(clampPastedAmount(".5"), "0.5");
  assert.equal(clampPastedAmount("฿.5"), "0.5");
  assert.equal(clampPastedAmount("  .25"), "0.25");
});

test("a pasted negative amount is refused", () => {
  assert.equal(clampPastedAmount("-50"), null);
  assert.equal(clampPastedAmount("฿-1,234.56"), null);
  assert.equal(clampPastedAmount("-.5"), null);
  assert.equal(clampPastedAmount("spent -50"), null);
});

test("a result at the amount cap is allowed and one satang over is refused", () => {
  assert.equal(MAX_AMOUNT_SATANG, 999_999_999_999);
  assert.equal(amountSatang(9_999_999_999.99), MAX_AMOUNT_SATANG);
  assert.equal(amountSatang(9_999_999_999.98), MAX_AMOUNT_SATANG - 1);
  assert.equal(amountSatang(10_000_000_000), null);
  assert.equal(amountSatang(9_999_999_999 * 9_999_999_999), null);
});

test("a negative result keeps its sign for the sheet to clamp", () => {
  assert.equal(amountSatang(-5), -500);
  assert.equal(amountSatang(0), 0);
});
