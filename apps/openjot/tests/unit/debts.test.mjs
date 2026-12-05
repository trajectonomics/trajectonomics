import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allocatePayback,
  budgetAmountSatang,
  debtDirection,
  debtStatus,
  nonBudgetPart,
  NON_BUDGET_IDS,
} from "../../src/lib/debts.ts";

test("the budget amount is a record's own part, income included (ADR 0015)", () => {
  assert.equal(budgetAmountSatang({ kind: "spending", amountSatang: 120000 }), 120000);
  assert.equal(
    budgetAmountSatang({ kind: "spending", amountSatang: 120000, nonBudgetSatang: 80000 }),
    40000
  );
  assert.equal(
    budgetAmountSatang({ kind: "spending", amountSatang: 120000, outOfBudget: true }),
    0
  );
  assert.equal(
    budgetAmountSatang({
      kind: "spending",
      amountSatang: 120000,
      nonBudgetSatang: 120000,
      outOfBudget: true,
    }),
    0
  );
  assert.equal(
    budgetAmountSatang({ kind: "income", amountSatang: 50000, nonBudgetSatang: 50000 }),
    0
  );
  assert.equal(
    budgetAmountSatang({ kind: "income", amountSatang: 50000, nonBudgetSatang: 20000 }),
    30000
  );
  assert.equal(
    budgetAmountSatang({ kind: "income", amountSatang: 50000, countsAsIncome: false }),
    0
  );
  assert.equal(
    budgetAmountSatang({ kind: "transfer", amountSatang: 200000, nonBudgetSatang: 1 }),
    200000
  );
});

test("a debt's direction follows its kind", () => {
  assert.equal(debtDirection("lent"), "owedToYou");
  assert.equal(debtDirection("reimbursement"), "owedToYou");
  assert.equal(debtDirection("borrowed"), "youOwe");
});

test("a debt's status is forgiven first, then paid, else open", () => {
  assert.equal(debtStatus(50000, 0, null), "open");
  assert.equal(debtStatus(50000, 20000, null), "open");
  assert.equal(debtStatus(50000, 50000, null), "paid");
  assert.equal(debtStatus(50000, 60000, null), "paid");
  assert.equal(debtStatus(50000, 20000, "2026-03-18T09:00:00"), "forgiven");
  assert.equal(debtStatus(50000, 50000, "2026-03-18T09:00:00"), "forgiven");
});

test("a forgiven debt keeps only what was paid as non-budget, within its amount", () => {
  assert.equal(nonBudgetPart(50000, 20000, false), 50000);
  assert.equal(nonBudgetPart(50000, 20000, true), 20000);
  assert.equal(nonBudgetPart(50000, 0, true), 0);
  assert.equal(nonBudgetPart(50000, 60000, true), 50000);
  assert.equal(nonBudgetPart(50000, -100, true), 0);
});

test("a payback pays the debts in order, each up to its outstanding", () => {
  const debts = [
    { id: "old", outstandingSatang: 30000 },
    { id: "new", outstandingSatang: 50000 },
  ];
  assert.deepEqual(allocatePayback(debts, 60000), [
    { debtId: "old", amountSatang: 30000 },
    { debtId: "new", amountSatang: 30000 },
  ]);
  assert.deepEqual(allocatePayback(debts, 30000), [{ debtId: "old", amountSatang: 30000 }]);
  assert.deepEqual(allocatePayback(debts, 100000), [
    { debtId: "old", amountSatang: 30000 },
    { debtId: "new", amountSatang: 50000 },
  ]);
});

test("a payback skips a debt with nothing left and ignores a zero amount", () => {
  const debts = [
    { id: "paid", outstandingSatang: 0 },
    { id: "open", outstandingSatang: 20000 },
  ];
  assert.deepEqual(allocatePayback(debts, 10000), [{ debtId: "open", amountSatang: 10000 }]);
  assert.deepEqual(allocatePayback(debts, 0), []);
  assert.deepEqual(allocatePayback([], 10000), []);
});

test("the computed Summary ids are the ones the backend writes", () => {
  assert.deepEqual(NON_BUDGET_IDS, {
    lent: "nonbudget:lent",
    reimbursement: "nonbudget:reimbursement",
    payback: "nonbudget:payback",
    borrowed: "nonbudget:borrowed",
    repayment: "nonbudget:repayment",
    manual: "nonbudget:manual",
  });
});
