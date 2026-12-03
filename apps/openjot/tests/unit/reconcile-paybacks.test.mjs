import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allocateReconcilePaybacks,
  paybackRemaining,
  paybackRowDisabled,
  paybacksArePartial,
  sortReconcileDebts,
  toggleReconcileDebt,
} from "../../src/lib/reconcilePaybacks.ts";

function debt(overrides = {}) {
  const id = overrides.id ?? "d1";
  return {
    id,
    kind: "lent",
    amountSatang: 45000,
    paidSatang: 0,
    outstandingSatang: 45000,
    nonBudgetSatang: 45000,
    status: "open",
    forgivenAt: null,
    createdAt: "2026-03-17T20:30:00Z",
    personId: "p-ann",
    personName: "Ann",
    record: {
      id: "rec-16",
      localDate: "2026-03-17",
      amountSatang: 45000,
      payeeRaw: "Team Dinner",
      note: null,
      categoryId: "cat_food",
      accountId: "kbank",
      pocketId: null,
    },
    payments: [],
    ...overrides,
  };
}

test("a debt that is the difference comes first, then a person's total, then oldest", () => {
  const exact = debt({ id: "exact", outstandingSatang: 45000, personId: "p-ben" });
  const personTotal = debt({
    id: "person-total",
    outstandingSatang: 25000,
    personId: "p-ann",
    createdAt: "2026-03-15T20:30:00Z",
  });
  const personRest = debt({
    id: "person-rest",
    outstandingSatang: 20000,
    personId: "p-ann",
    createdAt: "2026-03-16T20:30:00Z",
  });
  const old = debt({
    id: "old",
    outstandingSatang: 5000,
    personId: "p-office",
    record: { ...debt().record, id: "rec-17", localDate: "2026-03-13" },
  });
  const newer = debt({
    id: "newer",
    outstandingSatang: 5000,
    personId: "p-other",
    record: { ...debt().record, id: "rec-18", localDate: "2026-03-18" },
  });

  const sorted = sortReconcileDebts([newer, old, personRest, exact, personTotal], 45000);
  assert.deepEqual(
    sorted.map((entry) => entry.id),
    ["exact", "person-total", "person-rest", "old", "newer"]
  );
});

test("ticking and unticking keep the order, and allocation follows it", () => {
  const a = debt({ id: "a", outstandingSatang: 20000 });
  const b = debt({ id: "b", outstandingSatang: 20000 });
  const c = debt({ id: "c", outstandingSatang: 20000 });
  const debts = [a, b, c];

  let ticked = toggleReconcileDebt([], "b");
  ticked = toggleReconcileDebt(ticked, "a");
  assert.deepEqual(ticked, ["b", "a"]);
  assert.deepEqual(allocateReconcilePaybacks(debts, ticked, 50000), [
    { debtId: "b", amountSatang: 20000 },
    { debtId: "a", amountSatang: 20000 },
  ]);
  assert.equal(paybackRemaining(50000, allocateReconcilePaybacks(debts, ticked, 50000)), 10000);

  ticked = toggleReconcileDebt(ticked, "b");
  assert.deepEqual(ticked, ["a"]);
  assert.deepEqual(allocateReconcilePaybacks(debts, ticked, 50000), [
    { debtId: "a", amountSatang: 20000 },
  ]);
});

test("one ticked amount is capped at what is left, and the rest is reallocated on untick", () => {
  const a = debt({ id: "a", outstandingSatang: 20000 });
  const b = debt({ id: "b", outstandingSatang: 20000 });
  const c = debt({ id: "c", outstandingSatang: 20000 });
  const debts = [a, b, c];

  const ticked = ["a", "b", "c"];
  assert.deepEqual(allocateReconcilePaybacks(debts, ticked, 50000), [
    { debtId: "a", amountSatang: 20000 },
    { debtId: "b", amountSatang: 20000 },
    { debtId: "c", amountSatang: 10000 },
  ]);

  const afterUntick = toggleReconcileDebt(ticked, "a");
  assert.deepEqual(afterUntick, ["b", "c"]);
  assert.deepEqual(allocateReconcilePaybacks(debts, afterUntick, 50000), [
    { debtId: "b", amountSatang: 20000 },
    { debtId: "c", amountSatang: 20000 },
  ]);
  assert.equal(paybackRemaining(50000, allocateReconcilePaybacks(debts, afterUntick, 50000)), 10000);
});

test("the same debt is allocated once even when its id is listed twice", () => {
  const a = debt({ id: "a", outstandingSatang: 20000 });
  assert.deepEqual(allocateReconcilePaybacks([a], ["a", "a"], 50000), [
    { debtId: "a", amountSatang: 20000 },
  ]);
});

test("nothing is left to tick once the difference is covered", () => {
  const ticked = ["d-ann-dinner"];
  assert.equal(paybackRemaining(45000, [{ debtId: "d-ann-dinner", amountSatang: 45000 }]), 0);
  assert.equal(paybackRowDisabled("d-ann-dinner", ticked, 0), false);
  assert.equal(paybackRowDisabled("d-ben-dinner", ticked, 0), true);
  assert.equal(paybackRowDisabled("d-ben-dinner", ticked, 1), false);
});

test("a part-paid debt marks the payback as partial", () => {
  const a = debt({ id: "a", outstandingSatang: 45000 });
  assert.equal(paybacksArePartial([a], [{ debtId: "a", amountSatang: 45000 }]), false);
  assert.equal(paybacksArePartial([a], [{ debtId: "a", amountSatang: 10000 }]), true);
});
