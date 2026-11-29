import { hoursBetween } from "./limits-readings"
import type { MeterHour, MeterSums } from "./meter-hours"

/** One measure's 100% figure and the range its rounded meter readings allow. */
export type Measure = { value: number; low: number; high: number | null }

/** The three measures over a segment, with each model's sums beside the total. */
export type SegmentSums = MeterSums & {
	models: Record<string, MeterSums>
}

/** Adds one hour's per-model sums, keeping a model's dollars null once one of its hours is. */
function addModels(models: Record<string, MeterSums>, from: Record<string, MeterSums>): void {
	for (const [model, sum] of Object.entries(from)) {
		const entry = models[model] ?? { uncached: 0, processed: 0, usd: 0 }
		entry.uncached += sum.uncached
		entry.processed += sum.processed
		entry.usd = entry.usd === null || sum.usd === null ? null : entry.usd + sum.usd
		models[model] = entry
	}
}

/**
 * The three measures over the hours between two readings; a missing hour contributes zero. A
 * model's dollars are null if any hour holding that model was unpriced, even when the segment's
 * own dollars could be summed.
 */
export function sumsBetween(
	hours: ReadonlyMap<number, MeterHour>,
	from: string,
	to: string,
): SegmentSums {
	let uncached = 0
	let processed = 0
	let usd: number | null = 0
	const models: Record<string, MeterSums> = {}
	for (const hour of hoursBetween(from, to)) {
		const meterHour = hours.get(hour)
		if (meterHour === undefined) continue
		uncached += meterHour.uncached
		processed += meterHour.processed
		usd = usd === null || meterHour.usd === null ? null : usd + meterHour.usd
		addModels(models, meterHour.models)
	}
	return { uncached, processed, usd, models }
}

/** One pooled measure as the estimate reports it: whole tokens, or cents for dollars. */
export function measureOf(sum: number, points: number, segments: number, cents = false): Measure {
	const high = points - segments > 0 ? (sum / (points - segments)) * 100 : null
	const round = cents ? (value: number) => Math.round(value * 100) / 100 : Math.round
	return {
		value: round((sum / points) * 100),
		low: round((sum / (points + segments)) * 100),
		high: high === null ? null : round(high),
	}
}
