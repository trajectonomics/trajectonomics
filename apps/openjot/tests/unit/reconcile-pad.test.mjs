// The balance check's pad: an untouched pad follows the live balance, and the first key the
// person types makes the value theirs. See src/lib/reconcilePad.ts and ADR 0021.
import { test } from "node:test";
import assert from "node:assert/strict";
import { padKeyTouches, reconcilePadValue } from "../../src/lib/reconcilePad.ts";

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
