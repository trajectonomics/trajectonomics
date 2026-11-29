/**
 * The top bar's viewing-date menu (web ADRs 0033, 0039 and 0047), built from the Snapshot and the address. The
 * browser is reached only through the query-param helper. `viewing-date.svelte.ts` re-exports it for callers.
 */
import { formatMonth } from "../lib/format"
import { reportingYearOf } from "../lib/snapshot/breakdown"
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
import { shownFor } from "../lib/view/viewing-date/tax-year-month"
import { taxYearsFor, usesTaxYearMode } from "../lib/view/viewing-date/tax-year-source"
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
	/** The id of the option for the month on screen, which the open menu scrolls into view. */
	readonly current: string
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
	if (usesTaxYearMode(route, years)) {
		const choices = taxYearChoices(years, range, range.asOf)
		return {
			month,
			closed: taxYearClosed(years, month, range.asOf),
			current: `tax-year:${shownFor(years, month)?.from ?? ""}`,
			options: choices,
			matches: (text) => taxYearMatches(text, choices, years, range),
			range,
			onPick,
		}
	}
	if (mode === "year") {
		const choices = reportingYearChoices(range, yearStart)
		return {
			month,
			closed: reportingYearClosed(month, range, yearStart),
			current: `year:${reportingYearOf(month, yearStart)}`,
			options: choices,
			matches: (text) => reportingYearMatches(text, choices, range, yearStart),
			range,
			onPick,
		}
	}
	// The named jumps stay at the top; every month in the range follows so a person can scroll to any of them.
	const options = [...jumpOptions(state.snapshot, selected, range), ...monthChoices(range)]
	return {
		month,
		closed: `${formatMonth(month)}${month === range.asOf ? " · today" : ""}`,
		current: `month:${month}`,
		options,
		matches: (text) => jumpMatches(text, options, range),
		range,
		onPick,
	}
}
