/**
 * The Reporting span a Cash flow viewing month reads (web ADR 0036 §1). Pure: dates come from the caller, and
 * every figure from the CLI's run. A month outside the plan reads its first or last span, with the side sentence.
 */
import type { ProjectionRun } from "../../contract"
import {
	type BreakdownRequest,
	reportingYearOf,
	SNAPSHOT_YEAR_START,
} from "../../snapshot/breakdown"
import { skippedSentence, spanSentence } from "../viewing-date/cashflow-words"
import { monthOf } from "../viewing-date/month"
import { periodFor } from "../viewing-date/rows"
import { sideSentence } from "../viewing-date/words"
import type { ViewedMonth } from "./at-months"
import { monthSide, skipEmptyAsOf } from "./at-months"
import { type CashflowSpan, monthSpans, yearSpans } from "./span"

export type { ViewedMonth } from "./at-months"

/** The month clamped to the As-of month … the month the plan ends, then Month view's empty-first-month skip. */
export function viewedMonth(
	plan: ProjectionRun,
	view: "year" | "month",
	month: string,
): ViewedMonth {
	const asOf = monthOf(plan.asOf)
	const end = monthOf(plan.runsOut?.date ?? plan.horizon)
	const clamped = month < asOf ? asOf : month > end ? end : month
	return view === "month"
		? skipEmptyAsOf(plan, clamped, asOf, end)
		: { month: clamped, skipped: null }
}

/** The span a month shows, with the sentence under its focus, or null when no span holds the month. */
export interface CashflowAt {
	readonly span: CashflowSpan
	readonly sentence: string | null
}

/**
 * The Reporting year or month holding the month, from its own span and nothing added. A month the plan ran
 * out inside is in its last span; a month before the As-of is in its first, with the page's side sentence.
 */
export function cashflowAt(
	rows: ProjectionRun,
	plan: ProjectionRun,
	view: "year" | "month",
	month: string,
): CashflowAt | null {
	return view === "month" ? cashflowMonthAt(rows, plan, month) : cashflowYearAt(rows, plan, month)
}

/** The span of the viewed month, with the skip's sentence or the side sentence. */
function cashflowMonthAt(
	rows: ProjectionRun,
	plan: ProjectionRun,
	month: string,
): CashflowAt | null {
	const v = viewedMonth(plan, "month", month)
	const span = monthSpans(rows).find((one) => one.key === v.month)
	if (span === undefined) return null
	const asOf = monthOf(plan.asOf)
	const end = monthOf(plan.runsOut?.date ?? plan.horizon)
	const side = monthSide(month, asOf, end, plan.runsOut?.date ?? null)
	return {
		span,
		sentence:
			v.skipped === null
				? sideSentence("cashflow", side, month, span, plan.runsOut?.date ?? plan.horizon, "month")
				: skippedSentence(month, v.skipped.asOfMonth, v.skipped.days, v.month),
	}
}

/** The Reporting year holding the month, from the span's own dates and nothing added. */
function cashflowYearAt(
	rows: ProjectionRun,
	plan: ProjectionRun,
	month: string,
): CashflowAt | null {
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
			"year",
		),
	}
}

/** Where a view's span comes from: the Snapshot, or one live Reporting-year read. */
export type CashflowSource = { kind: "snapshot" } | { kind: "read"; request: BreakdownRequest }

/** The Snapshot holds every year and the first year's months; anything else asks for one Reporting year. */
export function cashflowSource(
	plan: ProjectionRun,
	name: string,
	view: "year" | "month",
	month: string,
	yearStart: number,
): CashflowSource {
	const v = viewedMonth(plan, view, month)
	const stated = view === "year" || monthSpans(plan).some((span) => span.key === v.month)
	if (yearStart === SNAPSHOT_YEAR_START && stated) return { kind: "snapshot" }
	return {
		kind: "read",
		request: { plan: name, yearStart, year: reportingYearOf(v.month, yearStart) },
	}
}

/** The paragraph under the focus: the side sentence, when there is one, then the span's own dates. */
export function spanLine(at: CashflowAt): string {
	const { from, to, partial, month } = at.span
	const dates = spanSentence(from, to, partial, month === null ? "year" : "month")
	return at.sentence === null ? dates : `${at.sentence} ${dates}`
}
