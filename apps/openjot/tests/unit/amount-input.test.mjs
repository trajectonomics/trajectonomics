import { test } from "node:test";
import assert from "node:assert/strict";
import {
  amountSatang,
  appendAmountKey,
  applyReconcileKey,
  clampPastedAmount,
  MAX_AMOUNT_SATANG,
} from "../../src/lib/amountInput.ts";

test("a digit on a selected value replaces it and ends the selection", () => {
  assert.deepEqual(applyReconcileKey("12450", "7", true), { expr: "7", replacing: false });
  assert.deepEqual(applyReconcileKey("12450", "0", true), { expr: "0", replacing: false });
});

test("a dot on a selected value gives 0.", () => {
  assert.deepEqual(applyReconcileKey("12450", ".", true), { expr: "0.", replacing: false });
});

test("an operator on a selected value appends to it, so 12450 + 500 still works", () => {
  assert.deepEqual(applyReconcileKey("12450", "+", true), { expr: "12450+", replacing: false });
  assert.deepEqual(applyReconcileKey("12450", "-", true), { expr: "12450-", replacing: false });
  assert.deepEqual(applyReconcileKey("12450", "×", true), { expr: "12450×", replacing: false });
  assert.deepEqual(applyReconcileKey("12450", "÷", true), { expr: "12450÷", replacing: false });
  assert.deepEqual(applyReconcileKey("12450", "%", true), { expr: "12450%", replacing: false });
  const typed = applyReconcileKey("12450", "+", true);
  assert.deepEqual(applyReconcileKey(typed.expr, "5", typed.replacing), {
    expr: "12450+5",
    replacing: false,
  });
});

test("BS on a selected value gives 0", () => {
  assert.deepEqual(applyReconcileKey("12450", "BS", true), { expr: "0", replacing: false });
});

test("AC clears to 0 whether or not the value is selected", () => {
  assert.deepEqual(applyReconcileKey("12450", "AC", true), { expr: "0", replacing: false });
  assert.deepEqual(applyReconcileKey("12450", "AC", false), { expr: "0", replacing: false });
});

test("= leaves the expression for the caller to evaluate and ends the selection", () => {
  assert.deepEqual(applyReconcileKey("12450+500", "=", true), { expr: "12450+500", replacing: false });
  assert.deepEqual(applyReconcileKey("12450+500", "=", false), { expr: "12450+500", replacing: false });
});

test("without a selection the keys act as they did before", () => {
  assert.deepEqual(applyReconcileKey("0", "7", false), { expr: "7", replacing: false });
  assert.deepEqual(applyReconcileKey("12", "3", false), { expr: "123", replacing: false });
  assert.deepEqual(applyReconcileKey("12", ".", false), { expr: "12.", replacing: false });
  assert.deepEqual(applyReconcileKey("12", "+", false), { expr: "12+", replacing: false });
  assert.deepEqual(applyReconcileKey("125", "BS", false), { expr: "12", replacing: false });
  assert.deepEqual(applyReconcileKey("5", "BS", false), { expr: "0", replacing: false });
});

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
