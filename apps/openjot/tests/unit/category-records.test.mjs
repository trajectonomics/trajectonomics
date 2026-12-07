import { test } from "node:test";
import assert from "node:assert/strict";
import { categoryRecordAmount, filterCategoryRecords } from "../../src/lib/categoryRecords.ts";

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

test("a category and all-spending count only the part that is not owed back", () => {
  const split = record({
    id: "split",
    amountSatang: 120000,
    nonBudgetSatang: 80000,
    debts: [
      {
        id: "d1",
        personId: "p1",
        personName: "Ann",
        kind: "lent",
        amountSatang: 80000,
        paidSatang: 0,
        outstandingSatang: 80000,
        nonBudgetSatang: 80000,
        status: "open",
      },
    ],
  });
  const fullyOwed = record({ id: "owed", amountSatang: 50000, nonBudgetSatang: 50000 });

  const category = filterCategoryRecords(
    [split, fullyOwed],
    { type: "category", categoryId: "cat_food", kind: "spending" },
    PERIOD,
    TODAY
  );
  assert.equal(category.count, 1);
  assert.equal(category.totalSatang, 40000);

  const all = filterCategoryRecords([split, fullyOwed], { type: "all-spending" }, PERIOD, TODAY);
  assert.equal(all.count, 1);
  assert.equal(all.totalSatang, 40000);
});

test("the non-budget filters open the parts owed back and the paybacks", () => {
  const split = record({
    id: "split",
    amountSatang: 120000,
    nonBudgetSatang: 80000,
    debts: [
      {
        id: "d1",
        personId: "p1",
        personName: "Ann",
        kind: "lent",
        amountSatang: 50000,
        paidSatang: 0,
        outstandingSatang: 50000,
        nonBudgetSatang: 50000,
        status: "open",
      },
      {
        id: "d2",
        personId: "p2",
        personName: "Office",
        kind: "reimbursement",
        amountSatang: 40000,
        paidSatang: 10000,
        outstandingSatang: 30000,
        nonBudgetSatang: 30000,
        status: "open",
      },
    ],
  });
  const payback = record({
    id: "payback",
    kind: "income",
    amountSatang: 50000,
    categoryId: null,
    countsAsIncome: false,
  });
  const countedIncome = record({ id: "salary", kind: "income", amountSatang: 90000 });

  const lent = filterCategoryRecords([split, payback], { type: "non-budget", key: "lent" }, PERIOD, TODAY);
  assert.equal(lent.count, 1);
  assert.equal(lent.totalSatang, 50000);

  const reimbursement = filterCategoryRecords(
    [split, payback],
    { type: "non-budget", key: "reimbursement" },
    PERIOD,
    TODAY
  );
  assert.equal(reimbursement.totalSatang, 30000);

  const paid = filterCategoryRecords(
    [split, payback, countedIncome],
    { type: "non-budget", key: "payback" },
    PERIOD,
    TODAY
  );
  assert.deepEqual(
    paid.days.flatMap((day) => day.records.map((entry) => entry.id)),
    ["payback"]
  );
  assert.equal(paid.totalSatang, 50000);
});

test("a row's main figure is the part the filter counts", () => {
  const split = record({
    id: "split",
    amountSatang: 120000,
    nonBudgetSatang: 80000,
    debts: [
      {
        id: "d1",
        personId: "p1",
        personName: "Ann",
        kind: "lent",
        amountSatang: 80000,
        paidSatang: 0,
        outstandingSatang: 80000,
        nonBudgetSatang: 80000,
        status: "open",
      },
    ],
  });

  assert.equal(
    categoryRecordAmount(split, { type: "category", categoryId: "cat_food", kind: "spending" }),
    40000
  );
  assert.equal(categoryRecordAmount(split, { type: "all-spending" }), 40000);
  assert.equal(categoryRecordAmount(split, { type: "non-budget", key: "lent" }), 80000);
  assert.equal(categoryRecordAmount(split, { type: "non-budget", key: "reimbursement" }), null);
});

test("a tag follows Summary's tick: budget parts by default, full amounts and paybacks with it on", () => {
  // Review of #1172: with the tick on, the tag row counts full amounts, so its drilldown must too.
  const split = record({ id: "split", amountSatang: 120000, nonBudgetSatang: 80000, tagIds: ["tag_trip"] });
  const fullyOwed = record({ id: "owed", amountSatang: 50000, nonBudgetSatang: 50000, tagIds: ["tag_trip"] });
  const payback = record({
    id: "payback",
    kind: "income",
    amountSatang: 30000,
    countsAsIncome: false,
    tagIds: ["tag_trip"],
  });

  const off = filterCategoryRecords(
    [split, fullyOwed],
    { type: "tag", tagId: "tag_trip", kind: "spending" },
    PERIOD,
    TODAY
  );
  assert.equal(off.count, 1);
  assert.equal(off.totalSatang, 40000);

  const on = filterCategoryRecords(
    [split, fullyOwed],
    { type: "tag", tagId: "tag_trip", kind: "spending", includeNonBudget: true },
    PERIOD,
    TODAY
  );
  assert.equal(on.count, 2);
  assert.equal(on.totalSatang, 170000);

  const incomeOn = filterCategoryRecords(
    [payback],
    { type: "tag", tagId: "tag_trip", kind: "income", includeNonBudget: true },
    PERIOD,
    TODAY
  );
  assert.equal(incomeOn.totalSatang, 30000);
});

