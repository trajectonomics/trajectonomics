import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyGroupedDecimalInput,
  caretAfterKeptCharacters,
  sanitizeDecimalInput,
} from "../../src/lib/decimalInput.ts";
import { parseBahtInput, parseUnitsInput } from "../../src/lib/holdings.ts";
import { evalCalcExpression } from "../../src/lib/format.ts";

test("the units field refuses text a phone keyboard still sends", () => {
  assert.equal(sanitizeDecimalInput("BTC"), "");
  assert.equal(sanitizeDecimalInput("0.5BTC"), "0.5");
});

test("the field drops what parsing already ignored and groups the rest", () => {
  assert.equal(sanitizeDecimalInput("1,234.50"), "1,234.50");
  assert.equal(sanitizeDecimalInput(" 12 34 "), "1,234");
});

test("only the first decimal point stays", () => {
  assert.equal(sanitizeDecimalInput("1.2.3"), "1.2");
  assert.equal(sanitizeDecimalInput(".5"), ".5");
});

test("Thai digits read as the digits they are", () => {
  assert.equal(sanitizeDecimalInput("๑๒.๕"), "12.5");
  assert.equal(sanitizeDecimalInput("๐.๒๕"), "0.25");
});

test("an empty field stays empty", () => {
  assert.equal(sanitizeDecimalInput(""), "");
});

test("thousands are grouped as the person types, the fraction untouched", () => {
  assert.equal(sanitizeDecimalInput("0005"), "5");
  assert.equal(sanitizeDecimalInput("000.5"), "0.5");
  assert.equal(sanitizeDecimalInput("0"), "0");
  assert.equal(sanitizeDecimalInput("120000"), "120,000");
  assert.equal(sanitizeDecimalInput("1234567.89"), "1,234,567.89");
  assert.equal(sanitizeDecimalInput("999"), "999");
  assert.equal(sanitizeDecimalInput("1000"), "1,000");
  // While typing: a trailing point and a short fraction stay exactly as typed.
  assert.equal(sanitizeDecimalInput("1200."), "1,200.");
  assert.equal(sanitizeDecimalInput("1200.5"), "1,200.5");
  assert.equal(sanitizeDecimalInput("1200.50"), "1,200.50");
  // Units keep every fraction digit; baht fields pass their two-decimal cap.
  assert.equal(sanitizeDecimalInput("1234.5678"), "1,234.5678");
  assert.equal(sanitizeDecimalInput("1234.5678", 2), "1,234.56");
  assert.equal(sanitizeDecimalInput("1234.", 2), "1,234.");
});

test("a grouped value parses exactly as the ungrouped one did", () => {
  for (const [grouped, ungrouped] of [
    ["120,000", "120000"],
    ["1,234.50", "1234.50"],
    ["1,234,567.89", "1234567.89"],
  ]) {
    assert.equal(sanitizeDecimalInput(grouped), sanitizeDecimalInput(ungrouped));
  }
  // The parsers the fields save through (#1482): holdings strip commas, the record
  // sheet's calculator does, and the payback and budget parsers strip them too.
  assert.equal(parseBahtInput("1,234.50"), parseBahtInput("1234.50"));
  assert.equal(parseBahtInput(sanitizeDecimalInput("1234.50")), 123_450);
  assert.equal(parseUnitsInput(sanitizeDecimalInput("1250.5")), "1250.5");
  assert.equal(evalCalcExpression(sanitizeDecimalInput("1200", 2)), 1200);
  assert.equal(evalCalcExpression("1,200+30"), evalCalcExpression("1200+30"));
});

test("the caret stays after the digit it followed, commas skipped", () => {
  // At the end, through a trailing point, and in the middle of the integer part.
  assert.equal(caretAfterKeptCharacters("120,000", 6), 7);
  assert.equal(caretAfterKeptCharacters("1,200.", 5), 6);
  assert.equal(caretAfterKeptCharacters("12,934", 3), 4);
  assert.equal(caretAfterKeptCharacters("1,234.50", 7), 8);
  assert.equal(caretAfterKeptCharacters("1,234", 0), 0);
  assert.equal(caretAfterKeptCharacters("1,234", 99), 5);
});

test("applying the input groups in place and restores the caret by kept characters", () => {
  const field = (value, selectionStart) => ({
    value,
    selectionStart,
    setSelectionRange(start, end) {
      assert.equal(start, end);
      this.selectionStart = start;
    },
  });

  // Typing the fourth digit at the end: the comma lands before the caret's digit.
  const atEnd = field("1200", 4);
  assert.equal(applyGroupedDecimalInput(atEnd, 2), "1,200");
  assert.equal(atEnd.selectionStart, 5);

  // The trailing point being typed: the caret stays after it, not before it.
  const trailingDot = field("1200.", 5);
  assert.equal(applyGroupedDecimalInput(trailingDot, 2), "1,200.");
  assert.equal(trailingDot.selectionStart, 6);

  // Inserting a digit in the middle: the caret stays after the inserted digit.
  const middle = field("12934", 3);
  assert.equal(applyGroupedDecimalInput(middle, 2), "12,934");
  assert.equal(middle.selectionStart, 4);

  // A paste with commas parses and lands grouped, caret at the end.
  const pasted = field("1,234.50", 8);
  assert.equal(applyGroupedDecimalInput(pasted, 2), "1,234.50");
  assert.equal(pasted.selectionStart, 8);

  // No selection (a programmatic fill): the caret goes to the end.
  const noSelection = field("120000", null);
  assert.equal(applyGroupedDecimalInput(noSelection), "120,000");
  assert.equal(noSelection.selectionStart, 7);
});
