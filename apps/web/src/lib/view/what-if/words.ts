/**
 * The Cash flow what-if panel's sentences when it shows no span (web ADR 0036). A year that does not
 * start in January is not the same span as a January year, and a year the lens lacks is named from
 * the lens's first year. A month the lens lacks keeps the sentence it already had.
 */
import { fullMonthName } from "../../format/date"
import type { ComparedSpan } from "./cashflow"

/** A Cash flow what-if that shows no span. */
type Gap = Exclude<NonNullable<ComparedSpan>, { whatIf: unknown }>

/** The panel's sentence when a Cash flow what-if shows no span. */
export function gapSentence(gap: Gap): string {
	if ("otherYear" in gap)
		return `This what-if compares calendar years, and the months of ${gap.otherYear}.`
	if (gap.kind === "yearStart")
		return `This what-if compares years that start in January, not ${fullMonthName(gap.month)}.`
	return `This year is not in the what-if, and its first year is ${gap.year}.`
}
