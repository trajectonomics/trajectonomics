import type { RecordItem } from "./types";

/**
 * The flags and tags a new record takes from the record it starts from: the record being
 * duplicated, or none (#1340). A blank form keeps the defaults: counted as income, in budget, no tags.
 */
export function copiedFlags(source: RecordItem | null | undefined): {
  countsAsIncome: boolean;
  outOfBudget: boolean;
  tagIds: string[];
} {
  return {
    // A payback is an income that counts; a copy does not carry the link, so it must count on its own.
    countsAsIncome: source?.payback ? true : (source?.countsAsIncome ?? true),
    outOfBudget: source?.outOfBudget ?? false,
    tagIds: source?.tagIds ? [...source.tagIds] : [],
  };
}
