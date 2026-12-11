/**
 * The "Today" reset choice of the viewing date's menu (web ADRs 0033, 0039 and 0047): the As-of month, offered
 * only while another month is selected. Pure: the CLI's dates as text, no `Date`, no clock.
 */
import { formatMonth } from "../../format/date"
import type { JumpOption } from "./jump"
import type { ViewingRange } from "./range"

/** The reset choice back to the As-of month: "Today", with that month beside it. */
export function todayOption(range: ViewingRange): JumpOption {
	return {
		id: "today",
		label: "Today",
		detail: formatMonth(range.asOf),
		month: range.asOf,
		kind: "today",
	}
}

/**
 * The choices for typed text with the reset entry kept at their head: only while the selected date is not today,
 * and only while the text is empty or still names today, as the month mode's own filtering does.
 */
export function withToday(
	text: string,
	found: readonly JumpOption[],
	showToday: boolean,
	today: JumpOption,
): JumpOption[] {
	const named = found.filter((one) => one.kind !== "today")
	if (!showToday) return named
	const query = text.trim().toLowerCase()
	return query === "" || "today".includes(query) ? [today, ...named] : named
}
