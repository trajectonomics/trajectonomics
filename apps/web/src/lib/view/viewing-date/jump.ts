/**
 * The jumps the viewing date's menu offers (web ADR 0039): named months the Snapshot states and a month a person
 * types. Pure: integers and the CLI's dates as text, no `Date`, no clock, no I/O.
 */
import type { ProjectionRun, Snapshot } from "../../contract"
import { formatMonth } from "../../format"
import { type ItemNames, itemLabel, snapshotItemNames } from "../item-names"
import { milestoneView } from "../milestones/milestones"
import { focusOf } from "../overview/focus"
import { monthOf } from "./month"
import type { ViewingRange } from "./range"
import { parseTyped } from "./typed"

export { parseTyped } from "./typed"

/** One choice in the menu. `month` is inside the range; `kind` names where the choice came from. */
export interface JumpOption {
	readonly id: string
	readonly label: string
	readonly detail: string
	readonly month: string
	readonly kind:
		| "today"
		| "new-year"
		| "stop"
		| "milestone"
		| "runs-out"
		| "typed"
		| "tax-year"
		| "year"
		| "month"
}

function option(
	id: string,
	label: string,
	detail: string,
	month: string,
	kind: JumpOption["kind"],
): JumpOption {
	return { id, label, detail, month, kind }
}

/** The named months one plan's projection contributes: its reached Milestones, then its run-out, in date order. */
function runOptions(run: ProjectionRun, names: ItemNames): JumpOption[] {
	const options: JumpOption[] = []
	for (const milestone of milestoneView(run)?.reached ?? []) {
		const month = monthOf(milestone.date)
		const label = itemLabel(names, "milestone", milestone.id).text
		options.push(option(`milestone:${milestone.id}`, label, formatMonth(month), month, "milestone"))
	}
	if (run.runsOut !== null) {
		const month = monthOf(run.runsOut.date)
		options.push(option("runs-out", "Plan runs out", formatMonth(month), month, "runs-out"))
	}
	return options
}

/** The menu's named months, in reading order, without those the range does not hold. */
export function jumpOptions(
	snapshot: Snapshot,
	plan: string | null,
	range: ViewingRange,
): JumpOption[] {
	const nextYear = `${Number(range.asOf.slice(0, 4)) + 1}-01`
	const focus = focusOf(snapshot, plan ?? "")
	const read = snapshot.reads.projections[plan ?? ""]
	const stop =
		focus.kind === "reachable" && focus.stopDate !== null
			? [option("stop", "Stop work", formatMonth(focus.stopDate), monthOf(focus.stopDate), "stop")]
			: []
	const listed = [
		option("today", "Today", formatMonth(range.asOf), range.asOf, "today"),
		option("new-year", "New year", formatMonth(nextYear), nextYear, "new-year"),
		...stop,
		...(read?.ok === true ? runOptions(read.data, snapshotItemNames(snapshot, plan)) : []),
	]
	return listed.filter((one) => one.month >= range.first && one.month <= range.last)
}

/** The choices for the text in the input: every option when empty, else a typed jump then the matching names. */
export function jumpMatches(
	text: string,
	options: readonly JumpOption[],
	range: ViewingRange,
): JumpOption[] {
	const query = text.trim().toLowerCase()
	if (query === "") return [...options]
	const month = parseTyped(text, range)
	const typed =
		month === null ? [] : [option("typed", `Go to ${formatMonth(month)}`, "", month, "typed")]
	const named = options.filter(
		(one) => one.label.toLowerCase().includes(query) || one.detail.toLowerCase().includes(query),
	)
	return [...typed, ...named]
}
