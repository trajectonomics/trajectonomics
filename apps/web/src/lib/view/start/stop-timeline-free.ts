/**
 * A lane's free track (design PR 12 §3.2): solid or open, cut at the CLI's run-out or the projection's horizon.
 * Pure.
 */
import type { TimelineAdult, TimelineInput, TimelineSegment } from "./stop-timeline"
import { STOP_WORDS } from "./stop-words"

/** The width a segment needs before its word is drawn inside it. */
const TEXT_WIDTH = 15

/** One segment, dropped when it draws nothing. */
export function segment(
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

/** Where a free track is cut, and the kind its open remainder takes. */
interface Cut {
	readonly stopX: number
	readonly endX: number
	readonly cutX: number
	readonly kind: TimelineSegment["kind"]
	readonly suffix: string
}

/** A free track cut at an x: solid up to the cut, open after it, or whole when the cut misses the lane. */
function cutSegments(key: string, free: string, cut: Cut): readonly TimelineSegment[] {
	if (cut.cutX <= cut.stopX) {
		return segment(`${key}-${cut.suffix}`, cut.kind, cut.stopX, cut.endX - cut.stopX, null)
	}
	if (cut.cutX >= cut.endX) {
		return segment(
			`${key}-solid`,
			"free-solid",
			cut.stopX,
			cut.endX - cut.stopX,
			textWhen(cut.endX - cut.stopX, free),
		)
	}
	return [
		...segment(
			`${key}-solid`,
			"free-solid",
			cut.stopX,
			cut.cutX - cut.stopX,
			textWhen(cut.cutX - cut.stopX, free),
		),
		...segment(`${key}-${cut.suffix}`, cut.kind, cut.cutX, cut.endX - cut.cutX, null),
	]
}

/** The free segments of one earner, with the runs-out cut or the projection's horizon cut when one applies. */
export function freeSegments(
	adult: TimelineAdult,
	stop: NonNullable<TimelineInput["stop"]>,
	stopX: number,
	endX: number,
	fi: TimelineInput["fi"],
	runsOutX: number | null,
	cutX: number | null,
): readonly TimelineSegment[] {
	const key = `${adult.person.id}-free`
	const free = STOP_WORDS.freeSegment
	if (stop.fromCli && runsOutX !== null) {
		return cutSegments(key, free, {
			stopX,
			endX,
			cutX: runsOutX,
			kind: "free-after",
			suffix: "after",
		})
	}
	if (stop.fromCli && cutX !== null) {
		return cutSegments(key, free, { stopX, endX, cutX, kind: "free-open", suffix: "open" })
	}
	const solid = stop.fromCli || (fi !== null && stop.month >= fi.month)
	const kind = solid ? "free-solid" : "free-open"
	return segment(`${key}-${kind}`, kind, stopX, endX - stopX, textWhen(endX - stopX, free))
}
