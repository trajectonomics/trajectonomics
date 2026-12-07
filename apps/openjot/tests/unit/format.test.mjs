import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evalCalcExpression,
  formatBaht,
  formatCardBaht,
  formatShortDate,
  todayYmd,
} from "../../src/lib/format.ts";

test("a card balance shows an explicit plus only in credit", () => {
  assert.equal(formatCardBaht(-985_000), "-9,850 ฿");
  assert.equal(formatCardBaht(20_000), "+200 ฿");
  assert.equal(formatCardBaht(0), "0 ฿");
});

test("baht amounts group thousands and keep the satang when there are any", () => {
  assert.equal(formatBaht(0), "0");
  assert.equal(formatBaht(1), "0.01");
  assert.equal(formatBaht(99), "0.99");
  assert.equal(formatBaht(100), "1");
  assert.equal(formatBaht(292250), "2,922.50");
  assert.equal(formatBaht(123456789), "1,234,567.89");
  assert.equal(formatBaht(100000000), "1,000,000");
});

test("a negative amount keeps its sign, and the symbol is optional", () => {
  assert.equal(formatBaht(-100), "-1");
  assert.equal(formatBaht(-292250), "-2,922.50");
  assert.equal(formatBaht(292250, true), "2,922.50 ฿");
  assert.equal(formatBaht(-1, true), "-0.01 ฿");
});

test("amounts are rounded to whole satang, including huge ones", () => {
  assert.equal(formatBaht(149), "1.49");
  assert.equal(formatBaht(150), "1.50");
  assert.equal(formatBaht(0.4), "0");
  assert.equal(formatBaht(2 ** 40), "10,995,116,277.76");
  assert.equal(formatBaht(-(2 ** 40)), "-10,995,116,277.76");
});

test("the calculator applies precedence and rounds to two decimals", () => {
  assert.equal(evalCalcExpression("1+2*3"), 7);
  assert.equal(evalCalcExpression("(none)"), null);
  for (const op of ["+", "-", "×", "÷", "%"]) {
    assert.equal(evalCalcExpression(`12450${op}`), 12450, `trailing ${op}`);
  }
  assert.equal(evalCalcExpression("12450+500×"), 12950);
  assert.equal(evalCalcExpression("10/4"), 2.5);
  assert.equal(evalCalcExpression("10%3"), 1);
  assert.equal(evalCalcExpression("1/3"), 0.33);
  assert.equal(evalCalcExpression("2/3"), 0.67);
  assert.equal(evalCalcExpression("2.345+0"), 2.35);
  assert.equal(evalCalcExpression("1 - 2 - 3"), -4);
});

test("the calculator accepts the phone keyboard's × ÷ and thousands commas", () => {
  assert.equal(evalCalcExpression("2×3"), 6);
  assert.equal(evalCalcExpression("8÷2"), 4);
  assert.equal(evalCalcExpression("1,000+2"), 1002);
  assert.equal(evalCalcExpression(" 1\t+\n2 "), 3);
});

test("unary signs are folded into the number", () => {
  assert.equal(evalCalcExpression("-5+2"), -3);
  assert.equal(evalCalcExpression("+5"), 5);
  assert.equal(evalCalcExpression("2*-3"), -6);
  assert.equal(evalCalcExpression("2--3"), 5);
});

test("invalid expressions return null instead of throwing or evaluating", () => {
  for (const expression of [
    "",
    " ",
    "abc",
    "--5",
    "1*/2",
    "*5",
    "1 2",
    "1..2",
    ".",
    "1.2.3",
    "1/0",
    "1%0",
    "1e309",
    "alert(1)",
    "1+(2)",
    "NaN",
  ]) {
    assert.equal(evalCalcExpression(expression), null, JSON.stringify(expression));
  }
});

test("a short date is localized to English and Thai, with a two-digit year", () => {
  assert.equal(formatShortDate("2026-12-06", "en"), "Sun 6 Dec 26");
  assert.equal(formatShortDate("2026-12-06", "th"), "อา. 6 ธ.ค. 69");
  assert.equal(formatShortDate("2026-01-01", "en"), "Thu 1 Jan 26");
  assert.equal(formatShortDate("2026-01-01", "th"), "พฤ. 1 ม.ค. 69");
  assert.equal(formatShortDate("2000-02-29", "en"), "Tue 29 Feb 00");
});

test("a malformed or impossible date is returned untouched", () => {
  for (const value of [
    "",
    "today",
    "2026-1-1",
    "2026-13-01",
    "2026-00-01",
    "2026-01-00",
    "2026-01-32",
    "2026-12-06T00:00:00",
  ]) {
    assert.equal(formatShortDate(value, "en"), value);
  }
});

test("today is the local calendar day as YYYY-MM-DD", () => {
  const now = new Date();
  const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
  assert.equal(todayYmd(), expected);
  assert.match(todayYmd(), /^\d{4}-\d{2}-\d{2}$/);
});
