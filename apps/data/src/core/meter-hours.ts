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

/** One set of token measures; an unpriced row adds $0 and is remembered in `unpriced`. */
export type MeterSums = {
	uncached: number
	processed: number
	usd: number
	/** True when at least one row behind these sums had no list cost. */
	unpriced: boolean
}

/**
 * One plan hour's three measures and each model's share of them. `uncached` is what the peaks
 * count, `processed` counts cache reads in full, and `usd` prices every priced token kind at its
 * model's list price; a row with no cost adds $0 and marks the hour unpriced.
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

/** The trailing effort suffixes one usage id may carry; a tiered variant pools as `-tiered`. */
const EFFORT_SUFFIXES = ["-xhigh", "-high", "-medium", "-low", "-minimal"] as const
const TIERED_SUFFIXES = ["-tiered-high", "-tiered-medium", "-tiered-low"] as const

/**
 * The id a usage row pools under in the limits measures: without its provider prefix, with one
 * trailing effort suffix removed, and with a tiered variant reduced to `-tiered`. Effort variants
 * of one model therefore measure one window together; pricing still uses the row's original id.
 */
export function limitModelKey(model: string): string {
	const slash = model.lastIndexOf("/")
	const id = slash === -1 ? model : model.slice(slash + 1)
	for (const suffix of TIERED_SUFFIXES) {
		if (id.endsWith(suffix)) return `${id.slice(0, -suffix.length)}-tiered`
	}
	for (const suffix of EFFORT_SUFFIXES) {
		if (id.endsWith(suffix)) return id.slice(0, -suffix.length)
	}
	return id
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

function emptySums(): MeterSums {
	return { uncached: 0, processed: 0, usd: 0, unpriced: false }
}

/** Adds one row to a plan's hour and to the model inside it. */
function addRow(hours: Map<number, MeterHour>, row: MeterHourRow): void {
	const key = hourKey(row.hour_utc)
	const hour = hours.get(key) ?? { ...emptySums(), models: {} }
	const cost = rowCost(row)
	const uncached = Math.max(0, row.tokens_total - (row.cache_read ?? 0))
	const modelKey = limitModelKey(row.model)
	const model = hour.models[modelKey] ?? emptySums()
	hours.set(key, {
		uncached: hour.uncached + uncached,
		processed: hour.processed + row.tokens_total,
		usd: hour.usd + (cost ?? 0),
		unpriced: hour.unpriced || cost === null,
		models: {
			...hour.models,
			[modelKey]: {
				uncached: model.uncached + uncached,
				processed: model.processed + row.tokens_total,
				usd: model.usd + (cost ?? 0),
				unpriced: model.unpriced || cost === null,
			},
		},
	})
}

/**
 * Each plan's hours keyed by epoch hour. An unpriced row adds $0 and marks the hour and its model
 * unpriced, so the priced rows still carry a dollar figure. Each model keeps its own sums under the
 * same filters, so a window can later say which models moved the meter.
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
