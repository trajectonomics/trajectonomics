/** The Stop timeline's lanes (design PR 12 §3.2): each adult's segments, end label and stop-line badge. Pure. */
import { ageAtMonthEnd } from "./stop"
import type { TimelineAdult, TimelineInput, TimelineLane } from "./stop-timeline"
import { endMonthOf, place } from "./stop-timeline-geometry"
import { segmentsOf } from "./stop-timeline-segments"
import { endLabel } from "./stop-words"

/** The age drawn on the stop line for one adult, or null when their track ends before it. */
function badgeOf(adult: TimelineAdult, stop: TimelineInput["stop"]): string | null {
	if (stop === null) return null
	if (adult.person.role === "holder") return String(stop.age)
	if (endMonthOf(adult) <= stop.month) return null
	return String(ageAtMonthEnd(adult.born, stop.month))
}

/** One adult's lane: their segments, end, end label and stop-line badge. */
export function laneOf(
	adult: TimelineAdult,
	input: TimelineInput,
	stopX: number,
	runsOutX: number | null,
	cutX: number | null,
	left: number,
	right: number,
): TimelineLane {
	const endMonth = endMonthOf(adult)
	const endX = place(endMonth, left, right)
	return {
		id: adult.person.id,
		person: adult.person,
		segments: segmentsOf(adult, input.stop, input.fi, runsOutX, cutX, stopX, endX),
		end: endX,
		endLabel: endLabel(adult.lifeExpectancy, Number(endMonth.slice(0, 4))),
		badge: badgeOf(adult, input.stop),
	}
}
