import { test } from "node:test";
import assert from "node:assert/strict";
import { spendingByDay } from "../../src/lib/spendingStrip.ts";

const TODAY = new Date(2026, 11, 2, 9, 30); // 2 December 2026, local time.

test("one entry per day, inclusive, across a year boundary", () => {
  const days = spendingByDay([], "2026-11-28", "2026-12-27", TODAY);
  assert.equal(days.length, 30);
  assert.equal(days[0].date, "2026-11-28");
  assert.equal(days.at(-1).date, "2026-12-27");
  assert.deepEqual(
    days.slice(0, 4).map((day) => day.date),
    ["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"]
  );
});

test("a single day's period has one entry", () => {
  const days = spendingByDay([], "2026-12-02", "2026-12-02", TODAY);
  assert.equal(days.length, 1);
  assert.equal(days[0].date, "2026-12-02");
  assert.equal(days[0].isToday, true);
});

test("only spending counts: income and transfers stay out of the bars", () => {
  const days = spendingByDay(
    [
      { localDate: "2026-12-02", kind: "spending", amountSatang: 6500 },
      { localDate: "2026-12-02", kind: "spending", amountSatang: 4700 },
      { localDate: "2026-12-02", kind: "income", amountSatang: 45000 },
      { localDate: "2026-12-02", kind: "transfer", amountSatang: 5000 },
      { localDate: "2026-12-01", kind: "transfer", amountSatang: 9000 },
    ],
    "2026-12-01",
    "2026-12-03",
    TODAY
  );
  assert.equal(days.find((day) => day.date === "2026-12-02")?.satang, 11200);
  assert.equal(days.find((day) => day.date === "2026-12-01")?.satang, 0);
});

test("days with no records are zero, not missing", () => {
  const days = spendingByDay([], "2026-11-28", "2026-12-04", TODAY);
  assert.equal(days.length, 7);
  assert.ok(days.every((day) => day.satang === 0));
});

test("today is flagged once, and only days after it are future", () => {
  const days = spendingByDay(
    [],
    "2026-11-28",
    "2026-12-05",
    TODAY
  );
  const today = days.filter((day) => day.isToday);
  assert.equal(today.length, 1);
  assert.equal(today[0].date, "2026-12-02");
  assert.deepEqual(
    days.filter((day) => day.isFuture).map((day) => day.date),
    ["2026-12-03", "2026-12-04", "2026-12-05"]
  );
  assert.equal(days.find((day) => day.date === "2026-12-01")?.isFuture, false);
});

test("a past period has no today and no future days", () => {
  const days = spendingByDay([], "2026-10-01", "2026-10-31", TODAY);
  assert.ok(days.every((day) => !day.isToday && !day.isFuture));
});

test("today after the period leaves every day in the past", () => {
  const days = spendingByDay([], "2026-01-01", "2026-01-31", TODAY);
  assert.ok(days.every((day) => !day.isToday && !day.isFuture));
});

test("a malformed or backwards range draws nothing", () => {
  assert.deepEqual(spendingByDay([], "2026-12-10", "2026-12-01", TODAY), []);
  assert.deepEqual(spendingByDay([], "2026-02-30", "2026-03-02", TODAY), []);
  assert.deepEqual(spendingByDay([], "", "", TODAY), []);
});

test("a day counts a spending record's own part, not what is owed back", () => {
  const days = spendingByDay(
    [
      { localDate: "2026-12-02", kind: "spending", amountSatang: 120000, nonBudgetSatang: 80000 },
      { localDate: "2026-12-02", kind: "spending", amountSatang: 20000 },
    ],
    "2026-12-02",
    "2026-12-02",
    TODAY
  );
  assert.equal(days[0].satang, 60000);
});

test("a hand-marked record counts nothing in the budget view", () => {
  const days = spendingByDay(
    [
      { localDate: "2026-12-02", kind: "spending", amountSatang: 50000, outOfBudget: true },
      { localDate: "2026-12-02", kind: "spending", amountSatang: 20000 },
    ],
    "2026-12-02",
    "2026-12-02",
    TODAY
  );
  assert.equal(days[0].satang, 20000);
});

test("with include non-budget every spending record counts in full", () => {
  const days = spendingByDay(
    [
      { localDate: "2026-12-02", kind: "spending", amountSatang: 120000, nonBudgetSatang: 80000 },
      { localDate: "2026-12-02", kind: "spending", amountSatang: 20000, outOfBudget: true },
      { localDate: "2026-12-02", kind: "income", amountSatang: 90000 },
    ],
    "2026-12-02",
    "2026-12-02",
    TODAY,
    true
  );
  assert.equal(days[0].satang, 140000);
});
