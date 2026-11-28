/**
 * Month view's empty-first-month skip and side (web ADR 0036 §1). Pure text and integers only: a `YYYY-MM`
 * is compared as a string, and a span's days come from its own dates, never from a clock or `Date`.
 */
import type { ProjectionRun } from "../../contract"
import type { Side } from "../viewing-date/rows"
import { type CashflowSpan, monthSpans } from "./span"

/** The month a view reads, and the empty As-of month it skipped, if any. */
export interface ViewedMonth {
	readonly month: string
	readonly skipped: { readonly asOfMonth: string; readonly days: number } | null
}

/** The next month of `YYYY-MM`, crossing December into January of the next year. */
export function nextMonth(month: string): string {
	const year = Number(month.slice(0, 4))
	const number = Number(month.slice(5, 7))
	return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`
}

/** The days a span covers, counted from its own `from` and `to`, both in the same month. */
export function daysOf(span: CashflowSpan): number {
	return Number(span.to.slice(8, 10)) - Number(span.from.slice(8, 10)) + 1
}

/**
 * Month view shows the next month when the As-of month's span has no lines and the next one is still in the
 * plan. Year view keeps its partial year, so it never calls this.
 */
export function monthViewed(
	plan: ProjectionRun,
	clamped: string,
	asOf: string,
	end: string,
): ViewedMonth {
	if (clamped !== asOf) return { month: clamped, skipped: null }
	const span = monthSpans(plan).find((one) => one.key === clamped)
	if (span === undefined || span.lines.length > 0) return { month: clamped, skipped: null }
	const next = nextMonth(clamped)
	return next > end
		? { month: clamped, skipped: null }
		: { month: next, skipped: { asOfMonth: asOf, days: daysOf(span) } }
}

/** Which side of the plan the person's own month is on, before any skip is applied. */
export function monthSide(month: string, asOf: string, end: string, runsOut: string | null): Side {
	if (month < asOf) return "before"
	if (month > end) return runsOut === null ? "after" : "ranOut"
	return "in"
}
