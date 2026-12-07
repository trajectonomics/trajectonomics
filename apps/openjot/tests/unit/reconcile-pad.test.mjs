// The balance check's pad: an untouched pad follows the live balance, and the first key the
// person types makes the value theirs. See src/lib/reconcilePad.ts and ADR 0021.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  actualFromField,
  canSaveAmount,
  defaultOption,
  fieldComputed,
  padKeyTouches,
  reconcilePadValue,
} from "../../src/lib/reconcilePad.ts";

test("an untouched pad follows the live balance", () => {
  // The balance moved from 124.50 to 130 while the sheet was open: the pad shows the new one.
  assert.equal(reconcilePadValue("124.5", false, 13_000), "130");
  // A slot with no computed balance keeps what the pad shows.
  assert.equal(reconcilePadValue("0", false, null), "0");
});

test("a touched pad keeps what was typed", () => {
  assert.equal(reconcilePadValue("50", true, 13_000), "50");
  assert.equal(reconcilePadValue("50", true, null), "50");
});

test("equal is judged against the live balance", () => {
  // Untouched, the shown value is the live balance itself, so the check key saves it as an
  // equal check, not against the value the step opened on.
  const liveSatang = 13_000;
  const shown = reconcilePadValue("124.5", false, liveSatang);
  assert.equal(Math.round(Number(shown) * 100), liveSatang);
});

test("the check key and = leave the pad untouched; digits, operators, AC and backspace touch it", () => {
  // The check key never reaches onKey (Numpad calls onSubmit for it), so only = is listed here.
  assert.equal(padKeyTouches("="), false);
  assert.equal(padKeyTouches("unknown-key"), false);
  for (const key of ["0", "5", "9", ".", "+", "-", "×", "÷", "%", "AC", "BS"]) {
    assert.equal(padKeyTouches(key), true, `${key} should touch the pad`);
  }
});

test("a card's untouched pad follows the live amount owed", () => {
  // A card owing 12,450 ฿ has a balance of −1,245,000: the pad opens on the amount owed.
  assert.equal(reconcilePadValue("0", false, fieldComputed(-1_245_000, true)), "12450");
  assert.equal(fieldComputed(null, true), null);
  assert.equal(fieldComputed(1_245_000, false), 1_245_000);
});

test("a card sends minus the amount owed, unclamped; a wallet still clamps at 0", () => {
  assert.equal(actualFromField(1_245_000, true), -1_245_000);
  // A typed credit (AC, −, 200) is an amount owed of −200: the card's balance is +200.
  assert.equal(actualFromField(-20_000, true), 20_000);
  assert.equal(actualFromField(-20_000, false), 0);
  assert.equal(actualFromField(1_245_000, false), 1_245_000);
});

test("canSaveAmount lets a card save a negative amount owed and refuses a negative balance elsewhere", () => {
  assert.equal(canSaveAmount(-20_000, true), true);
  assert.equal(canSaveAmount(-20_000, false), false);
  assert.equal(canSaveAmount(0, true), true);
  assert.equal(canSaveAmount(0, false), true);
});

test("owing less on a card defaults to a transfer; a wallet's rise defaults to income", () => {
  assert.equal(defaultOption(500, true), "transfer");
  assert.equal(defaultOption(500, false), "income");
  // Owing more is spending on either.
  assert.equal(defaultOption(-500, true), "spending");
  assert.equal(defaultOption(-500, false), "spending");
  assert.equal(defaultOption(0, true), null);
  assert.equal(defaultOption(null, false), null);
});
