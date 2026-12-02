// One category's, tag's or all-spending slice of a period's records, grouped by day for
// the Summary drilldown. Pure: records in, newest-first days and their totals out.

import type { PeriodRange, RecordItem, RecordKind } from "./types";

/** What the Summary page opened: one category (null is Uncategorized), one tag, or all spending. */
export type CategoryRecordsFilter =
  | { type: "category"; categoryId: string | null; kind: RecordKind }
  | { type: "tag"; tagId: string; kind: RecordKind }
  | { type: "all-spending" };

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

/**
 * Keeps the records the filter asks for within `period` (both dates inclusive) and groups
 * them by day, newest day first. Records keep the order they arrived in, which is Home's
 * newest-first order within a day. Income that does not count (a payback) is left out for
 * an income filter, matching Summary's own totals.
 */
export function filterCategoryRecords(
  records: readonly RecordItem[],
  filter: CategoryRecordsFilter,
  period: Pick<PeriodRange, "startDate" | "endDate">,
  today: string
): CategoryRecordsResult {
  let totalSatang = 0;
  const byDay = new Map<string, RecordItem[]>();

  for (const record of records) {
    if (record.localDate < period.startDate || record.localDate > period.endDate) continue;
    if (filter.type === "all-spending") {
      if (record.kind !== "spending") continue;
    } else {
      if (record.kind !== filter.kind) continue;
      if (filter.kind === "income" && record.countsAsIncome === false) continue;
      if (filter.type === "category") {
        if (record.categoryId !== filter.categoryId) continue;
      } else if (!record.tagIds.includes(filter.tagId)) {
        continue;
      }
    }
    totalSatang += record.amountSatang;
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
        totalSatang: dayRecords.reduce((sum, record) => sum + record.amountSatang, 0),
      };
    });

  return {
    days,
    totalSatang,
    count: days.reduce((sum, day) => sum + day.records.length, 0),
  };
}
