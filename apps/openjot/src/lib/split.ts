// A split is one spending or income record whose legs are all category parts (ADR 0022). Its
// parts are the main category, which keeps the rest, then each leg. This module is the pure
// arithmetic the split view, the record sheet's parts editor and the Summary drilldown share.
import type { RecordItem, RecordKind, RecordLeg } from "./types";

export const MAX_SPLIT_PARTS = 20;

export interface SplitPart {
  categoryId: string | null;
  satang: number;
  /** True for the main category's part, which is the record's amount less the other parts. */
  isRest: boolean;
}

export interface PartDraft {
  categoryId: string | null;
  satang: number;
}

export type SplitError = "partCategory" | "partAmount" | "duplicate" | "restTooSmall";

type SplitRecord = Pick<RecordItem, "kind" | "amountSatang" | "categoryId" | "legs">;

export function isSplit(record: Pick<RecordItem, "kind" | "legs">): boolean {
  const legs = record.legs ?? [];
  return (
    (record.kind === "spending" || record.kind === "income") &&
    legs.length > 0 &&
    legs.every((leg) => leg.kind === "category")
  );
}

/** The main category first, with the rest; then each part with its magnitude. */
export function splitParts(record: SplitRecord): SplitPart[] {
  const legs = record.legs ?? [];
  const mainId = record.categoryId ?? null;
  if (!isSplit(record)) {
    return [{ categoryId: mainId, satang: record.amountSatang, isRest: false }];
  }
  const parts = legs.reduce((sum, leg) => sum + Math.abs(leg.amountSatang), 0);
  return [
    { categoryId: mainId, satang: record.amountSatang - parts, isRest: true },
    ...legs.map((leg) => ({
      categoryId: leg.categoryId ?? null,
      satang: Math.abs(leg.amountSatang),
      isRest: false,
    })),
  ];
}

/** Parts counted with the main category, as the Home badge says ("Split · N parts"). */
export function partCount(record: SplitRecord): number {
  return splitParts(record).length;
}

/** What the record puts under one category, or null when no part is that category. */
export function categoryPartSatang(record: SplitRecord, categoryId: string | null): number | null {
  const part = splitParts(record).find((candidate) => candidate.categoryId === categoryId);
  return part === undefined ? null : part.satang;
}

/** The main category's rest: the total less every extra part. */
export function restSatang(totalSatang: number, parts: readonly { satang: number }[]): number {
  return totalSatang - parts.reduce((sum, part) => sum + part.satang, 0);
}

/** Extra parts as legs. Spending parts are debits (+), income parts credits (−). */
export function legsFromParts(kind: RecordKind, parts: readonly PartDraft[]): RecordLeg[] {
  const sign = kind === "income" ? -1 : 1;
  return parts.map((part) => ({
    kind: "category",
    categoryId: part.categoryId,
    label: null,
    amountSatang: sign * part.satang,
  }));
}

/** The first thing wrong with the parts, or null when the split can be saved. */
export function splitError(
  totalSatang: number,
  mainCategoryId: string | null,
  parts: readonly PartDraft[],
): SplitError | null {
  if (parts.some((part) => part.categoryId === null || part.categoryId === "")) return "partCategory";
  if (parts.some((part) => !(part.satang > 0))) return "partAmount";
  const ids = [mainCategoryId, ...parts.map((part) => part.categoryId)];
  if (new Set(ids).size !== ids.length) return "duplicate";
  if (restSatang(totalSatang, parts) <= 0) return "restTooSmall";
  return null;
}
