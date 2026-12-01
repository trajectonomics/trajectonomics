/** Usage relative to the plan's base tier, per window; null = the vendor states none. */
export type TierMultiplier = {
	fiveHours: number | null
	week: number | null
}

/** A dated public source: the page, the day it was read, and the sentence it states. */
export type TierSource = {
	url: string
	read: string
	quote: string
}

/** One model's monthly USD allowance on a tier, and the row of the page that states it. */
export type ModelLimit = {
	usdMonth: number
	source: TierSource
}

/** One tier with the multiplier its vendor states and the page that states it. */
export type CatalogTier = {
	name: string
	multiplier: TierMultiplier
	source: TierSource | null
	/**
	 * The monthly USD allowance each model carries on this tier, keyed by the model id usage rows
	 * carry. A vendor that states one dollar limit per model instead of one multiplier states it
	 * here; a free model is unlimited and is never in it.
	 */
	modelLimits?: Readonly<Record<string, ModelLimit>>
}

/** One plan's catalogue: its base tier and every tier above it, in vendor order. */
export type PlanCatalog = {
	base: string
	tiers: readonly CatalogTier[]
}

/** The day every multiplier in this catalogue was read from its vendor's page. */
export const READ = "2026-11-27"

/** One catalogued tier, read on `read` from the page whose sentence states its multiplier. */
export function tier(
	name: string,
	fiveHours: number | null,
	week: number | null,
	url: string,
	quote: string,
	read: string = READ,
): CatalogTier {
	return { name, multiplier: { fiveHours, week }, source: { url, read, quote } }
}

/** One model's monthly USD allowance, read on `read` from the row of the page that states it. */
export function modelLimit(usdMonth: number, url: string, quote: string, read: string): ModelLimit {
	return { usdMonth, source: { url, read, quote } }
}
