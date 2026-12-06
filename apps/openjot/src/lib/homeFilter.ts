// Home's "not in budget" hide switch (ADR 0019), as pure functions: the rows to draw and,
// when hiding, the amount each row shows. Amounts stay in integer satang.

import { budgetAmountSatang } from "./debts.ts";
import type { DayGroup, RecordItem } from "./types";

/** One Home row, ready to draw. */
export interface HomeRowView {
  record: RecordItem;
  /** The amount the row shows: the full amount, or the record's own share when hiding. */
  amountSatang: number;
  /** The record's full amount, kept for the "share of full" label. */
  fullSatang: number;
  /** True when `amountSatang` is only the budget share of a partly owed record. */
  partial: boolean;
  /** True when the record has nothing in the budget (owed in full, a repayment or a hand mark). */
  notInBudget: boolean;
}

/** One day of Home, with its visible rows. */
export interface HomeDayView {
  group: DayGroup;
  records: HomeRowView[];
  /** What the day header shows: the visible spending rows, matching the switch. */
  spendingSatang: number;
}

/**
 * What one record shows on Home. With `hide` on, spending outside the budget and payback
 * income are dropped, and a partly owed spending record shows only its own share; transfers
 * are never touched. Without it, every record keeps its full amount and the not-in-budget
 * rows are marked.
 */
export function homeRowView(record: RecordItem, hide: boolean): HomeRowView | null {
  const budget = budgetAmountSatang(record);
  const notInBudget = record.kind === "spending" && budget <= 0;
  if (hide) {
    if (record.kind === "spending" && budget <= 0) return null;
    if (record.kind === "income" && record.countsAsIncome === false) return null;
    if (record.kind === "spending" && budget < record.amountSatang) {
      return {
        record,
        amountSatang: budget,
        fullSatang: record.amountSatang,
        partial: true,
        notInBudget: false,
      };
    }
  }
  return {
    record,
    amountSatang: record.amountSatang,
    fullSatang: record.amountSatang,
    partial: false,
    notInBudget,
  };
}

/** Home's days with the rows the switch keeps; a day with nothing left is dropped. */
export function filterHomeGroups(
  groups: readonly DayGroup[],
  hide: boolean
): HomeDayView[] {
  const out: HomeDayView[] = [];
  for (const group of groups) {
    const records: HomeRowView[] = [];
    for (const record of group.records) {
      const view = homeRowView(record, hide);
      if (view !== null) records.push(view);
    }
    if (records.length > 0) {
      out.push({ group, records, spendingSatang: sumRowsSpending(records) });
    }
  }
  return out;
}

/** The spending rows of a day, added up as they are shown. */
function sumRowsSpending(rows: readonly HomeRowView[]): number {
  let total = 0;
  for (const row of rows) {
    if (row.record.kind === "spending") total += row.amountSatang;
  }
  return total;
}

/**
 * What Home's hero, its pinned header and the spending strip show for the whole period:
 * the budget-only spending while the switch hides what is outside it, else every spending
 * record at its full amount, matching the rows on screen. Records of other kinds are left
 * out, and a record the switch hides adds nothing.
 */
export function homeDisplaySpendingSatang(
  groups: readonly DayGroup[],
  hide: boolean
): number {
  let total = 0;
  for (const group of groups) {
    for (const record of group.records) {
      if (record.kind !== "spending") continue;
      const view = homeRowView(record, hide);
      if (view !== null) total += view.amountSatang;
    }
  }
  return total;
}
