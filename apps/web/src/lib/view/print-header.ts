import { formatDate, formatMonth } from "../format"
import { reportingYearOf } from "../snapshot/breakdown"
import { termsWords } from "./reports/source"
import type { SnapshotState } from "./state"
import { usesViewingDate } from "./viewing-date/pages"
import { atParam, viewingMonth, viewingRange } from "./viewing-date/range"
import { reportingYearWords } from "./viewing-date/reporting-year"
import { type Span, usesSpan } from "./viewing-date/span"

/** What the header of a printed page says: the plan, the As-of date, the terms, the What-if session and the viewing date. */
export interface PrintHeading {
	readonly plan: string
	readonly asOf: string
	/** The terms in words, such as "Future money". */
	readonly terms: string
	readonly whatIf: boolean
	/** The viewing month in words, such as "Jun 2030"; null when the page shows the As-of month. */
	readonly viewing: string | null
}

/**
 * The header every printed page carries. The As-of date is the one the plan's projection states, or the
 * Snapshot's own when that read failed. `viewing` is the viewing month of a page that uses the date, and null
 * when it shows the As-of month; the caller decides whether its page uses the date (web ADR 0033). Null while
 * the Snapshot is not ready or holds no plan, so a page with nothing to name prints no header.
 */
export function printHeading(
	state: SnapshotState,
	plan: string,
	terms: string,
	whatIf: boolean,
	viewing: string | null,
): PrintHeading | null {
	if (state.status !== "ready" || plan === "") return null
	const read = Object.hasOwn(state.snapshot.reads.projections, plan)
		? state.snapshot.reads.projections[plan]
		: undefined
	const asOf = read?.ok === true ? read.data.asOf : state.snapshot.params.asOf
	return {
		plan,
		asOf: formatDate(asOf),
		terms: termsWords(terms),
		whatIf,
		viewing: viewing === null ? null : formatMonth(viewing),
	}
}

/** The header as one line of text: plan, As-of date, terms, the What-if session, and the month on screen. */
export function printHeadingText(heading: PrintHeading): string {
	const parts = [heading.plan, `As of ${heading.asOf}`, heading.terms]
	if (heading.whatIf) parts.push("What-if session")
	if (heading.viewing !== null) parts.push(`Viewing ${heading.viewing}`)
	return parts.join(" · ")
}

/**
 * The month a printed header names (web ADR 0033): the viewing month on a page that uses the date, and null on a
 * page that ignores it or shows the As-of month, which the address leaves out. `path` is the page's path as the
 * routes name it, without the hosted build's base path. Clamped when read, never rewritten.
 */
export function printViewingMonth(
	path: string,
	state: SnapshotState,
	at: string,
	span: Span = "month",
	yearStart = 1,
): string | null {
	if (state.status !== "ready" || !usesViewingDate(path)) return null
	const range = viewingRange(state.snapshot.params)
	const month = viewingMonth(at, range)
	if (atParam(month, range) === "") return null
	return span === "year" && usesSpan(path)
		? reportingYearWords(reportingYearOf(month, yearStart), yearStart)
		: month
}

/** The printed heading of a page, with its span's viewing words when the address names another month. */
export function printHeadingFor(
	state: SnapshotState,
	plan: string,
	terms: string,
	whatIf: boolean,
	path: string,
	at: string,
	span: Span,
	yearStart: number,
): PrintHeading | null {
	return printHeading(
		state,
		plan,
		terms,
		whatIf,
		printViewingMonth(path, state, at, span, yearStart),
	)
}
