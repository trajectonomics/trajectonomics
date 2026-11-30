import { hourKey } from "./peaks-window"

/** One meter reading: a whole percent at the start of a UTC hour, and the period's reset. */
export type QuotaReading = {
	sampledAt: string
	usedPct: number
	resetsAt: string | null
}

const MINUTE_MS = 60_000

/** A reset time in epoch milliseconds, or null when absent or unreadable. */
function resetMs(value: string | null): number | null {
	if (value === null) return null
	const ms = Date.parse(value)
	return Number.isNaN(ms) ? null : ms
}

/** Resets under a minute apart are one reset: the API jitters the reported time by seconds. */
function sameReset(previous: QuotaReading, next: QuotaReading): boolean {
	const nextReset = resetMs(next.resetsAt)
	const previousReset = resetMs(previous.resetsAt)
	if (nextReset === null || previousReset === null) return nextReset === previousReset
	return Math.abs(nextReset - previousReset) < MINUTE_MS
}

/**
 * Whether a reading continues the previous one's reset period. An empty (0%) reading reports a
 * ROLLING reset that moves with the hour, so reset equality cannot tell its period apart: only the
 * sampled-before-reset guard decides there, and so it needs a reset to guard with. Every other pair
 * still splits when their resets differ.
 */
function samePeriod(previous: QuotaReading, next: QuotaReading): boolean {
	if (next.usedPct < previous.usedPct) return false
	const startsEmpty = previous.usedPct === 0 && previous.resetsAt !== null
	if (!startsEmpty && !sameReset(previous, next)) return false
	// A window that started and expired between the readings would hide tokens from this segment.
	if (previous.resetsAt === null) return true
	return Date.parse(next.sampledAt) < Date.parse(previous.resetsAt)
}

/** One segment: consecutive readings that share a reset period, and every reading it holds. */
export type Segment = {
	first: QuotaReading
	last: QuotaReading
	readings: number
	samples: QuotaReading[]
}

function toSegment(samples: QuotaReading[]): Segment | null {
	const first = samples[0]
	const last = samples[samples.length - 1]
	if (first === undefined || last === undefined) return null
	return { first, last, readings: samples.length, samples }
}

/** A run that ends on a 0% reading restarts at that reading; every reading before it is 0% too. */
function fromLatestEmpty(samples: QuotaReading[]): QuotaReading[] {
	const last = samples[samples.length - 1]
	return last !== undefined && last.usedPct === 0 && samples.length > 1 ? [last] : samples
}

/**
 * Groups time-ordered readings into segments that share one reset period. A segment restarts at
 * its latest 0% reading: the readings before it are all 0%, so they add no points, and keeping
 * them would stretch the evidence's span (and the rough rule) over hours with nothing measured.
 */
export function segmentsOf(readings: readonly QuotaReading[]): Segment[] {
	const sorted = [...readings].sort(
		(left, right) => Date.parse(left.sampledAt) - Date.parse(right.sampledAt),
	)
	const segments: Segment[] = []
	let samples: QuotaReading[] = []
	for (const reading of sorted) {
		const previous = samples[samples.length - 1]
		samples = fromLatestEmpty(samples)
		if (previous !== undefined && !samePeriod(previous, reading)) {
			const finished = toSegment(samples)
			if (finished !== null) segments.push(finished)
			samples = [reading]
		} else {
			samples.push(reading)
		}
	}
	const trailing = toSegment(samples)
	if (trailing !== null) segments.push(trailing)
	return segments
}

/**
 * The hourly keys a segment covers. A reading in slot H is taken at about H:01, so it reflects use
 * up to the end of H−1: hours from the first reading's slot up to but not including the last's.
 */
export function hoursBetween(from: string, to: string): number[] {
	const start = hourKey(from)
	const end = hourKey(to)
	const hours: number[] = []
	for (let hour = start; hour < end; hour += 1) hours.push(hour)
	return hours
}