test("a borrowed income record opens under Borrowed with only its borrowed part", () => {
  const borrowed = record({
    id: "borrowed",
    kind: "income",
    categoryId: "cat_salary",
    amountSatang: 100000,
    nonBudgetSatang: 40000,
    debts: [
      { id: "d1", personId: "p1", personName: "Ann", kind: "borrowed", amountSatang: 40000, paidSatang: 0, outstandingSatang: 40000, nonBudgetSatang: 40000, status: "open", photoPath: null },
    ],
  });
  assert.equal(categoryRecordAmount(borrowed, { type: "non-budget", key: "borrowed" }), 40000);
  assert.equal(categoryRecordAmount(borrowed, { type: "category", categoryId: "cat_salary", kind: "income" }), 60000);
});

test("a category follows Summary's tick: budget parts by default, full amounts with it on", () => {
  const split = record({ id: "split", amountSatang: 120000, nonBudgetSatang: 80000 });
  const hand = record({ id: "hand", amountSatang: 50000, nonBudgetSatang: 50000, outOfBudget: true });

  const off = filterCategoryRecords(
    [split, hand],
    { type: "category", categoryId: "cat_food", kind: "spending" },
    PERIOD,
    TODAY
  );
  assert.equal(off.count, 1);
  assert.equal(off.totalSatang, 40000);

  const on = filterCategoryRecords(
    [split, hand],
    { type: "category", categoryId: "cat_food", kind: "spending", includeNonBudget: true },
    PERIOD,
    TODAY
  );
  assert.equal(on.count, 2);
  assert.equal(on.totalSatang, 170000);
});test("a repayment opens under Paid back with its payments, and its surplus with its category", () => {
  const repayment = record({
    id: "repayment",
    categoryId: null,
    amountSatang: 80000,
    nonBudgetSatang: 60000,
    debts: [],
  });
  assert.equal(categoryRecordAmount(repayment, { type: "non-budget", key: "repayment" }), 60000);
  assert.equal(categoryRecordAmount(repayment, { type: "category", categoryId: null, kind: "spending" }), 20000);
});

test("a hand-marked record opens under Not in budget, not under a debt entry", () => {
  const hand = record({
    id: "hand",
    amountSatang: 50000,
    nonBudgetSatang: 50000,
    outOfBudget: true,
    debts: [
      { id: "d1", personId: "p1", personName: "Ann", kind: "lent", amountSatang: 50000, paidSatang: 0, outstandingSatang: 50000, nonBudgetSatang: 50000, status: "open", photoPath: null },
    ],
  });
  const lent = record({
    id: "lent",
    amountSatang: 30000,
    nonBudgetSatang: 30000,
    debts: [
      { id: "d2", personId: "p1", personName: "Ann", kind: "lent", amountSatang: 30000, paidSatang: 0, outstandingSatang: 30000, nonBudgetSatang: 30000, status: "open", photoPath: null },
    ],
  });
  assert.equal(categoryRecordAmount(hand, { type: "non-budget", key: "manual" }), 50000);
  assert.equal(categoryRecordAmount(hand, { type: "non-budget", key: "lent" }), null);
  assert.equal(categoryRecordAmount(lent, { type: "non-budget", key: "manual" }), null);
  assert.equal(categoryRecordAmount(lent, { type: "non-budget", key: "lent" }), 30000);
});

test("a split is listed under each category it has a part in, for that part (ADR 0022)", () => {
  const split = record({
    id: "split",
    amountSatang: 64000,
    categoryId: "cat_entertainment",
    legs: [{ kind: "category", categoryId: "cat_food", label: null, amountSatang: 21300 }],
  });
  const under = (categoryId, includeNonBudget = false, rec = split) =>
    filterCategoryRecords([rec], { type: "category", categoryId, kind: "spending", includeNonBudget }, PERIOD, TODAY);

  assert.equal(under("cat_food").totalSatang, 21300);
  assert.equal(under("cat_food").count, 1);
  assert.equal(categoryRecordAmount(split, { type: "category", categoryId: "cat_food", kind: "spending" }), 21300);
  assert.equal(under("cat_entertainment").totalSatang, 42700);
  assert.equal(under("cat_health").count, 0);

  // Outside the budget, the budget view leaves every part out and the tick counts each one.
  const outside = { ...split, outOfBudget: true, nonBudgetSatang: 64000 };
  assert.equal(under("cat_food", false, outside).count, 0);
  assert.equal(under("cat_food", true, outside).totalSatang, 21300);
});
