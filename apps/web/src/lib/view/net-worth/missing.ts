import type { NetWorth, Read, Snapshot } from "../../contract"
import { formatMonth } from "../../format"
import { monthOf } from "../viewing-date/month"

/** The page's words for a month no Read states: the failed Read, or a plain sentence when none failed. */
export interface MissingMonth {
	readonly failure: Read<unknown> | null
	readonly notice: string | null
}

/**
 * The notice a month with no row shows (web ADR 0033): the Read it needed when that Read failed, which the page's
 * failed-read notice states, and plain words otherwise. A month before the As-of needed its history Read; a later
 * month needed the plan's monthly Read.
 */
export function missingMonth(snapshot: Snapshot, plan: string, month: string): MissingMonth {
	const read = missingRead(snapshot, plan, month)
	if (read !== undefined && !read.ok) return { failure: read, notice: null }
	return { failure: null, notice: noticeFor(snapshot, plan, month, read) }
}

/** The Read a month with no row needed: its history Read before the As-of, its monthly Read after it. */
function missingRead(snapshot: Snapshot, plan: string, month: string): Read<unknown> | undefined {
	if (month < monthOf(snapshot.params.asOf)) {
		const index = snapshot.params.historyDates.findIndex((date) => monthOf(date) === month)
		return snapshot.reads.netWorthHistory[index]
	}
	return snapshot.reads.monthly[plan]
}

/** Plain words for a month no Read states, with the CLI's own note when it read the month and stated no total. */
function noticeFor(
	snapshot: Snapshot,
	plan: string,
	month: string,
	read: Read<unknown> | undefined,
): string {
	if (read === undefined) {
		return month < monthOf(snapshot.params.asOf)
			? `No month-end Read states ${formatMonth(month)}.`
			: `The Snapshot holds no monthly Read for ${plan}.`
	}
	if (read.ok && isNetWorth(read.data)) {
		return read.data.totals === null
			? `The month-end Read for ${formatMonth(month)} states no total.`
			: noRow(plan, month)
	}
	return noRow(plan, month)
}

/** Whether a Read's data is a `report networth` result, whose month-end can have no stated total. */
function isNetWorth(data: unknown): data is NetWorth {
	return (
		typeof data === "object" &&
		data !== null &&
		"rows" in data &&
		"asOf" in data &&
		"totals" in data
	)
}

/** The plain statement that the plan's monthly table states no row in the month. */
function noRow(plan: string, month: string): string {
	return `No monthly row states ${formatMonth(month)} for ${plan}.`
}
