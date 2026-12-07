// Optimistic home and summary updates while a swipe-delete waits for Undo.
// Amounts stay in integer satang.

import { budgetAmountSatang } from "./debts.ts";
import { isSplit, splitParts } from "./split.ts";
import type { ComparePayload, HomePayload, RecordItem, SummaryPayload } from "./types";

export function omitRecord(home: HomePayload, recordId: string): HomePayload {
  let removed: RecordItem | null = null;
  const dayGroups = home.dayGroups
    .map((group) => {
      const records = group.records.filter((record) => {
        if (record.id === recordId) {
          removed = record;
          return false;
        }
        return true;
      });
      if (records.length === group.records.length) return group;
      return {
        ...group,
        records,
        // The strip and the day header count the budget view, not what is owed back.
        spendingSatang: sumSpending(records),
        incomeSatang: sumKind(records, "income"),
        transferCount: records.filter((record) => record.kind === "transfer").length,
      };
    })
    .filter((group) => group.records.length > 0);

  if (!removed) return home;
  const record = removed as RecordItem;
  const spending =
    home.totalSpendingSatang - (record.kind === "spending" ? budgetAmountSatang(record) : 0);
  const income =
    home.totalIncomeSatang - (record.kind === "income" ? budgetAmountSatang(record) : 0);
  const transfer =
    home.totalTransferSatang - (record.kind === "transfer" ? record.amountSatang : 0);

  return {
    ...home,
    dayGroups,
    totalSpendingSatang: spending,
    totalIncomeSatang: income,
    totalTransferSatang: transfer,
    remainingSatang: income - spending,
    needsReviewCount: Math.max(
      0,
      home.needsReviewCount - (record.parseStatus !== "ok" ? 1 : 0)
    ),
  };
}

function nonBudgetEntry(
  kind: "lent" | "reimbursement" | "payback" | "borrowed" | "repayment" | "manual"
): string {
  return `nonbudget:${kind}`;
}

export function omitFromSummary(
  summary: SummaryPayload,
  record: RecordItem,
  summaryKind: RecordItem["kind"],
  includeNonBudget = false
): SummaryPayload {
  const budgetAmount = budgetAmountSatang(record);
  // An income record with a budget amount of 0 is not in the budget view at all.
  const counted = record.kind !== "income" || includeNonBudget || budgetAmount > 0;
  const incomePart =
    record.kind === "income" ? (includeNonBudget ? record.amountSatang : budgetAmount) : 0;
  const income = summary.incomeSatang - incomePart;
  const spent = includeNonBudget ? record.amountSatang : budgetAmount;
  const spending = summary.spendingSatang - (record.kind === "spending" ? spent : 0);
  const transfer = summary.transferSatang - (record.kind === "transfer" ? record.amountSatang : 0);
  const sameKind = record.kind === summaryKind && counted;
  const denom = summaryKind === "income" ? income : summaryKind === "transfer" ? transfer : spending;

  // Every subtraction mirrors exactly what the Rust payload counted for this record.
  const categoryDeltas = new Map<
    string | null,
    { amountSatang: number; nonBudgetSatang: number }
  >();
  const tagIds = new Set(record.tagIds);
  const tagDelta = { amountSatang: 0, count: 0 };
  const addCategory = (id: string | null, amount: number, nonBudgetSatang = 0) => {
    if (amount <= 0) return;
    const entry = categoryDeltas.get(id) ?? { amountSatang: 0, nonBudgetSatang: 0 };
    entry.amountSatang += amount;
    entry.nonBudgetSatang += nonBudgetSatang;
    categoryDeltas.set(id, entry);
  };
  // A split leaves each part with its own category (ADR 0022 decision 6); its record total
  // still goes to the tags and the outside-budget switch as a whole. A split carries no debts,
  // so it is either all inside the budget or all outside it, and each part follows.
  const addParts = () => {
    const outside = record.amountSatang - budgetAmount > 0;
    for (const part of splitParts(record)) addCategory(part.categoryId, part.satang, outside ? part.satang : 0);
  };
  if (sameKind) {
    if (record.kind === "spending") {
      if (includeNonBudget) {
        // The whole amount stays on its own category, with the outside-budget part (ADR 0019).
        if (isSplit(record)) addParts();
        else
          addCategory(
            record.categoryId,
            record.amountSatang,
            record.amountSatang - budgetAmount
          );
        tagDelta.amountSatang = record.amountSatang;
        tagDelta.count = tagIds.size > 0 ? 1 : 0;
      } else if (budgetAmount > 0) {
        if (isSplit(record)) addParts();
        else addCategory(record.categoryId, budgetAmount);
        tagDelta.amountSatang = budgetAmount;
        tagDelta.count = tagIds.size > 0 ? 1 : 0;
      }
    } else if (record.kind === "income" && record.countsAsIncome === false) {
      if (includeNonBudget) {
        const id = record.categoryId ?? nonBudgetEntry("payback");
        addCategory(id, record.amountSatang, record.amountSatang);
        tagDelta.amountSatang = record.amountSatang;
        tagDelta.count = tagIds.size > 0 ? 1 : 0;
      }
    } else if (record.kind === "income") {
      if (includeNonBudget) {
        if (isSplit(record)) addParts();
        else addCategory(record.categoryId, record.amountSatang, record.amountSatang - budgetAmount);
        tagDelta.amountSatang = record.amountSatang;
      } else if (budgetAmount > 0) {
        if (isSplit(record)) addParts();
        else addCategory(record.categoryId, budgetAmount);
        tagDelta.amountSatang = budgetAmount;
      }
      tagDelta.count = tagIds.size > 0 ? 1 : 0;
    } else {
      addCategory(record.categoryId, record.amountSatang);
      tagDelta.amountSatang = record.amountSatang;
      tagDelta.count = tagIds.size > 0 ? 1 : 0;
    }
  }

  // A row loses the deleted record's part and one record from its count.
  const subtractCategory = (
    row: { amountSatang: number; count: number; nonBudgetSatang?: number },
    delta: { amountSatang: number; nonBudgetSatang: number }
  ) => ({
    amountSatang: row.amountSatang - delta.amountSatang,
    nonBudgetSatang: Math.max(0, (row.nonBudgetSatang ?? 0) - delta.nonBudgetSatang),
    count: Math.max(0, row.count - 1),
  });
  const subtract = (row: { amountSatang: number; count: number }, amount: number) => ({
    amountSatang: row.amountSatang - amount,
    count: Math.max(0, row.count - 1),
  });
  const byCategory = !sameKind
      ? summary.byCategory
      : summary.byCategory
          .map((row) => {
            const delta = categoryDeltas.get(row.categoryId ?? null);
            if (delta === undefined) return row;
            return { ...row, ...subtractCategory(row, delta) };
          })
          .filter((row) => row.amountSatang > 0 && row.count > 0)
          .map((row) => ({
            ...row,
            percentage: percent(row.amountSatang, denom),
          }));

  const byTag = !sameKind || tagDelta.count === 0
      ? summary.byTag
      : summary.byTag
          .map((row) => {
            if (!tagIds.has(row.tagId)) return row;
            return { ...row, ...subtract(row, tagDelta.amountSatang) };
          })
          .filter((row) => row.amountSatang > 0 && row.count > 0)
          .map((row) => ({
            ...row,
            percentage: percent(row.amountSatang, denom),
          }));

  return {
    ...summary,
    incomeSatang: income,
    spendingSatang: spending,
    transferSatang: transfer,
    remainingSatang: income - spending,
    byCategory,
    byTag,
  };
}

