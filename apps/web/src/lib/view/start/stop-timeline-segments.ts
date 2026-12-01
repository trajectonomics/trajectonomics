/** The Stop timeline's segments (design PR 12 §3.2): work to the stop, free to the plan's end, and the runs-out cut. */
import type { TimelineAdult, TimelineInput, TimelineSegment } from "./stop-timeline"
import { STOP_WORDS } from "./stop-words"

/** The width a segment needs before its word is drawn inside it. */
const TEXT_WIDTH = 15

/** One segment, dropped when it draws nothing. */
function segment(
	key: string,
	kind: TimelineSegment["kind"],
	left: number,
	width: number,
	text: string | null,
): readonly TimelineSegment[] {
	return width <= 0 ? [] : [{ key, kind, left, width, text }]
}

/** The word a segment draws inside it, when it is wide enough. */
export function textWhen(width: number, text: string): string | null {
	return width >= TEXT_WIDTH ? text : null
}

/** The free segments of one earner, with the runs-out cut when the CLI stated one. */
function freeSegments(
	adult: TimelineAdult,
	stop: NonNullable<TimelineInput["stop"]>,
	stopX: number,
	endX: number,
	fi: TimelineInput["fi"],
	runsOutX: number | null,
): readonly TimelineSegment[] {
	const key = `${adult.person.id}-free`
	const free = STOP_WORDS.freeSegment
	if (stop.fromCli && runsOutX !== null) {
		if (runsOutX <= stopX) return segment(`${key}-after`, "free-after", stopX, endX - stopX, null)
		if (runsOutX >= endX) {
			return segment(
				`${key}-solid`,
				"free-solid",
				stopX,
				endX - stopX,
				textWhen(endX - stopX, free),
			)
		}
		return [
			...segment(
				`${key}-solid`,
				"free-solid",
				stopX,
				runsOutX - stopX,
				textWhen(runsOutX - stopX, free),
			),
			...segment(`${key}-after`, "free-after", runsOutX, endX - runsOutX, null),
		]
	}
	const solid = stop.fromCli || (fi !== null && stop.month >= fi.month)
	const kind = solid ? "free-solid" : "free-open"
	return segment(`${key}-${kind}`, kind, stopX, endX - stopX, textWhen(endX - stopX, free))
}

/** One lane's segments: work to the stop, then free to the end, or one open track. */
export function segmentsOf(
	adult: TimelineAdult,
	stop: TimelineInput["stop"],
	fi: TimelineInput["fi"],
	runsOutX: number | null,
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
		...freeSegments(adult, stop, stopX, endX, fi, runsOutX),
	]
}
