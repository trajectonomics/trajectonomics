/**
 * The twelve months of a Reporting year as one scale of drawing heights (web ADR 0036 §5). Pure: every
 * figure is the CLI's string, and a number is made only to place a mark, through `toChartNumber`.
 */
import { toChartNumber } from "../../chart"
import { formatMoney } from "../../format"
import { formatMonth } from "../../format/date"
import { isZeroAmount } from "../compare/cell"
import { addMonthsTo } from "../viewing-date/month"
import type { CashflowSpan } from "./span"

/** The bands a month column draws, bottom to top. */
export type SegmentKey = "tax" | "spending" | "saving" | "left over" | "came in" | "short"

/** One month of the strip: its name, whether the run states it, its hover title and its drawn heights. */
export interface MonthSlot {
	readonly month: string
	readonly name: string
	readonly stated: boolean
	readonly marked: boolean
	readonly title: string | null
	readonly segments: readonly { readonly key: SegmentKey; readonly height: number }[]
}

const NORMAL: readonly SegmentKey[] = ["tax", "spending", "saving", "left over"]
const SHORT: readonly SegmentKey[] = ["came in", "short"]

/** A total of the span, never added to another: an unstated total draws as zero. */
function amountOf(span: CashflowSpan, total: string): string {
	return span.totals.find((one) => one.total === total)?.amount ?? "0.00"
}

/** A month that cannot cover its spending draws money in with the unmet part on top, as CashflowBar does. */
function keysOf(span: CashflowSpan): readonly SegmentKey[] {
	return isZeroAmount(amountOf(span, "unmet")) ? NORMAL : SHORT
}

function amountFor(span: CashflowSpan, key: SegmentKey): string {
	if (key === "came in") return amountOf(span, "money in")
	if (key === "short") return amountOf(span, "unmet")
	return amountOf(span, key)
}

/** A stated month's hover title, or null when amounts are hidden. */
function titleOf(
	month: string,
	span: CashflowSpan,
	currency: string,
	hidden: boolean,
): string | null {
	if (hidden) return null
	const moneyIn = formatMoney(amountOf(span, "money in"))
	const figure = isZeroAmount(amountOf(span, "unmet"))
		? `${formatMoney(amountOf(span, "left over"))} ${currency} left over`
		: `${formatMoney(amountOf(span, "unmet"))} ${currency} unmet`
	return `${formatMonth(month)}: ${moneyIn} ${currency} in, ${figure}`
}

function slotOf(
	month: string,
	shown: string,
	span: CashflowSpan | undefined,
	currency: string,
	hidden: boolean,
): MonthSlot {
	const name = formatMonth(month).slice(0, 3)
	const marked = month === shown
	if (span === undefined) return { month, name, stated: false, marked, title: null, segments: [] }
	return {
		month,
		name,
		stated: true,
		marked,
		title: titleOf(month, span, currency, hidden),
		segments: keysOf(span).map((key) => ({
			key,
			height: Math.max(0, toChartNumber(amountFor(span, key))),
		})),
	}
}

/**
 * Twelve slots in Reporting-year order from `${year}-${yearStart}`, crossing into `year + 1` when the year
 * starts after January. Every height is divided by the one tallest column, so the columns share a scale.
 */
export function monthStrip(
	months: readonly CashflowSpan[],
	year: number,
	yearStart: number,
	shown: string,
	currency: string,
	hidden: boolean,
): MonthSlot[] {
	const byKey = new Map(months.map((span) => [span.key, span]))
	const first = `${year}-${String(yearStart).padStart(2, "0")}`
	const slots = Array.from({ length: 12 }, (_, index) => {
		const month = addMonthsTo(first, index)
		return slotOf(month, shown, byKey.get(month), currency, hidden)
	})
	const sums = slots.map((slot) => slot.segments.reduce((sum, segment) => sum + segment.height, 0))
	const tallest = Math.max(...sums)
	return slots.map((slot) => ({
		...slot,
		segments: slot.segments.map((segment) => ({
			...segment,
			height: tallest === 0 ? 0 : segment.height / tallest,
		})),
	}))
}
