import { hoursBetween } from "./limits-readings"
import type { MeterHour, MeterSums } from "./meter-hours"

/** One measure's 100% figure and the range its rounded meter readings allow. */
export type Measure = { value: number; low: number; high: number | null }

/** The three measures over a segment, with each model's sums beside the total. */
export type SegmentSums = MeterSums & {
	models: Record<string, MeterSums>
}

/** Adds one hour's per-model sums, pooling dollars and remembering any unpriced row. */
function addModels(models: Record<string, MeterSums>, from: Record<string, MeterSums>): void {
	for (const [model, sum] of Object.entries(from)) {
		const entry = models[model] ?? { uncached: 0, processed: 0, usd: 0, unpriced: false }
		entry.uncached += sum.uncached
		entry.processed += sum.processed
		entry.usd += sum.usd
		entry.unpriced = entry.unpriced || sum.unpriced
		models[model] = entry
	}
}

/**
 * The three measures over the hours between two readings; a missing hour contributes zero. An
 * unpriced row adds $0 and marks the sums unpriced, so priced rows still carry a dollar figure.
 */
export function sumsBetween(
	hours: ReadonlyMap<number, MeterHour>,
	from: string,
	to: string,
): SegmentSums {
	let uncached = 0
	let processed = 0
	let usd = 0
	let unpriced = false
	const models: Record<string, MeterSums> = {}
	for (const hour of hoursBetween(from, to)) {
		const meterHour = hours.get(hour)
		if (meterHour === undefined) continue
		uncached += meterHour.uncached
		processed += meterHour.processed
		usd += meterHour.usd
		unpriced = unpriced || meterHour.unpriced
		addModels(models, meterHour.models)
	}
	return { uncached, processed, usd, unpriced, models }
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
