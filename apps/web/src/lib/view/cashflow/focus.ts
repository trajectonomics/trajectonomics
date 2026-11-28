import { yearOf } from "../../format"
import type { Rollup } from "./cashflow"
import { buildFocus } from "./focus-build"
import type { CashflowSpan } from "./span"

/** The Cash flow page's focus point: where a year's money went, as one bar, and what is left. */
export interface CashflowFocus {
	/** The question and the answer, for the sr-only heading: the page writes the answer on the bar instead. */
	readonly label: string
	readonly currency: string
	/** The year the roll-up starts in, such as "2026", for the question. */
	readonly year: string
	/** The CLI's money in, shown compact at the bar's left. */
	readonly moneyIn: string
	/** The CLI's answer: what is left over, or the unmet amount when the year is short. */
	readonly answer: string
	readonly short: boolean
	/** The uses, in the CLI's names, each with its width. Empty when the year is short. */
	readonly segments: readonly CashflowFocusSegment[]
	/** The short year's bar: money in against the unmet part, as shares of their sum. */
	readonly shortBar: { readonly moneyIn: number; readonly unmet: number } | null
	/** True when every use is zero, so the picture draws a thin baseline rather than nothing. */
	readonly emptyBar: boolean
}

/** One use of the year as the focus bar draws it. */
export interface CashflowFocusSegment {
	readonly key: string
	readonly name: string
	/** The segment's share of the bar, from 0 to 1, placed for drawing only (web ADR 0002). */
	readonly share: number
	/** True for the one segment the answer is: what is left over. */
	readonly accent: boolean
	/** The name under the segment, or null when it would be wider than the segment at a phone. */
	readonly label: string | null
}

/** The focus of a Reporting span: a roll-up's focus without the Annual year. */
export type SpanFocus = Omit<CashflowFocus, "year">

/**
 * The focus point of one Annual roll-up. Null when the year states no money in or use total, which is
 * the page's own empty state rather than an answer. The year is still the roll-up's own, as it was before
 * Reporting spans: slice 3b moves the page to `spanFocusView` and deletes this function.
 */
export function cashflowFocusView(
	rollup: Rollup | null,
	currency: string,
	hidden: boolean,
): CashflowFocus | null {
	if (rollup === null) return null
	const focus = buildFocus(rollup, yearOf(rollup.from), currency, hidden)
	if (focus === null) return null
	return { ...focus, year: yearOf(rollup.from) }
}

/**
 * The focus point of one Reporting span. The caller names the span ("2026", "Nov 2026 to Mar 2027",
 * "Nov 2026"), so the question says which of the CLI's years or months it answers.
 */
export function spanFocusView(
	span: CashflowSpan | null,
	name: string,
	currency: string,
	hidden: boolean,
): SpanFocus | null {
	if (span === null) return null
	return buildFocus(span, name, currency, hidden)
}
