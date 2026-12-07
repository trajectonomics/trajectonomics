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
    countsAsIncome: source?.countsAsIncome ?? true,
    outOfBudget: source?.outOfBudget ?? false,
    tagIds: source?.tagIds ? [...source.tagIds] : [],
  };
}
