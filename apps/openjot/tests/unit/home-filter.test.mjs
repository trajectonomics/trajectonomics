import { test } from "node:test";
import assert from "node:assert/strict";
import {
  filterHomeGroups,
  homeDisplaySpendingSatang,
  homeRowView,
} from "../../src/lib/homeFilter.ts";

function record(overrides = {}) {
  return {
    id: "r1",
    kind: "spending",
    amountSatang: 100000,
    countsAsIncome: true,
    ...overrides,
  };
}

function group(records) {
  return {
    localDate: "2026-03-18",
    dayOfWeek: "Wed",
    dayNumber: 18,
    spendingSatang: 0,
    incomeSatang: 0,
    transferCount: 0,
    records,
  };
}

test("hiding drops what is wholly outside the budget and keeps the rest", () => {
  const owedInFull = record({ id: "full", nonBudgetSatang: 100000 });
  const owedInPart = record({ id: "part", nonBudgetSatang: 40000 });
  const payback = record({ id: "payback", kind: "income", countsAsIncome: false });
  const transfer = record({ id: "transfer", kind: "transfer", amountSatang: 50000 });
  const days = filterHomeGroups([group([owedInFull, owedInPart, payback, transfer])], true);

  assert.equal(days.length, 1);
  assert.deepEqual(
    days[0].records.map((row) => row.record.id),
    ["part", "transfer"]
  );
  const part = days[0].records[0];
  assert.equal(part.amountSatang, 60000);
  assert.equal(part.fullSatang, 100000);
  assert.equal(part.partial, true);
  const moved = days[0].records[1];
  assert.equal(moved.amountSatang, 50000);
  assert.equal(moved.partial, false);
});

test("showing the list marks what is wholly outside, at its full amount", () => {
  const owedInFull = record({ id: "full", nonBudgetSatang: 100000 });
  const owedInPart = record({ id: "part", nonBudgetSatang: 40000 });
  const handMarked = record({ id: "hand", outOfBudget: true });
  const days = filterHomeGroups([group([owedInFull, owedInPart, handMarked])], false);

  assert.equal(days[0].records.length, 3);
  assert.equal(days[0].records[0].amountSatang, 100000);
  assert.equal(days[0].records[0].notInBudget, true);
  assert.equal(days[0].records[1].notInBudget, false);
  assert.equal(days[0].records[2].amountSatang, 100000);
  assert.equal(days[0].records[2].notInBudget, true);
});

test("hiding drops a day with nothing left and keeps a partly owed one", () => {
  const onlyOutside = group([record({ id: "gone", nonBudgetSatang: 100000 })]);
  onlyOutside.localDate = "2026-03-17";
  const partlyOutside = group([record({ id: "kept", nonBudgetSatang: 25000 })]);
  const days = filterHomeGroups([onlyOutside, partlyOutside], true);
  assert.deepEqual(days.map((day) => day.group.localDate), ["2026-03-18"]);
  assert.deepEqual(days[0].records.map((row) => row.record.id), ["kept"]);
});

test("a hand-marked row is out even when it carries debts", () => {
  const view = homeRowView(
    record({
      nonBudgetSatang: 100000,
      outOfBudget: true,
      debts: [{ kind: "lent", nonBudgetSatang: 100000 }],
    }),
    false
  );
  assert.equal(view.notInBudget, true);
  assert.equal(view.amountSatang, 100000);
  assert.equal(homeRowView(view.record, true), null);
});

test("hiding shows each day and the period at budget-only amounts", () => {
  const owedInFull = record({ id: "full", amountSatang: 100000, nonBudgetSatang: 100000 });
  const owedInPart = record({ id: "part", amountSatang: 100000, nonBudgetSatang: 40000 });
  const transfer = record({ id: "transfer", kind: "transfer", amountSatang: 50000 });
  const groups = [group([owedInFull, owedInPart, transfer])];

  const days = filterHomeGroups(groups, true);
  assert.equal(days[0].spendingSatang, 60000);
  assert.equal(homeDisplaySpendingSatang(groups, true), 60000);
});

test("showing outside-budget spending counts every spending record in full", () => {
  const owedInFull = record({ id: "full", amountSatang: 100000, nonBudgetSatang: 100000 });
  const owedInPart = record({ id: "part", amountSatang: 100000, nonBudgetSatang: 40000 });
  const handMarked = record({ id: "hand", amountSatang: 50000, outOfBudget: true });
  const transfer = record({ id: "transfer", kind: "transfer", amountSatang: 50000 });
  const groups = [group([owedInFull, owedInPart, handMarked, transfer])];

  const days = filterHomeGroups(groups, false);
  assert.equal(days[0].spendingSatang, 250000);
  assert.equal(homeDisplaySpendingSatang(groups, false), 250000);
});

test("a day with nothing left contributes nothing to the period total", () => {
  const hidden = group([record({ id: "outside", amountSatang: 90000, nonBudgetSatang: 90000 })]);
  hidden.localDate = "2026-03-17";
  const kept = group([record({ id: "kept", amountSatang: 40000, nonBudgetSatang: 10000 })]);
  const groups = [hidden, kept];

  assert.deepEqual(
    filterHomeGroups(groups, true).map((day) => day.group.localDate),
    ["2026-03-18"]
  );
  assert.equal(homeDisplaySpendingSatang(groups, true), 30000);
  assert.equal(homeDisplaySpendingSatang(groups, false), 130000);
});

test("an income record that counts is never hidden, and a borrowed part stays whole", () => {
  const borrowed = record({
    id: "borrowed",
    kind: "income",
    amountSatang: 50000,
    nonBudgetSatang: 20000,
  });
  const days = filterHomeGroups([group([borrowed])], true);
  assert.equal(days[0].records[0].amountSatang, 50000);
  assert.equal(days[0].records[0].partial, false);
});
