/**
 * The top bar's viewing-date menu (web ADRs 0033, 0039 and 0047), built from the Snapshot and the address. The
 * browser is reached only through the query-param helper. `viewing-date.svelte.ts` re-exports it for callers.
 */
import { formatMonth } from "../lib/format"
import { routePath } from "../lib/view/routes"
import type { SnapshotState } from "../lib/view/state"
import { type JumpOption, jumpMatches, jumpOptions } from "../lib/view/viewing-date/jump"
import { monthChoices } from "../lib/view/viewing-date/months"
import { usesViewingDate, viewingModeOf } from "../lib/view/viewing-date/pages"
import {
	atParam,
	type ViewingRange,
	viewingMonth,
	viewingRange,
} from "../lib/view/viewing-date/range"
import {
	reportingYearChoices,
	reportingYearClosed,
	reportingYearMatches,
} from "../lib/view/viewing-date/reporting-year"
import type { Span } from "../lib/view/viewing-date/span"
import { taxYearChoices, taxYearClosed, taxYearMatches } from "../lib/view/viewing-date/tax-year"
import { taxYearsFor, usesTaxYearMode } from "../lib/view/viewing-date/tax-year-source"
import { todayOption, withToday } from "../lib/view/viewing-date/today"
import { queryParam, setQueryParam } from "./query-param.svelte.js"

/** Sets the viewing month in the address: the As-of month writes nothing, so `at` leaves it. */
export async function setViewingDate(month: string, range: ViewingRange): Promise<void> {
	await setQueryParam("at", atParam(viewingMonth(month, range), range))
}

/** The menu the top bar draws: its closed label, choices and writer, or null when the page ignores the date. */
export interface ViewingMenu {
	/** The month the page reads, `YYYY-MM`. */
	readonly month: string
	/** The closed input's text, built in the page's mode. */
	readonly closed: string
	readonly options: readonly JumpOption[]
	/** The choices for the text a person types, built in the page's mode. */
	readonly matches: (text: string) => readonly JumpOption[]
	readonly range: ViewingRange
	readonly onPick: (month: string) => unknown
}

/** Builds the top bar's menu from the Snapshot, the page, the plan and the Span the page honours. */
export function viewingMenuFor(
	state: SnapshotState,
	path: string,
	selected: string,
	span: Span = "month",
	yearStart = 1,
): ViewingMenu | null {
	if (state.status !== "ready") return null
	const route = routePath(path)
	if (!usesViewingDate(route)) return null
	const range = viewingRange(state.snapshot.params)
	const month = viewingMonth(queryParam("at", ""), range)
	const onPick = (picked: string) => setViewingDate(picked, range)
	const mode = viewingModeOf(route, span)
	const years = taxYearsFor(state.snapshot, selected, queryParam("return", ""))
	// The reset back to today is offered only while the selected date is not today.
	const showToday = month !== range.asOf
	const today = todayOption(range)
	if (usesTaxYearMode(route, years)) {
		const asOf = state.snapshot.params.asOf
		const choices = taxYearChoices(years, range, range.asOf, asOf)
		return {
			month,
			closed: taxYearClosed(years, month, range.asOf, asOf),
			options: showToday ? [today, ...choices] : choices,
			matches: (text) =>
				withToday(text, taxYearMatches(text, choices, years, range, asOf), showToday, today),
			range,
			onPick,
		}
	}
	if (mode === "year") {
		const choices = reportingYearChoices(range, yearStart)
		return {
			month,
			closed: reportingYearClosed(month, range, yearStart),
			options: showToday ? [today, ...choices] : choices,
			matches: (text) =>
				withToday(text, reportingYearMatches(text, choices, range, yearStart), showToday, today),
			range,
			onPick,
		}
	}
	// The named jumps stay at the top; every month in the range follows so a person can scroll to any of them.
	const listed = [...jumpOptions(state.snapshot, selected, range), ...monthChoices(range)]
	const options = showToday ? listed : listed.filter((one) => one.kind !== "today")
	return {
		month,
		closed: formatMonth(month),
		options,
		matches: (text) => jumpMatches(text, options, range),
		range,
		onPick,
	}
}
