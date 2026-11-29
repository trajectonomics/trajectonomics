import { modelPriceOn, tokenCost } from "@trajectonomics/data-collector/price-catalog"
import { hourKey } from "./peaks-window"

/**
 * One plan's hourly token kinds per model, summed over machines and contributors. `tokens_total`
 * is the raw stored total, so it includes cache reads; the nullable kinds stay null when no row of
 * the group reported them, which keeps an unpriced hour visible to the estimate.
 */
export type MeterHourRow = {
	plan: string
	hour_utc: string
	model: string
	tokens_in: number | null
	tokens_out: number | null
	cache_read: number | null
	cache_write: number | null
	tokens_total: number
}

/** One set of token measures, with dollars null when a token kind has no list price. */
export type MeterSums = {
	uncached: number
	processed: number
	usd: number | null
}

/**
 * One plan hour's three measures and each model's share of them. `uncached` is what the peaks
 * count, `processed` counts cache reads in full, and `usd` prices every token kind at its model's
 * list price; an hour holding a model with no price cannot be priced, so its `usd` is null.
 */
export type MeterHour = MeterSums & {
	models: Record<string, MeterSums>
}

/**
 * Whether a usage row's model draws on the plan's sampled quota meter. Antigravity's sampler reads
 * only the Gemini quota buckets (`gemini-5h`, `gemini-weekly`), so third-party models billed under
 * its separate `3p-*` pool are left out of Antigravity's meter hours.
 */
function countsTowardPlanMeter(plan: string, model: string): boolean {
	if (plan !== "antigravity") return true
	const lower = model.toLowerCase()
	return lower.startsWith("gemini-") || lower === "unknown-gemini"
}

function rowCost(row: MeterHourRow): number | null {
	const price = modelPriceOn(row.model)
	if (price === null) return null
	return tokenCost(
		{
			tokensIn: row.tokens_in,
			tokensOut: row.tokens_out,
			cacheRead: row.cache_read,
			cacheWrite: row.cache_write,
		},
		price,
	)
}

/** Adds one row to a plan's hour and to the model inside it. */
function addRow(hours: Map<number, MeterHour>, row: MeterHourRow): void {
	const key = hourKey(row.hour_utc)
	const hour = hours.get(key) ?? { uncached: 0, processed: 0, usd: 0, models: {} }
	const cost = rowCost(row)
	const uncached = Math.max(0, row.tokens_total - (row.cache_read ?? 0))
	const model = hour.models[row.model] ?? { uncached: 0, processed: 0, usd: 0 }
	hours.set(key, {
		uncached: hour.uncached + uncached,
		processed: hour.processed + row.tokens_total,
		usd: hour.usd === null || cost === null ? null : hour.usd + cost,
		models: {
			...hour.models,
			[row.model]: {
				uncached: model.uncached + uncached,
				processed: model.processed + row.tokens_total,
				usd: model.usd === null || cost === null ? null : model.usd + cost,
			},
		},
	})
}

/**
 * Each plan's hours keyed by epoch hour. Summed per hour: a null `usd` makes the whole hour null,
 * because pricing only part of an hour would price a mix we never ran. Each model keeps its own
 * sums under the same filters, so a window can later say which models moved the meter.
 */
export function meterHoursByPlan(
	rows: readonly MeterHourRow[],
): Map<string, Map<number, MeterHour>> {
	const plans = new Map<string, Map<number, MeterHour>>()
	for (const row of rows) {
		if (!countsTowardPlanMeter(row.plan, row.model)) continue
		let hours = plans.get(row.plan)
		if (hours === undefined) {
			hours = new Map()
			plans.set(row.plan, hours)
		}
		addRow(hours, row)
	}
	return plans
}
