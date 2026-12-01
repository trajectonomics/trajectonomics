/** One lane's segments (design PR 12 §3.2): work to the stop, then free to the end, or one open track. Pure. */
import type { TimelineAdult, TimelineInput, TimelineSegment } from "./stop-timeline"
import { freeSegments, segment, textWhen } from "./stop-timeline-free"
import { STOP_WORDS } from "./stop-words"

/** One lane's segments: work to the stop, then free to the end, or one open track. */
export function segmentsOf(
	adult: TimelineAdult,
	stop: TimelineInput["stop"],
	fi: TimelineInput["fi"],
	runsOutX: number | null,
	cutX: number | null,
	stopX: number,
	endX: number,
): readonly TimelineSegment[] {
	if (stop === null || !adult.earns) {
		return segment(`${adult.person.id}-open`, "empty", 0, endX, null)
	}
	if (endX <= stopX) {
		return segment(
			`${adult.person.id}-work`,
			"work",
			0,
			endX,
			textWhen(endX, STOP_WORDS.workSegment),
		)
	}
	return [
		...segment(
			`${adult.person.id}-work`,
			"work",
			0,
			stopX,
			textWhen(stopX, STOP_WORDS.workSegment),
		),
		...freeSegments(adult, stop, stopX, endX, fi, runsOutX, cutX),
	]
}
