import type { CatalogTier } from "@trajectonomics/data-collector/tier-catalog"
import { mixFactor } from "./model-mix"
import type { PlanBar } from "./plan-bars"
import { planCatalog } from "./plan-catalog"
import { planKey } from "./plan-key"
import { rankBy } from "./rank"
import { type TableRow, usageTable } from "./table"
import { catalogTier, multiplierOf } from "./tier-scale"
import type { PeakWindowKey, UsageRow } from "./types"

/** One tier's stated multiplier, or null when the vendor states none or a useless one. */
function usableMultiplier(
	catalog: ReturnType<typeof planCatalog>,
	tier: string | null,
	window: PeakWindowKey,
): number | null {
	if (catalog === null || tier === null) return null
	const entry = catalogTier(catalog, tier)
	if (entry === null) return null
	const multiplier = multiplierOf(entry, window)
	return multiplier === null || multiplier <= 0 ? null : multiplier
}

/** The ratio from a measured tier to one option: both stated multipliers, else our usage mix. */
function factorTo(
	from: CatalogTier,
	option: CatalogTier,
	fromMultiplier: number | null,
	multiplier: number | null,
	rows: readonly TableRow[],
): { factor: number; mixScaled: boolean } | null {
	if (fromMultiplier !== null && multiplier !== null) {
		return { factor: multiplier / fromMultiplier, mixScaled: false }
	}
	const mix = mixFactor(rows, from, option)
	if (mix === null || mix <= 0 || mix === 1) return null
	return { factor: mix, mixScaled: true }
}

/** A measured bar's variants, one per other tier the vendor states a multiplier or limits for. */
function variantsOf(
	bar: PlanBar,
	tokens: number,
	table: readonly TableRow[],
	tier: string,
	window: PeakWindowKey,
): PlanBar[] {
	const catalog = planCatalog(bar.plan)
	if (catalog === null) return []
	const from = catalogTier(catalog, tier)
	if (from === null) return []
	const fromMultiplier = usableMultiplier(catalog, tier, window)
	const rows = table.filter((row) => row.plan === bar.plan)
	const variants: PlanBar[] = []
	for (const option of catalog.tiers) {
		const scaled = factorTo(
			from,
			option,
			fromMultiplier,
			usableMultiplier(catalog, option.name, window),
			rows,
		)
		if (scaled === null) continue
		const { factor } = scaled
		variants.push({
			...bar,
			key: planKey(bar.plan, option.name),
			tier: option.name,
			tokens: tokens * factor,
			low: bar.low === null ? null : bar.low * factor,
			high: bar.high === null ? null : bar.high * factor,
			derived: true,
			scaledFrom: tier,
			factor,
			mixScaled: scaled.mixScaled,
			collecting: null,
		})
	}
	return variants
}

/** Adds one bar's unseen variants to the list. */
function addVariants(
	bar: PlanBar,
	window: PeakWindowKey,
	keys: Set<string>,
	variants: PlanBar[],
	table: readonly TableRow[],
): void {
	if (bar.kind !== "estimate" && bar.kind !== "fallback") return
	if (bar.tokens === null || bar.tier === null) return
	for (const variant of variantsOf(bar, bar.tokens, table, bar.tier, window)) {
		if (keys.has(variant.key)) continue
		keys.add(variant.key)
		variants.push(variant)
	}
}

/**
 * Every bar plus a scaled variant for each other tier of its plan whose vendor states a multiplier
 * for the window, or a monthly limit per model. A variant multiplies the source bar's figure by
 * the ratio of the two tiers: the stated multipliers when both are usable, else the share of each
 * tier's per-model allowance our own usage mix takes, which `rows` carries. A bar on a plan with
 * no catalogue, a collecting bar and a bar whose tier the catalogue does not name pass through
 * untouched. A tier we already have a bar for is never duplicated, and no bar is ever scaled from
 * one plan to another.
 */
export function tierBars(
	bars: readonly PlanBar[],
	window: PeakWindowKey,
	rows: readonly UsageRow[] = [],
): PlanBar[] {
	const keys = new Set(bars.map((bar) => bar.key))
	const table = usageTable(rows)
	const variants: PlanBar[] = []
	for (const bar of bars) addVariants(bar, window, keys, variants, table)
	return rankBy([...bars, ...variants], (bar) => bar.tokens)
}
