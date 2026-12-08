// One category's, tag's or all-spending slice of a period's records, grouped by day for
// the Summary drilldown. Pure: records in, newest-first days and their totals out.

import { budgetAmountSatang } from "./debts.ts";
import { categoryPartSatang, isSplit } from "./split.ts";
import type { DebtKind, PeriodRange, RecordItem, RecordKind } from "./types";

/** The computed Summary entries the drilldown can open (ADR 0013, ADR 0015). */
export type NonBudgetKey =
  | "lent"
  | "reimbursement"
  | "payback"
  | "borrowed"
  | "repayment"
  | "manual";

/**
 * What the Summary page opened: one category (null is Uncategorized), one tag, all
 * spending, or one of the computed non-budget entries.
 */
export type CategoryRecordsFilter =
  /** With `includeNonBudget` (Summary's tick), a category counts full amounts, as its row does. */
  | { type: "category"; categoryId: string | null; kind: RecordKind; includeNonBudget?: boolean }
  /** With `includeNonBudget` (Summary's tick), a tag counts full amounts and paybacks, as its row does. */
  | { type: "tag"; tagId: string; kind: RecordKind; includeNonBudget?: boolean }
  | { type: "all-spending" }
  | { type: "non-budget"; key: NonBudgetKey };

/** One day of the filtered list, drawn like Home's day group. */
export interface CategoryRecordsDay {
  /** Local date, "YYYY-MM-DD". */
  localDate: string;
  /** "Today" for today, else Home's English weekday short name ("Mon"). */
  dayOfWeek: string;
  dayNumber: number;
  records: RecordItem[];
  totalSatang: number;
}

export interface CategoryRecordsResult {
  days: CategoryRecordsDay[];
  totalSatang: number;
  count: number;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** A "YYYY-MM-DD" key as local midnight, or null when it is not a real date. */
function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/** The part of a record's debts of one kind, summed. */
function debtsOfKind(record: RecordItem, kind: DebtKind): number {
  return (record.debts ?? [])
    .filter((debt) => debt.kind === kind)
    .reduce((sum, debt) => sum + debt.nonBudgetSatang, 0);
}

/** The part of a spending record's non-budget amount paid on borrowed debts (a repayment). */
function repaymentPart(record: RecordItem): number {
  const own = (record.debts ?? []).reduce((sum, debt) => sum + debt.nonBudgetSatang, 0);
  return Math.max(0, (record.nonBudgetSatang ?? 0) - own);
}

/**
 * What this record counts in the opened filter, or `null` when the filter leaves it out.
 * The budget view counts a spending record's own part and an income record's income part,
 * skipping one whose part is 0; a non-budget filter counts only the part owed (or the
 * payback's amount, or the borrowed part of an income record).
 */
function filterAmount(record: RecordItem, filter: CategoryRecordsFilter): number | null {
  if (filter.type === "non-budget") {
    // A hand-set mark owns the whole amount, so a debt entry never lists it (ADR 0019).
    const manual = record.kind === "spending" && record.outOfBudget === true;
    if (filter.key === "manual") return manual ? record.amountSatang : null;
    if (manual) return null;
    if (filter.key === "payback") {
      return record.kind === "income" && record.countsAsIncome === false
        ? record.amountSatang
        : null;
    }
    if (filter.key === "borrowed") {
      if (record.kind !== "income" || record.countsAsIncome === false) return null;
      const part = debtsOfKind(record, "borrowed");
      return part > 0 ? part : null;
    }
    if (filter.key === "repayment") {
      if (record.kind !== "spending") return null;
      const part = repaymentPart(record);
      return part > 0 ? part : null;
    }
    if (record.kind !== "spending") return null;
    const part = debtsOfKind(record, filter.key);
    return part > 0 ? part : null;
  }
  if (filter.type === "all-spending") {
    if (record.kind !== "spending") return null;
    const budget = budgetAmountSatang(record);
    return budget > 0 ? budget : null;
  }
  const wholeAmounts =
    (filter.type === "tag" || filter.type === "category") && filter.includeNonBudget === true;
  if (record.kind !== filter.kind) return null;
  if (filter.kind === "income" && record.countsAsIncome === false && !wholeAmounts) return null;
  if (filter.type === "category" && isSplit(record)) {
    // A split is listed under each category it has a part in, for that part's amount (ADR 0022).
    const part = categoryPartSatang(record, filter.categoryId);
    if (part === null) return null;
    if (wholeAmounts) return part;
    return budgetAmountSatang(record) > 0 ? part : null;
  }
  if (filter.type === "category") {
    if (record.categoryId !== filter.categoryId) return null;
  } else if (!record.tagIds.includes(filter.tagId)) {
    return null;
  }
  if (!wholeAmounts && (record.kind === "spending" || record.kind === "income")) {
    const budget = budgetAmountSatang(record);
    return budget > 0 ? budget : null;
  }
  return record.amountSatang;
}

/**
 * What one record counts as in the opened filter, or `null` when the filter leaves it
 * out. The list reads its main figure from here, so every row adds up to the totals.
 */
export function categoryRecordAmount(
  record: RecordItem,
  filter: CategoryRecordsFilter
): number | null {
  return filterAmount(record, filter);
}

/**
 * Keeps the records the filter asks for within `period` (both dates inclusive) and groups
 * them by day, newest day first. Records keep the order they arrived in, which is Home's
 * newest-first order within a day. Income that does not count (a payback) is left out for
 * an income filter, matching Summary's own totals; the budget view counts only the part of
 * a spending record that is not owed back.
 */
export function filterCategoryRecords(
  records: readonly RecordItem[],
  filter: CategoryRecordsFilter,
  period: Pick<PeriodRange, "startDate" | "endDate">,
  today: string
): CategoryRecordsResult {
  let totalSatang = 0;
  const byDay = new Map<string, RecordItem[]>();
  const amounts = new Map<string, number>();

  for (const record of records) {
    if (record.localDate < period.startDate || record.localDate > period.endDate) continue;
    const amount = filterAmount(record, filter);
    if (amount === null) continue;
    totalSatang += amount;
    amounts.set(record.id, amount);
    const day = byDay.get(record.localDate);
    if (day === undefined) byDay.set(record.localDate, [record]);
    else day.push(record);
  }

  const days = [...byDay.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([localDate, dayRecords]) => {
      const date = parseDateKey(localDate);
      return {
        localDate,
        dayOfWeek:
          localDate === today
            ? "Today"
            : date === null
              ? localDate
              : DAY_NAMES[date.getDay()]!,
        dayNumber: date?.getDate() ?? 0,
        records: dayRecords,
        totalSatang: dayRecords.reduce((sum, record) => sum + (amounts.get(record.id) ?? 0), 0),
      };
    });

  return {
    days,
    totalSatang,
    count: days.reduce((sum, day) => sum + day.records.length, 0),
  };
}
