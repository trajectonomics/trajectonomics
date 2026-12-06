// The Home hero's spending strip: one bar per day of the visible period, so the shape
// of the month reads at a glance. Pure so the unit tests can pin it without a browser.

import { budgetAmountSatang } from "./debts.ts";

/** One day of the visible period, as the strip draws it. */
export interface SpendDay {
  /** Local date, "YYYY-MM-DD". */
  date: string;
  /** Spending that day, in satang; transfers and income are never counted. */
  satang: number;
  isToday: boolean;
  /** A day after today: the strip draws a dot at the baseline instead of a bar. */
  isFuture: boolean;
}

/** The fields of a record the strip needs. */
export interface SpendRecordLike {
  localDate: string;
  kind: string;
  amountSatang: number;
  /** Set by hand: the whole spending amount is outside the budget (ADR 0019). */
  outOfBudget?: boolean;
  /** What people owe back on this spending record (ADR 0013). */
  nonBudgetSatang?: number;
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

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

/**
 * One entry per day from `startDate` through `endDate` (both "YYYY-MM-DD", inclusive),
 * with that day's spending total. Only `spending` records count: a transfer moves money
 * and is not spending, and income is not either. With `includeNonBudget` the whole record
 * counts, matching a list that shows what is outside the budget; without it the day counts
 * the budget amount, which leaves out what people owe back and what is hand-marked outside
 * the budget (ADR 0019). Days are walked in local time, so a custom month such as
 * 28 Nov – 27 Dec keeps its own boundaries and a DST change cannot skip or repeat a day.
 */
export function spendingByDay(
  records: readonly SpendRecordLike[],
  startDate: string,
  endDate: string,
  today: Date,
  includeNonBudget = false
): SpendDay[] {
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);
  if (start === null || end === null || start > end) return [];

  const totals = new Map<string, number>();
  for (const record of records) {
    if (record.kind !== "spending") continue;
    const amount = includeNonBudget ? record.amountSatang : budgetAmountSatang(record);
    totals.set(record.localDate, (totals.get(record.localDate) ?? 0) + amount);
  }

  const todayKey = dateKey(today);
  const days: SpendDay[] = [];
  for (
    let cursor = start;
    cursor <= end;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1)
  ) {
    const date = dateKey(cursor);
    days.push({
      date,
      satang: totals.get(date) ?? 0,
      isToday: date === todayKey,
      isFuture: date > todayKey,
    });
  }
  return days;
}