/** The row's category after the person picked it on Home, updated in place and confirmed. */
export function setRecordCategoryInHome(
  home: HomePayload,
  recordId: string,
  categoryId: string
): HomePayload {
  let changed = false;
  const dayGroups = home.dayGroups.map((group) => {
    let groupChanged = false;
    const records = group.records.map((record) => {
      if (record.id !== recordId) return record;
      changed = true;
      groupChanged = true;
      return { ...record, categoryId, categoryConfirmed: true };
    });
    return groupChanged ? { ...group, records } : group;
  });
  return changed ? { ...home, dayGroups } : home;
}

export function omitFromCompare(
  compare: ComparePayload,
  record: RecordItem,
  includeNonBudget = false
): ComparePayload {
  // Income that does not count is only in the tooltip's view when the tick is on.
  if (record.kind === "income" && record.countsAsIncome === false && !includeNonBudget) {
    return compare;
  }
  // The budget view subtracts what is not the record's own part, income included.
  const amountSatang = includeNonBudget ? record.amountSatang : budgetAmountSatang(record);
  const bars = compare.bars.map((bar) =>
    bar.isCurrent
      ? { ...bar, amountSatang: Math.max(0, bar.amountSatang - amountSatang) }
      : bar
  );
  const current = bars.find((bar) => bar.isCurrent)?.amountSatang ?? compare.currentSatang;
  return {
    ...compare,
    bars,
    currentSatang: current,
    deltaVsAverageSatang: current - compare.averageSatang,
  };
}

function sumSpending(records: RecordItem[]): number {
  return records
    .filter((record) => record.kind === "spending")
    .reduce((sum, record) => sum + budgetAmountSatang(record), 0);
}

function sumKind(records: RecordItem[], kind: RecordItem["kind"]): number {
  return records
    .filter((record) => record.kind === kind && (kind !== "income" || record.countsAsIncome !== false))
    .reduce(
      (sum, record) =>
        sum + (record.kind === "income" ? budgetAmountSatang(record) : record.amountSatang),
      0
    );
}

function percent(amount: number, denom: number): number {
  if (denom <= 0) return 0;
  return Math.round((amount / denom) * 1000) / 10;
}
