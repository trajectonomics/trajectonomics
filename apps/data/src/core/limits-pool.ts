import { type SegmentSums, sumsBetween } from "./limits-measures"
import { type QuotaReading, type Segment, segmentsOf } from "./limits-readings"
import { soloModel, subPeriodSolos } from "./limits-solo"
import type { MeterHour, MeterSums } from "./meter-hours"

export { SOLO_SHARE } from "./limits-solo"

/** Every contributing segment's measures and evidence, pooled, with each model's sums. */
export type Pooled = MeterSums & {
	models: Record<string, MeterSums>
	points: number
	segments: number
	readings: number
	firstMs: number
	lastMs: number
}

function emptyPool(): Pooled {
	return {
		uncached: 0,
		processed: 0,
		usd: 0,
		unpriced: false,
		models: {},
		points: 0,
		segments: 0,
		readings: 0,
		firstMs: Number.POSITIVE_INFINITY,
		lastMs: Number.NEGATIVE_INFINITY,
	}
}

/** Adds one model's segment sums to a pool, pooling dollars and unpriced flags. */
function addModels(pool: Pooled, sums: SegmentSums): void {
	for (const [model, sum] of Object.entries(sums.models)) {
		const entry = pool.models[model] ?? { uncached: 0, processed: 0, usd: 0, unpriced: false }
		entry.uncached += sum.uncached
		entry.processed += sum.processed
		entry.usd += sum.usd
		entry.unpriced = entry.unpriced || sum.unpriced
		pool.models[model] = entry
	}
}

/** Adds one contributing segment, with all of its measures, to a pool. */
function addSegment(
	pool: Pooled,
	sums: SegmentSums,
	moved: number,
	first: QuotaReading,
	last: QuotaReading,
	readings: number,
): void {
	pool.uncached += sums.uncached
	pool.processed += sums.processed
	pool.usd += sums.usd
	pool.unpriced = pool.unpriced || sums.unpriced
	addModels(pool, sums)
	pool.points += moved
	pool.segments += 1
	pool.readings += readings
	pool.firstMs = Math.min(pool.firstMs, Date.parse(first.sampledAt))
	pool.lastMs = Math.max(pool.lastMs, Date.parse(last.sampledAt))
}

function addSoloForSegment(
	solo: Map<string, Pooled>,
	hours: ReadonlyMap<number, MeterHour>,
	segment: Segment,
	sums: SegmentSums,
	moved: number,
): void {
	const model = soloModel(sums)
	if (model !== null) {
		const own = solo.get(model) ?? emptyPool()
		addSegment(own, sums, moved, segment.first, segment.last, segment.readings)
		solo.set(model, own)
		return
	}
	if (segment.samples.length <= 2) return
	for (const run of subPeriodSolos(hours, segment.samples)) {
		const own = solo.get(run.model) ?? emptyPool()
		addSegment(own, run.sums, run.moved, run.first, run.last, run.readings)
		solo.set(run.model, own)
	}
}

/** The mixed pool and the pools of models that had a window of their own; null when none moved. */
export function poolSegments(
	readings: readonly QuotaReading[],
	hours: ReadonlyMap<number, MeterHour>,
): { mixed: Pooled; solo: Map<string, Pooled> } | null {
	const mixed = emptyPool()
	const solo = new Map<string, Pooled>()
	for (const segment of segmentsOf(readings)) {
		const moved = segment.last.usedPct - segment.first.usedPct
		if (moved <= 0) continue
		// A segment with no hourly tokens behind it says nothing about the limit, so it adds no points.
		const sums = sumsBetween(hours, segment.first.sampledAt, segment.last.sampledAt)
		if (sums.uncached <= 0) continue
		addSegment(mixed, sums, moved, segment.first, segment.last, segment.readings)
		addSoloForSegment(solo, hours, segment, sums, moved)
	}
	return mixed.points > 0 ? { mixed, solo } : null
}
