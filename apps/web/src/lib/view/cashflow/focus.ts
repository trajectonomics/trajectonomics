/**
 * The Cash flow page's focus point: where a Reporting year's money went, as a waterfall, and what is left.
 */
import { buildFocus } from "./focus-build"
import type { CashflowSpan } from "./span"

export interface CashflowFocus {
	/** The question and the answer, for the sr-only heading: the page writes the answer on the bar instead. */
	readonly label: string
	readonly currency: string
	/** The CLI's money in, shown compact on the waterfall's first column. */
	readonly moneyIn: string
	/** The CLI's answer: what is left over, or the unmet amount when the span is short. */
	readonly answer: string
	readonly short: boolean
	/** The uses, in the CLI's names, each with its amount and width. Empty when the span is short. */
	readonly segments: readonly CashflowFocusSegment[]
	/** The short span's shares: money in against the unmet part. */
	readonly shortBar: { readonly moneyIn: number; readonly unmet: number } | null
	/** True when every use is zero, so the picture draws a thin baseline rather than nothing. */
	readonly emptyBar: boolean
}

/** One use of the span as the focus waterfall draws it. */
export interface CashflowFocusSegment {
	readonly key: string
	readonly name: string
	/** The CLI's amount, shown on the step and kept in its title and the screen-reader list. */
	readonly amount: string
	/** The segment's share of the old bar, from 0 to 1, placed for drawing only (web ADR 0002). */
	readonly share: number
	/** True for the one segment the answer is: what is left over. */
	readonly accent: boolean
	/** The name under the segment, or null when it would be wider than the segment at a phone. */
	readonly label: string | null
}

/**
 * The focus point of one Reporting span. The caller names the span ("2026", "Nov 2026 to Mar 2027",
 * "Nov 2026"), so the question says which of the CLI's years or months it answers. Null when the span
 * states no money in or use total, which is the page's own empty state rather than an answer.
 */
export function spanFocusView(
	span: CashflowSpan | null,
	name: string,
	currency: string,
	hidden: boolean,
): CashflowFocus | null {
	if (span === null) return null
	return buildFocus(span, name, currency, hidden)
}
