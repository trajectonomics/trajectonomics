/**
 * The Reporting span a Cash flow viewing month reads (web ADR 0036 §1). Pure: dates come from the caller, and
 * every figure from the CLI's run. A month outside the plan reads its first or last span, with the side sentence.
 */
import type { ProjectionRun } from "../../contract"
import { monthOf } from "../viewing-date/month"
import { periodFor } from "../viewing-date/rows"
import { sideSentence, spanSentence } from "../viewing-date/words"
import { type CashflowSpan, yearSpans } from "./span"

/** A clamped month. Month view's empty-first-month skip lands with the months (slice 8). */
export interface ViewedMonth {
	readonly month: string
	readonly skipped: { readonly asOfMonth: string; readonly days: number } | null
}

/** The month clamped to the As-of month … the month the plan ends. Both views share this clamp. */
export function viewedMonth(
	plan: ProjectionRun,
	_view: "year" | "month",
	month: string,
): ViewedMonth {
	const asOf = monthOf(plan.asOf)
	const end = monthOf(plan.runsOut?.date ?? plan.horizon)
	return { month: month < asOf ? asOf : month > end ? end : month, skipped: null }
}

/** The span a month shows, with the sentence under its focus, or null when no span holds the month. */
export interface CashflowAt {
	readonly span: CashflowSpan
	readonly sentence: string | null
}

/**
 * The Reporting year holding the month, from the span's own dates and nothing added. A month the plan ran out
 * inside is in its last span; a month before the As-of is in its first, with the page's side sentence.
 */
export function cashflowAt(
	rows: ProjectionRun,
	plan: ProjectionRun,
	view: "year" | "month",
	month: string,
): CashflowAt | null {
	if (view === "month") return null // Month view's span and skip land with the months (slice 8).
	const at = periodFor(yearSpans(rows), month, plan.runsOut?.date ?? null)
	if (at === null) return null
	return {
		span: at.period,
		sentence: sideSentence(
			"cashflow",
			at.side,
			month,
			at.period,
			plan.runsOut?.date ?? plan.horizon,
			view,
		),
	}
}

/** The paragraph under the focus: the side sentence, when there is one, then the span's own dates. */
export function spanLine(at: CashflowAt): string {
	const { from, to, partial, month } = at.span
	const dates = spanSentence(from, to, partial, month === null ? "year" : "month")
	return at.sentence === null ? dates : `${at.sentence} ${dates}`
}
