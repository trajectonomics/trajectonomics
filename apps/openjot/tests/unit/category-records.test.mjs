import { test } from "node:test";
import assert from "node:assert/strict";
import { filterCategoryRecords } from "../../src/lib/categoryRecords.ts";

const PERIOD = { startDate: "2026-03-01", endDate: "2026-03-31" };
const TODAY = "2026-03-18";

function record(overrides = {}) {
  return {
    id: "rec-1",
    kind: "spending",
    amountSatang: 10000,
    currency: "THB",
    localDate: "2026-03-18",
    localTime: "09:00",
    accountId: "kbank",
    categoryId: "cat_food",
    payeeRaw: "Noodle House",
    note: null,
    source: "manual",
    parseStatus: "ok",
    isReviewed: true,
    recurringRuleId: null,
    tagIds: [],
    slipRef: null,
    slipQrRaw: null,
    slipOcrText: null,
    slipImagePath: null,
    createdAt: "2026-03-18T09:00:00",
    pocketId: null,
    toAccountId: null,
    toPocketId: null,
    countsAsIncome: true,
    ...overrides,
  };
}

test("a category keeps its own kind's records and groups them newest day first", () => {
  const result = filterCategoryRecords(
    [
      record({ id: "a", localDate: "2026-03-17", amountSatang: 5000 }),
      record({ id: "b", localDate: "2026-03-18", amountSatang: 6500 }),
      record({ id: "c", localDate: "2026-03-17", amountSatang: 2500 }),
      record({ id: "d", categoryId: "cat_transport" }),
      record({ id: "e", kind: "income", localDate: "2026-03-18" }),
    ],
    { type: "category", categoryId: "cat_food", kind: "spending" },
    PERIOD,
    TODAY
  );

  assert.equal(result.count, 3);
  assert.equal(result.totalSatang, 14000);
  assert.deepEqual(
    result.days.map((day) => day.localDate),
    ["2026-03-18", "2026-03-17"]
  );
  assert.deepEqual(
    result.days[0].records.map((entry) => entry.id),
    ["b"]
  );
  assert.deepEqual(
    result.days[1].records.map((entry) => entry.id),
    ["a", "c"]
  );
  assert.equal(result.days[0].dayOfWeek, "Today");
  assert.equal(result.days[0].dayNumber, 18);
  assert.equal(result.days[1].dayOfWeek, "Tue");
  assert.equal(result.days[1].totalSatang, 7500);
});

test("Uncategorized is a category filter of its own", () => {
  const result = filterCategoryRecords(
    [
      record({ id: "a", categoryId: null }),
      record({ id: "b", categoryId: "cat_food" }),
    ],
    { type: "category", categoryId: null, kind: "spending" },
    PERIOD,
    TODAY
  );

  assert.deepEqual(
    result.days.flatMap((day) => day.records.map((entry) => entry.id)),
    ["a"]
  );
  assert.equal(result.totalSatang, 10000);
});

test("a tag filter keeps records carrying that tag", () => {
  const result = filterCategoryRecords(
    [
      record({ id: "a", tagIds: ["tag_trip", "tag_work"], amountSatang: 320000 }),
      record({ id: "b", tagIds: ["tag_work"] }),
      record({ id: "c", tagIds: [] }),
    ],
    { type: "tag", tagId: "tag_trip", kind: "spending" },
    PERIOD,
    TODAY
  );

  assert.equal(result.count, 1);
  assert.equal(result.totalSatang, 320000);
  assert.equal(result.days[0].localDate, "2026-03-18");
});

test("all spending leaves income and transfers out", () => {
  const result = filterCategoryRecords(
    [
      record({ id: "a", amountSatang: 1500 }),
      record({ id: "b", kind: "income", amountSatang: 45000 }),
      record({ id: "c", kind: "transfer", amountSatang: 5000, categoryId: null }),
      record({ id: "d", amountSatang: 2500 }),
    ],
    { type: "all-spending" },
    PERIOD,
    TODAY
  );

  assert.equal(result.count, 2);
  assert.equal(result.totalSatang, 4000);
});

test("the period is inclusive and records outside it are left out", () => {
  const result = filterCategoryRecords(
    [
      record({ id: "before", localDate: "2026-02-28" }),
      record({ id: "first", localDate: "2026-03-01" }),
      record({ id: "last", localDate: "2026-03-31" }),
      record({ id: "after", localDate: "2026-04-01" }),
    ],
    { type: "all-spending" },
    PERIOD,
    TODAY
  );

  assert.deepEqual(
    result.days.flatMap((day) => day.records.map((entry) => entry.id)),
    ["last", "first"]
  );
});

test("an income filter leaves out money that only moves back into a wallet", () => {
  const result = filterCategoryRecords(
    [
      record({ id: "counts", kind: "income", categoryId: "cat_cashback" }),
      record({
        id: "payback",
        kind: "income",
        categoryId: "cat_cashback",
        countsAsIncome: false,
      }),
    ],
    { type: "category", categoryId: "cat_cashback", kind: "income" },
    PERIOD,
    TODAY
  );

  assert.equal(result.count, 1);
  assert.equal(result.totalSatang, 10000);
});

test("an empty slice has no days and a zero total", () => {
  const result = filterCategoryRecords(
    [record({ categoryId: "cat_transport" })],
    { type: "category", categoryId: "cat_food", kind: "spending" },
    PERIOD,
    TODAY
  );

  assert.deepEqual(result.days, []);
  assert.equal(result.count, 0);
  assert.equal(result.totalSatang, 0);
});
