import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeDecimalInput } from "../../src/lib/decimalInput.ts";

test("the units field refuses text a phone keyboard still sends", () => {
  assert.equal(sanitizeDecimalInput("BTC"), "");
  assert.equal(sanitizeDecimalInput("0.5BTC"), "0.5");
});

test("the units field drops what parsing already ignored", () => {
  assert.equal(sanitizeDecimalInput("1,234.50"), "1234.50");
  assert.equal(sanitizeDecimalInput(" 12 34 "), "1234");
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
