// The wallet balance check's payback picking (ADR 0013), as pure functions so the
// sheet, the Demo and the unit tests read one implementation. Amounts stay in
// integer satang.

import type { DebtItem, ReconcilePayback } from "./types";

/**
 * The open debts a balance check offers, best match for the difference first: a debt
 * whose own outstanding is the difference, then a person whose open total is the
 * difference, then oldest first.
 */
export function sortReconcileDebts(
  debts: readonly DebtItem[],
  differenceSatang: number
): DebtItem[] {
  const personTotals = new Map<string, number>();
  for (const debt of debts) {
    personTotals.set(
      debt.personId,
      (personTotals.get(debt.personId) ?? 0) + debt.outstandingSatang
    );
  }
  const rank = (debt: DebtItem): number => {
    if (debt.outstandingSatang === differenceSatang) return 0;
    if (personTotals.get(debt.personId) === differenceSatang) return 1;
    return 2;
  };
  return [...debts].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    const byRecordDate = a.record.localDate.localeCompare(b.record.localDate);
    if (byRecordDate !== 0) return byRecordDate;
    const byCreated = a.createdAt.localeCompare(b.createdAt);
    if (byCreated !== 0) return byCreated;
    return a.id.localeCompare(b.id);
  });
}

/** The ticked debt ids after a tap, keeping the order the person ticked them in. */
export function toggleReconcileDebt(
  tickedDebtIds: readonly string[],
  debtId: string
): string[] {
  return tickedDebtIds.includes(debtId)
    ? tickedDebtIds.filter((id) => id !== debtId)
    : [...tickedDebtIds, debtId];
}

/**
 * Allocates the difference over the ticked debts in tick order, each
 * `min(outstanding, what is left)`. A debt never appears twice, and money beyond
 * the difference is not allocated.
 */
export function allocateReconcilePaybacks(
  debts: readonly DebtItem[],
  tickedDebtIds: readonly string[],
  differenceSatang: number
): ReconcilePayback[] {
  const byId = new Map(debts.map((debt) => [debt.id, debt]));
  const seen = new Set<string>();
  const out: ReconcilePayback[] = [];
  let left = Math.max(0, Math.round(differenceSatang));
  for (const debtId of tickedDebtIds) {
    if (seen.has(debtId)) continue;
    seen.add(debtId);
    const debt = byId.get(debtId);
    if (debt === undefined || left <= 0) continue;
    const take = Math.min(Math.max(0, debt.outstandingSatang), left);
    if (take <= 0) continue;
    out.push({ debtId, amountSatang: take });
    left -= take;
  }
  return out;
}

/** What the balance difference still has to explain after the ticked paybacks. */
export function paybackRemaining(
  differenceSatang: number,
  paybacks: readonly ReconcilePayback[]
): number {
  const paid = paybacks.reduce((sum, payback) => sum + payback.amountSatang, 0);
  return Math.max(0, Math.round(differenceSatang) - paid);
}

/**
 * An unticked row waits while nothing is left to explain; a ticked row can always be
 * unticked so the allocation can be changed.
 */
export function paybackRowDisabled(
  debtId: string,
  tickedDebtIds: readonly string[],
  remainingSatang: number
): boolean {
  return remainingSatang <= 0 && !tickedDebtIds.includes(debtId);
}

/** True when any ticked amount is below that debt's outstanding. */
export function paybacksArePartial(
  debts: readonly DebtItem[],
  paybacks: readonly ReconcilePayback[]
): boolean {
  const outstanding = new Map(debts.map((debt) => [debt.id, debt.outstandingSatang]));
  return paybacks.some(
    (payback) => payback.amountSatang < (outstanding.get(payback.debtId) ?? 0)
  );
}
