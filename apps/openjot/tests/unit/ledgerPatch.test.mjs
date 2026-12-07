import { test } from "node:test";
import assert from "node:assert/strict";
import { omitFromCompare, omitFromSummary, omitRecord, setRecordCategoryInHome } from "../../src/lib/ledgerPatch.ts";

function incomeRecord(overrides = {}) {
  return {
    id: "r1",
    kind: "income",
    amountSatang: 30000,
    currency: "THB",
    localDate: "2026-03-18",
    localTime: "09:00",
    accountId: "kbank",
    categoryId: "cat_cashback",
    payeeRaw: "Cashback",
    note: null,
    source: "manual",
    parseStatus: "ok",
    isReviewed: true,
    recurringRuleId: null,
    tagIds: ["tag_trip"],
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

function homeWith(records, totals) {
  return {
    period: { startDate: "2026-03-01", endDate: "2026-03-31", label: "Mar 26" },
    totalSpendingSatang: 10000,
    totalIncomeSatang: 30000,
    totalTransferSatang: 0,
    remainingSatang: 20000,
    dayGroups: [
      {
        localDate: "2026-03-18",
        dayOfWeek: "Wed",
        dayNumber: 18,
        spendingSatang: 0,
        incomeSatang: 30000,
        transferCount: 0,
        records,
      },
    ],
    futureRecords: [],
    futureTotalSatang: 0,
    needsReviewCount: 0,
    todayJottedCount: 0,
    syncStreakDays: 0,
    categorizeStreakDays: 0,
    bestStreakDays: 0,
    openDebtCount: 0,
    openDebtSatang: 0,
    ...totals,
  };
}

test("swipe-deleting an income that does not count leaves the income totals alone", () => {
  const counting = incomeRecord();
  const payback = incomeRecord({
    id: "r2",
    amountSatang: 50000,
    countsAsIncome: false,
    categoryId: null,
    tagIds: [],
  });
  const home = homeWith([counting, payback]);

  const after = omitRecord(home, "r2");
  assert.equal(after.totalIncomeSatang, 30000);
  assert.equal(after.remainingSatang, 20000);
  assert.equal(after.dayGroups[0].incomeSatang, 30000);
  assert.deepEqual(
    after.dayGroups[0].records.map((record) => record.id),
    ["r1"],
  );

  const withoutCounting = omitRecord(home, "r1");
  assert.equal(withoutCounting.totalIncomeSatang, 0);
  assert.equal(withoutCounting.remainingSatang, -10000);
  assert.equal(withoutCounting.dayGroups[0].incomeSatang, 0);
});

test("the summary keeps an income that does not count out of the income breakdown", () => {
  const summary = {
    period: { startDate: "2026-03-01", endDate: "2026-03-31", label: "Mar 26" },
    incomeSatang: 30000,
    spendingSatang: 10000,
    transferSatang: 0,
    remainingSatang: 20000,
    byCategory: [
      {
        categoryId: "cat_cashback",
        nameEn: "Cashback",
        nameTh: "เงินคืน",
        icon: "rotate-ccw",
        color: "#06b6d4",
        amountSatang: 30000,
        count: 1,
        percentage: 100,
      },
    ],
    byTag: [
      { tagId: "tag_trip", name: "trip", color: "#0ea5e9", amountSatang: 30000, count: 1, percentage: 100 },
    ],
  };
  const payback = incomeRecord({ id: "r2", amountSatang: 50000, countsAsIncome: false });

  const unchanged = omitFromSummary(summary, payback, "income");
  assert.equal(unchanged.incomeSatang, 30000);
  assert.equal(unchanged.remainingSatang, 20000);
  assert.deepEqual(unchanged.byCategory, summary.byCategory);
  assert.deepEqual(unchanged.byTag, summary.byTag);

  const counting = incomeRecord();
  const removed = omitFromSummary(summary, counting, "income");
  assert.equal(removed.incomeSatang, 0);
  assert.equal(removed.remainingSatang, -10000);
  assert.deepEqual(removed.byCategory, []);
  assert.deepEqual(removed.byTag, []);
});

test("the compare amount only drops for income that counts", () => {
  const compare = {
    bars: [
      { label: "Feb", startDate: "2026-02-01", endDate: "2026-02-28", amountSatang: 10000, isCurrent: false },
      { label: "Mar", startDate: "2026-03-01", endDate: "2026-03-31", amountSatang: 30000, isCurrent: true },
    ],
    averageSatang: 10000,
    currentSatang: 30000,
    deltaVsAverageSatang: 20000,
  };

  const payback = incomeRecord({ amountSatang: 30000, countsAsIncome: false });
  assert.deepEqual(omitFromCompare(compare, payback, false), compare);

  const after = omitFromCompare(compare, payback, true);
  assert.equal(after.currentSatang, 0);
  assert.equal(after.deltaVsAverageSatang, -10000);
  assert.equal(after.bars.find((bar) => bar.isCurrent).amountSatang, 0);

  const counted = incomeRecord({ amountSatang: 30000 });
  const dropped = omitFromCompare(compare, counted, false);
  assert.equal(dropped.currentSatang, 0);
});

test("picking a category updates that row in place and marks it confirmed", () => {
  const food = incomeRecord({ id: "r1", categoryId: "cat_food" });
  const other = incomeRecord({ id: "r2", categoryId: "cat_home" });
  const before = homeWith([food, other]);
  const after = setRecordCategoryInHome(before, "r1", "cat_transport");

  assert.notEqual(after, before);
  assert.deepEqual(
    after.dayGroups[0].records.map((record) => [record.id, record.categoryId, record.categoryConfirmed]),
    [
      ["r1", "cat_transport", true],
      ["r2", "cat_home", undefined],
    ]
  );
  // Nothing else moves: the day group and its totals stay as they were.
  assert.equal(after.dayGroups[0].spendingSatang, before.dayGroups[0].spendingSatang);
  assert.equal(after.dayGroups[0].incomeSatang, before.dayGroups[0].incomeSatang);
  assert.equal(after.totalSpendingSatang, before.totalSpendingSatang);
});

test("picking a category for a record that is not there leaves Home alone", () => {
  const before = homeWith([incomeRecord()]);
  assert.equal(setRecordCategoryInHome(before, "missing", "cat_food"), before);
});

function spendingRecord(overrides = {}) {
  return incomeRecord({
    kind: "spending",
    categoryId: "cat_food",
    payeeRaw: "Dinner",
    ...overrides,
  });
}

function splitDebt(partSatang) {
  return {
    id: "d1",
    personId: "p1",
    personName: "Ann",
    kind: "lent",
    amountSatang: partSatang,
    paidSatang: 0,
    outstandingSatang: partSatang,
    nonBudgetSatang: partSatang,
    status: "open",
  };
}

test("swipe-deleting a split bill removes only its own part from the day and totals", () => {
  const split = spendingRecord({ id: "split", amountSatang: 120000, nonBudgetSatang: 80000 });
  const other = spendingRecord({ id: "other", amountSatang: 20000 });
  const home = homeWith([split, other], {
    totalSpendingSatang: 60000,
    totalIncomeSatang: 0,
    remainingSatang: -60000,
  });
  const after = omitRecord(home, "split");
  assert.equal(after.totalSpendingSatang, 20000);
  assert.equal(after.dayGroups[0].spendingSatang, 20000);
  assert.equal(after.dayGroups[0].records.length, 1);
});

test("deleting a summary row subtracts exactly what the view counted", () => {
  const split = spendingRecord({
    id: "split",
    amountSatang: 120000,
    nonBudgetSatang: 80000,
    debts: [splitDebt(80000)],
  });
  const base = {
    period: { startDate: "2026-03-01", endDate: "2026-03-31", label: "Mar 26" },
    incomeSatang: 0,
    transferSatang: 0,
    remainingSatang: -40000,
  };
  const off = {
    ...base,
    spendingSatang: 40000,
    byCategory: [
      { categoryId: "cat_food", nameEn: "Food", nameTh: "", icon: "", color: "", amountSatang: 40000, count: 1, percentage: 100 },
    ],
    byTag: [
      { tagId: "tag_trip", name: "trip", color: "", amountSatang: 40000, count: 1, percentage: 100 },
    ],
  };
  const dropped = omitFromSummary(off, split, "spending", false);
  assert.equal(dropped.spendingSatang, 0);
  assert.equal(dropped.remainingSatang, 0);
  assert.deepEqual(dropped.byCategory, []);
  assert.deepEqual(dropped.byTag, []);

  const on = {
    ...base,
    spendingSatang: 120000,
    remainingSatang: -120000,
    byCategory: [
      {
        categoryId: "cat_food",
        nameEn: "Food",
        nameTh: "",
        icon: "",
        color: "",
        amountSatang: 120000,
        nonBudgetSatang: 80000,
        count: 1,
        percentage: 100,
      },
    ],
    byTag: [
      { tagId: "tag_trip", name: "trip", color: "", amountSatang: 120000, count: 1, percentage: 100 },
    ],
  };
  const droppedOn = omitFromSummary(on, split, "spending", true);
  assert.equal(droppedOn.spendingSatang, 0);
  assert.deepEqual(droppedOn.byCategory, []);
  assert.deepEqual(droppedOn.byTag, []);
});

test("deleting a hand-marked row drops its whole amount from its own category", () => {
  const hand = spendingRecord({
    id: "hand",
    amountSatang: 50000,
    nonBudgetSatang: 50000,
    outOfBudget: true,
  });
  const summary = {
    period: { startDate: "2026-03-01", endDate: "2026-03-31", label: "Mar 26" },
    incomeSatang: 0,
    spendingSatang: 50000,
    transferSatang: 0,
    remainingSatang: -50000,
    byCategory: [
      {
        categoryId: "cat_food",
        nameEn: "Food",
        nameTh: "",
        icon: "",
        color: "",
        amountSatang: 50000,
        nonBudgetSatang: 50000,
        count: 1,
        percentage: 100,
      },
    ],
    byTag: [
      { tagId: "tag_trip", name: "trip", color: "", amountSatang: 50000, count: 1, percentage: 100 },
    ],
  };
  const dropped = omitFromSummary(summary, hand, "spending", true);
  assert.equal(dropped.spendingSatang, 0);
  assert.equal(dropped.remainingSatang, 0);
  assert.deepEqual(dropped.byCategory, []);
  assert.deepEqual(dropped.byTag, []);
});

test("deleting a payback row removes the computed payback entry only with the tick on", () => {
  const payback = incomeRecord({
    id: "payback",
    amountSatang: 30000,
    countsAsIncome: false,
    categoryId: null,
  });
  const summary = {
    period: { startDate: "2026-03-01", endDate: "2026-03-31", label: "Mar 26" },
    incomeSatang: 30000,
    spendingSatang: 0,
    transferSatang: 0,
    remainingSatang: 30000,
    byCategory: [
      { categoryId: "nonbudget:payback", nameEn: "Paid back", nameTh: "", icon: "", color: "", amountSatang: 30000, count: 1, percentage: 100, nonBudget: true },
    ],
    byTag: [
      { tagId: "tag_trip", name: "trip", color: "", amountSatang: 30000, count: 1, percentage: 100 },
    ],
  };
  assert.deepEqual(omitFromSummary(summary, payback, "income", false), summary);
  const dropped = omitFromSummary(summary, payback, "income", true);
  assert.equal(dropped.incomeSatang, 0);
  assert.deepEqual(dropped.byCategory, []);
});

test("the compare bar drops a split bill's own part, or the whole amount with the tick on", () => {
  const compare = {
    bars: [
      { label: "Feb", startDate: "2026-02-01", endDate: "2026-02-28", amountSatang: 10000, isCurrent: false },
      { label: "Mar", startDate: "2026-03-01", endDate: "2026-03-31", amountSatang: 120000, isCurrent: true },
    ],
    averageSatang: 10000,
    currentSatang: 120000,
    deltaVsAverageSatang: 110000,
  };
  const split = spendingRecord({ id: "split", amountSatang: 120000, nonBudgetSatang: 80000 });
  assert.equal(omitFromCompare(compare, split, false).currentSatang, 80000);
  assert.equal(omitFromCompare(compare, split, true).currentSatang, 0);
});

test("deleting one record from a shared summary row keeps the rest of the row", () => {
  // Review of #1172: the row became the deleted amount instead of losing it.
  const split = spendingRecord({
    id: "split",
    amountSatang: 120000,
    nonBudgetSatang: 80000,
    debts: [splitDebt(80000)],
  });
  const summary = {
    period: { startDate: "2026-03-01", endDate: "2026-03-31", label: "Mar 26" },
    incomeSatang: 0,
    transferSatang: 0,
    spendingSatang: 100000,
    remainingSatang: -100000,
    byCategory: [
      { categoryId: "cat_food", nameEn: "Food", nameTh: "", icon: "", color: "", amountSatang: 100000, count: 2, percentage: 100 },
    ],
    byTag: [
      { tagId: "tag_trip", name: "trip", color: "", amountSatang: 100000, count: 2, percentage: 100 },
    ],
  };
  const dropped = omitFromSummary(summary, split, "spending", false);
  assert.equal(dropped.spendingSatang, 60000);
  assert.equal(dropped.byCategory[0].amountSatang, 60000);
  assert.equal(dropped.byCategory[0].count, 1);
  assert.equal(dropped.byTag[0].amountSatang, 60000);
  assert.equal(dropped.byTag[0].count, 1);
});

function borrowedDebt(partSatang) {
  return {
    id: "d-borrowed",
    personId: "p1",
    personName: "Ann",
    kind: "borrowed",
    amountSatang: partSatang,
    paidSatang: 0,
    outstandingSatang: partSatang,
    nonBudgetSatang: partSatang,
    status: "open",
    photoPath: null,
  };
}

function repaymentRecord(overrides = {}) {
  return spendingRecord({
    id: "repayment",
    categoryId: null,
    payeeRaw: "Ann",
    note: "Paid back",
    amountSatang: 80000,
    nonBudgetSatang: 60000,
    debts: [],
    ...overrides,
  });
}

test("deleting a borrowed income row drops its income part, and its entry with the tick on", () => {
  const borrowed = incomeRecord({
    id: "borrowed",
    amountSatang: 100000,
    nonBudgetSatang: 60000,
    debts: [borrowedDebt(60000)],
  });
  const home = homeWith([borrowed], {
    totalSpendingSatang: 0,
    totalIncomeSatang: 40000,
    remainingSatang: 40000,
  });
  const after = omitRecord(home, "borrowed");
  assert.equal(after.totalIncomeSatang, 0);
  assert.equal(after.dayGroups.length, 0);

  const off = {
    period: { startDate: "2026-03-01", endDate: "2026-03-31", label: "Mar 26" },
    incomeSatang: 40000,
    spendingSatang: 0,
    transferSatang: 0,
    remainingSatang: 40000,
    byCategory: [
      { categoryId: "cat_cashback", nameEn: "Cashback", nameTh: "", icon: "", color: "", amountSatang: 40000, count: 1, percentage: 100 },
    ],
    byTag: [
      { tagId: "tag_trip", name: "trip", color: "", amountSatang: 40000, count: 1, percentage: 100 },
    ],
  };
  const droppedOff = omitFromSummary(off, borrowed, "income", false);
  assert.equal(droppedOff.incomeSatang, 0);
  assert.deepEqual(droppedOff.byCategory, []);
  assert.deepEqual(droppedOff.byTag, []);

  const on = {
    ...off,
    incomeSatang: 100000,
    remainingSatang: 100000,
    byCategory: [
      {
        categoryId: "cat_cashback",
        nameEn: "Cashback",
        nameTh: "",
        icon: "",
        color: "",
        amountSatang: 100000,
        nonBudgetSatang: 60000,
        count: 1,
        percentage: 100,
      },
    ],
    byTag: [
      { tagId: "tag_trip", name: "trip", color: "", amountSatang: 100000, count: 1, percentage: 100 },
    ],
  };
  const droppedOn = omitFromSummary(on, borrowed, "income", true);
  assert.equal(droppedOn.incomeSatang, 0);
  assert.deepEqual(droppedOn.byCategory, []);
  assert.deepEqual(droppedOn.byTag, []);

  const compare = {
    bars: [
      { label: "Feb", startDate: "2026-02-01", endDate: "2026-02-28", amountSatang: 0, isCurrent: false },
      { label: "Mar", startDate: "2026-03-01", endDate: "2026-03-31", amountSatang: 100000, isCurrent: true },
    ],
    averageSatang: 0,
    currentSatang: 100000,
    deltaVsAverageSatang: 100000,
  };
  assert.equal(omitFromCompare(compare, borrowed, false).currentSatang, 60000);
  assert.equal(omitFromCompare(compare, borrowed, true).currentSatang, 0);
});

test("deleting a repayment removes its paid part when the tick is on and nothing in the budget view", () => {
  const repayment = repaymentRecord();
  const home = homeWith([repayment], {
    totalSpendingSatang: 20000,
    totalIncomeSatang: 0,
    remainingSatang: -20000,
  });
  assert.equal(omitRecord(home, "repayment").totalSpendingSatang, 0);

  const off = {
    period: { startDate: "2026-03-01", endDate: "2026-03-31", label: "Mar 26" },
    incomeSatang: 0,
    spendingSatang: 20000,
    transferSatang: 0,
    remainingSatang: -20000,
    byCategory: [
      { categoryId: null, nameEn: "Uncategorized", nameTh: "", icon: "", color: "", amountSatang: 20000, count: 1, percentage: 100 },
    ],
    byTag: [],
  };
  const droppedOff = omitFromSummary(off, repayment, "spending", false);
  assert.equal(droppedOff.spendingSatang, 0);
  assert.deepEqual(droppedOff.byCategory, []);

  const on = {
    ...off,
    spendingSatang: 80000,
    remainingSatang: -80000,
    byCategory: [
      {
        categoryId: null,
        nameEn: "Uncategorized",
        nameTh: "",
        icon: "",
        color: "",
        amountSatang: 80000,
        nonBudgetSatang: 60000,
        count: 1,
        percentage: 100,
      },
    ],
    byTag: [
      { tagId: "tag_trip", name: "trip", color: "", amountSatang: 80000, count: 1, percentage: 100 },
    ],
  };
  const droppedOn = omitFromSummary(on, repayment, "spending", true);
  assert.equal(droppedOn.spendingSatang, 0);
  assert.deepEqual(droppedOn.byCategory, []);
  assert.deepEqual(droppedOn.byTag, []);
});

test("deleting a split takes each part off its own category", () => {
  const split = spendingRecord({
    id: "split",
    amountSatang: 64000,
    categoryId: "cat_entertainment",
    legs: [{ kind: "category", categoryId: "cat_food", label: null, amountSatang: 21300 }],
  });
  const row = (categoryId, nameEn, amountSatang, count) => ({
    categoryId,
    nameEn,
    nameTh: "",
    icon: "",
    color: "",
    amountSatang,
    nonBudgetSatang: 0,
    count,
    percentage: 0,
  });
  const summary = {
    incomeSatang: 0,
    spendingSatang: 69000,
    transferSatang: 0,
    remainingSatang: -69000,
    byCategory: [row("cat_entertainment", "Entertainment", 42700, 1), row("cat_food", "Food", 26300, 2)],
    byTag: [],
  };

  const out = omitFromSummary(summary, split, "spending", false);
  assert.equal(out.spendingSatang, 5000);
  assert.deepEqual(
    out.byCategory.map((r) => [r.categoryId, r.amountSatang, r.count]),
    [["cat_food", 5000, 1]]
  );
});

test("deleting an outside-budget split with the tick on takes each part's outside part too", () => {
  const split = spendingRecord({
    id: "split",
    amountSatang: 64000,
    categoryId: "cat_entertainment",
    outOfBudget: true,
    nonBudgetSatang: 64000,
    legs: [{ kind: "category", categoryId: "cat_food", label: null, amountSatang: 21300 }],
  });
  const row = (categoryId, amountSatang, nonBudgetSatang, count) => ({
    categoryId,
    nameEn: categoryId,
    nameTh: "",
    icon: "",
    color: "",
    amountSatang,
    nonBudgetSatang,
    count,
    percentage: 0,
  });
  const summary = {
    incomeSatang: 0,
    spendingSatang: 69000,
    transferSatang: 0,
    remainingSatang: -69000,
    // As Rust counts it with the tick on (ADR 0022 decision 6): each part is outside the budget.
    byCategory: [row("cat_entertainment", 42700, 42700, 1), row("cat_food", 26300, 21300, 2)],
    byTag: [],
  };

  const out = omitFromSummary(summary, split, "spending", true);
  assert.equal(out.spendingSatang, 5000);
  assert.deepEqual(
    out.byCategory.map((r) => [r.categoryId, r.amountSatang, r.nonBudgetSatang, r.count]),
    [["cat_food", 5000, 0, 1]]
  );
  // With the tick off the record was never counted, so nothing moves.
  const off = { ...summary, spendingSatang: 5000, byCategory: [row("cat_food", 5000, 0, 1)] };
  assert.deepEqual(omitFromSummary(off, split, "spending", false).byCategory, off.byCategory.map((r) => ({ ...r, percentage: 100 })));
});
