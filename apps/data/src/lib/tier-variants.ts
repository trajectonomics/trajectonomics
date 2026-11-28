import type { PlanBar } from "./plan-bars"
import { planCatalog } from "./plan-catalog"
import { planKey } from "./plan-key"
import { rankBy } from "./rank"
import { catalogTier, multiplierOf } from "./tier-scale"
import type { PeakWindowKey } from "./types"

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

/** A measured bar's variants, one per other tier the vendor states a multiplier for. */
function variantsOf(bar: PlanBar, tokens: number, tier: string, window: PeakWindowKey): PlanBar[] {
	const catalog = planCatalog(bar.plan)
	if (catalog === null) return []
	const fromMultiplier = usableMultiplier(catalog, tier, window)
	if (fromMultiplier === null) return []
	const variants: PlanBar[] = []
	for (const option of catalog.tiers) {
		const multiplier = usableMultiplier(catalog, option.name, window)
		if (multiplier === null) continue
		const factor = multiplier / fromMultiplier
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
): void {
	if (bar.kind !== "estimate" && bar.kind !== "fallback") return
	if (bar.tokens === null || bar.tier === null) return
	for (const variant of variantsOf(bar, bar.tokens, bar.tier, window)) {
		if (keys.has(variant.key)) continue
		keys.add(variant.key)
		variants.push(variant)
	}
}

/**
 * Every bar plus a scaled variant for each other tier of its plan whose vendor states a multiplier
 * for the window. A variant multiplies the source bar's figure by the ratio of the two stated
 * multipliers, so it works in tokens, tokens with cache and API dollars alike: the same model mix
 * is priced at the same list prices.
 *
 * A bar on a plan with no catalogue, a collecting bar and a bar whose tier the catalogue does not
 * name pass through untouched. A tier we already have a bar for is never duplicated, and no bar is
 * ever scaled from one plan to another.
 */
export function tierBars(bars: readonly PlanBar[], window: PeakWindowKey): PlanBar[] {
	const keys = new Set(bars.map((bar) => bar.key))
	const variants: PlanBar[] = []
	for (const bar of bars) addVariants(bar, window, keys, variants)
	return rankBy([...bars, ...variants], (bar) => bar.tokens)
}
