/**
 * Every month the viewing menu offers (web ADR 0039): the whole clamped range, oldest first. Pure: the CLI's dates
 * as text, integer counting and the month label, with no `Date`, no clock and no I/O.
 */
import { formatMonth } from "../../format"
import type { JumpOption } from "./jump"
import { monthAt, monthCount, type ViewingRange } from "./range"

/** One menu choice per month in the range, oldest first, labelled as the page labels a month. */
export function monthChoices(range: ViewingRange): JumpOption[] {
	const choices: JumpOption[] = []
	const count = monthCount(range)
	for (let index = 0; index < count; index += 1) {
		const month = monthAt(index, range)
		choices.push({
			id: `month:${month}`,
			label: formatMonth(month),
			detail: "",
			month,
			kind: "month",
		})
	}
	return choices
}
