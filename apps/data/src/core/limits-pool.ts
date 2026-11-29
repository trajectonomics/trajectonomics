import { type SegmentSums, sumsBetween } from "./limits-measures"
import { type QuotaReading, segmentsOf } from "./limits-readings"
import type { MeterHour, MeterSums } from "./meter-hours"

/**
 * How much of a meter window one model must be before that window measures the model on its own.
 * A window with a 90% model still moves every model's meter, so the whole window's tokens count
 * toward that model's own estimate.
 */
export const SOLO_SHARE = 0.9

/** Every contributing segment's measures and evidence, pooled, with each model's sums. */
export type Pooled = MeterSums & {
	models: Record<string, MeterSums>
	points: number
	segments: number
	readings: number
	firstMs: number
	lastMs: number
}

type Segment = ReturnType<typeof segmentsOf>[number]

function emptyPool(): Pooled {
	return {
		uncached: 0,
		processed: 0,
		usd: 0,
		models: {},
		points: 0,
		segments: 0,
		readings: 0,
		firstMs: Number.POSITIVE_INFINITY,
		lastMs: Number.NEGATIVE_INFINITY,
	}
}

/** Adds one model's segment sums to a pool, keeping unpriced hours unpriced. */
function addModels(pool: Pooled, sums: SegmentSums): void {
	for (const [model, sum] of Object.entries(sums.models)) {
		const entry = pool.models[model] ?? { uncached: 0, processed: 0, usd: 0 }
		entry.uncached += sum.uncached
		entry.processed += sum.processed
		entry.usd = entry.usd === null || sum.usd === null ? null : entry.usd + sum.usd
		pool.models[model] = entry
	}
}

/** Adds one contributing segment, with all of its measures, to a pool. */
function addSegment(pool: Pooled, sums: SegmentSums, moved: number, segment: Segment): void {
	pool.uncached += sums.uncached
	pool.processed += sums.processed
	pool.usd = pool.usd === null || sums.usd === null ? null : pool.usd + sums.usd
	addModels(pool, sums)
	pool.points += moved
	pool.segments += 1
	pool.readings += segment.readings
	pool.firstMs = Math.min(pool.firstMs, Date.parse(segment.first.sampledAt))
	pool.lastMs = Math.max(pool.lastMs, Date.parse(segment.last.sampledAt))
}

type Winner = { model: string; share: number }

const dominates = (share: number, winner: Winner | null): boolean =>
	share >= SOLO_SHARE && (winner === null || share > winner.share)

/** Dollars decide a priced segment, uncached tokens one we could not price. */
function measureOf(sums: SegmentSums): { priced: boolean; total: number } {
	if (sums.usd !== null && sums.usd > 0) return { priced: true, total: sums.usd }
	return { priced: false, total: sums.uncached }
}

/** The one model that dominated a segment, or null. */
function soloModel(sums: SegmentSums): string | null {
	const { priced, total } = measureOf(sums)
	if (total <= 0) return null
	let winner: Winner | null = null
	for (const [model, sum] of Object.entries(sums.models)) {
		const value = priced ? sum.usd : sum.uncached
		if (value === null) continue
		const share = value / total
		if (dominates(share, winner)) winner = { model, share }
	}
	return winner?.model ?? null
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
		addSegment(mixed, sums, moved, segment)
		const model = soloModel(sums)
		if (model !== null) {
			const own = solo.get(model) ?? emptyPool()
			addSegment(own, sums, moved, segment)
			solo.set(model, own)
		}
	}
	return mixed.points > 0 ? { mixed, solo } : null
}
