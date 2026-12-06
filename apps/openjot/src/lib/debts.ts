// The debt rules (ADR 0013, ADR 0015) as pure functions, so the screens, the Demo and the
// unit tests all read one implementation. Amounts stay in integer satang.

import type { DebtDirection, DebtStatus } from "./types";

/** The computed Summary entries that carry the non-budget part (ADR 0013, ADR 0015, ADR 0019). */
export const NON_BUDGET_IDS = {
  lent: "nonbudget:lent",
  reimbursement: "nonbudget:reimbursement",
  payback: "nonbudget:payback",
  borrowed: "nonbudget:borrowed",
  repayment: "nonbudget:repayment",
  manual: "nonbudget:manual",
} as const;

/** Which way a debt kind is owed (ADR 0015). Direction is derived, never stored. */
export function debtDirection(kind: string): DebtDirection {
  return kind === "borrowed" ? "youOwe" : "owedToYou";
}

/** The fields of a record the budget rule needs. */
export interface BudgetRecordLike {
  kind: string;
  amountSatang: number;
  /** Set by hand: the whole spending amount is outside the budget (ADR 0019). */
  outOfBudget?: boolean;
  /** The sum of the record's debts' non-budget parts, when it has any. */
  nonBudgetSatang?: number;
  /** False for income that only moves money into a wallet. */
  countsAsIncome?: boolean;
}

/**
 * What this record counts in the budget view: a spending record's amount minus what people
 * owe back (0 when it is hand-marked outside the budget), an income record's amount minus
 * what was borrowed (and 0 for an income record that does not count), and every other
 * kind's full amount.
 */
export function budgetAmountSatang(record: BudgetRecordLike): number {
  if (record.kind === "spending") {
    if (record.outOfBudget) return 0;
    return record.amountSatang - (record.nonBudgetSatang ?? 0);
  }
  if (record.kind === "income") {
    if (record.countsAsIncome === false) return 0;
    return record.amountSatang - (record.nonBudgetSatang ?? 0);
  }
  return record.amountSatang;
}

/** A debt's derived state: `forgiven` first, then `paid`, else `open`. */
export function debtStatus(
  amountSatang: number,
  paidSatang: number,
  forgivenAt: string | null | undefined,
): DebtStatus {
  if (forgivenAt != null) return "forgiven";
  return amountSatang - paidSatang <= 0 ? "paid" : "open";
}

/**
 * A debt's non-budget part: its amount, or what was paid on it once forgiven. A forgiven
 * remainder was never coming back, so it becomes the person's own spending again.
 */
export function nonBudgetPart(
  amountSatang: number,
  paidSatang: number,
  forgiven: boolean,
): number {
  if (!forgiven) return amountSatang;
  return Math.min(Math.max(paidSatang, 0), amountSatang);
}

/** One debt an amount pays, in the order it was given. */
export interface PaybackAllocation {
  debtId: string;
  amountSatang: number;
}

/**
 * Allocates `amountSatang` over open debts in the order given, each
 * `min(outstanding, what is left)`, skipping a zero. Money beyond what they owe is left
 * unallocated.
 */
export function allocatePayback(
  openDebts: readonly { id: string; outstandingSatang: number }[],
  amountSatang: number,
): PaybackAllocation[] {
  let left = Math.max(0, Math.round(amountSatang));
  const out: PaybackAllocation[] = [];
  for (const debt of openDebts) {
    if (left <= 0) break;
    const take = Math.min(Math.max(0, debt.outstandingSatang), left);
    if (take > 0) {
      out.push({ debtId: debt.id, amountSatang: take });
      left -= take;
    }
  }
  return out;
}
