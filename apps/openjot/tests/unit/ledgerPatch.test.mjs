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

  assert.deepEqual(omitFromCompare(compare, 50000, false), compare);

  const after = omitFromCompare(compare, 30000, true);
  assert.equal(after.currentSatang, 0);
  assert.equal(after.deltaVsAverageSatang, -10000);
  assert.equal(after.bars.find((bar) => bar.isCurrent).amountSatang, 0);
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
