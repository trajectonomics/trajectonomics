/**
 * The viewing date the address asks for (web ADR 0033): a month in `?at=`, left out when it is the As-of month, and
 * the draft a drag or a held key shows before the address is written. The browser is reached through the address bar
 * only, so the hosted Demo reads the same module.
 */

import { formatMonth } from "../lib/format"
import { routePath } from "../lib/view/routes"
import type { SnapshotState } from "../lib/view/state"
import { type JumpOption, jumpMatches, jumpOptions } from "../lib/view/viewing-date/jump"
import { monthChoices } from "../lib/view/viewing-date/months"
import { usesViewingDate } from "../lib/view/viewing-date/pages"
import {
	atParam,
	type ViewingRange,
	viewingMonth,
	viewingRange,
} from "../lib/view/viewing-date/range"
import { taxYearChoices, taxYearClosed, taxYearMatches } from "../lib/view/viewing-date/tax-year"
import { shownFor } from "../lib/view/viewing-date/tax-year-month"
import { taxYearsFor, usesTaxYearMode } from "../lib/view/viewing-date/tax-year-source"
import { queryParam, setQueryParam } from "./query-param.svelte.js"

/** How long a draft waits after the last move before it writes the address. */
const COMMIT_MS = 300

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

/** Builds the top bar's menu from the Snapshot, the page and the plan, only once the figures are ready. */
export function viewingMenuFor(
	state: SnapshotState,
	path: string,
	selected: string,
): ViewingMenu | null {
	if (state.status !== "ready") return null
	const route = routePath(path)
	if (!usesViewingDate(route)) return null
	const range = viewingRange(state.snapshot.params)
	const month = viewingMonth(queryParam("at", ""), range)
	const onPick = (picked: string) => setViewingDate(picked, range)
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

/**
 * A month a drag or a held key shows before it is written, so an address is written once the person stops moving.
 * The page draws the draft; a commit replaces the history entry, and a draft that has been shown again since keeps
 * waiting for its own write.
 */
export class ViewingDraft {
	/** The month the person is moving to, or null while the address's month is the one shown. */
	month = $state<string | null>(null)
	private timer: ReturnType<typeof setTimeout> | undefined
	private range: ViewingRange | undefined

	/**
	 * Shows a month without writing it. With a range, or with a wait already pending, this restarts that wait;
	 * a drag sets `month` directly and calls `commitNow` when it releases the pointer.
	 */
	show(month: string, range?: ViewingRange): void {
		this.month = month
		const pending = range ?? this.range
		if (pending !== undefined) this.commitSoon(pending)
	}

	/** Writes the shown month once the keys have been still for 300 ms; a later show starts the wait again. */
	commitSoon(range: ViewingRange): void {
		this.stop()
		if (this.month === null) return
		this.range = range
		this.timer = setTimeout(() => void this.commitNow(range), COMMIT_MS)
	}

	/** Drops a draft that will not be written: a cancelled pointer gesture, or the marker unmounting. */
	cancel(): void {
		this.stop()
		this.month = null
	}

	/** Writes the shown month now: a pointer release, or the pause after the last key. */
	async commitNow(range: ViewingRange): Promise<void> {
		this.stop()
		const month = this.month
		if (month === null) return
		await setViewingDate(month, range)
		if (this.month === month) this.month = null
	}

	private stop(): void {
		if (this.timer !== undefined) clearTimeout(this.timer)
		this.timer = undefined
		this.range = undefined
	}
}
