/** The Stop timeline's marks (design PR 12 §3.2): the stop line above the lanes, and the axis marks below. Pure. */
import { formatMonth } from "../../format/date"
import type { TimelineInput, TimelineMark } from "./stop-timeline"
import {
	axisOf,
	coversOf,
	inside,
	monthIndex,
	place,
	runsOutDrawn,
	yearOf,
} from "./stop-timeline-geometry"
import {
	fiMark,
	lastsAtLeastLine,
	lastsLine,
	runsOutLine,
	runsOutMark,
	STOP_WORDS,
	stopShort,
} from "./stop-words"

/** A mark's label alignment: left near the left edge, right near the right one, else centred. */
function alignOf(x: number): TimelineMark["align"] {
	if (x < 30) return "left"
	if (x > 70) return "right"
	return "center"
}

/** One mark, with the line and label words its key draws. */
function markOf(key: TimelineMark["key"], label: string, x: number): TimelineMark {
	const line =
		key === "today"
			? "border-muted-foreground"
			: key === "stop"
				? "border-accent"
				: key === "fi"
					? "border-muted-foreground border-dotted"
					: "border-foreground"
	const text = key === "today" || key === "fi" ? "text-muted-foreground" : "font-medium"
	return { key, label, x, align: alignOf(x), line, text }
}

/** The stop line above the lanes, or null when its month falls outside the axis. */
export function stopMarkOf(input: TimelineInput): TimelineMark | null {
	if (input.stop === null) return null
	const { left, right } = axisOf(input)
	if (!inside(input.stop.month, left, right)) return null
	return markOf(
		"stop",
		stopShort(input.stop.age, formatMonth(input.stop.month)),
		place(input.stop.month, left, right),
	)
}

/** Today's mark and, own line each, the FI and run-out marks. */
export function belowMarks(input: TimelineInput): readonly TimelineMark[] {
	const { left, right } = axisOf(input)
	const marks = [markOf("today", STOP_WORDS.todayLabel, 0)]
	if (input.fi !== null && inside(input.fi.month, left, right)) {
		marks.push(
			markOf("fi", fiMark(formatMonth(input.fi.month)), place(input.fi.month, left, right)),
		)
	}
	if (runsOutDrawn(input, left, right) && input.runsOut !== null) {
		marks.push(
			markOf(
				"runsOut",
				runsOutMark(formatMonth(input.runsOut)),
				place(input.runsOut.slice(0, 7), left, right),
			),
		)
	}
	return marks
}

/** The sentence under the timeline: only after a save, from the CLI's run-out, its horizon, or both. */
export function sentenceOf(input: TimelineInput): string | null {
	if (input.stop?.fromCli !== true) return null
	if (input.runsOut !== null) return runsOutLine(formatMonth(input.runsOut))
	const { right } = axisOf(input)
	if (coversOf(input, right)) return lastsLine(yearOf(right))
	return input.horizon === null ? null : lastsAtLeastLine(yearOf(monthIndex(input.horizon)))
}
