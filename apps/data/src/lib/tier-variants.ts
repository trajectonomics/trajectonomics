import { rankPlanBars } from "./bar-ranking"
import type { PlanBar } from "./plan-bars"
import { planCatalog } from "./plan-catalog"
import { planKey } from "./plan-key"
import { type TableRow, usageTable } from "./table"
import { factorTo, usableMultiplier } from "./tier-factor"
import { catalogTier } from "./tier-scale"
import type { PeakWindowKey, UsageRow } from "./types"

function buildVariant(
	bar: PlanBar,
	tierName: string,
	tokens: number,
	fromTier: string,
	factor: number,
	mixScaled: boolean,
): PlanBar {
	const tierKey = planKey(bar.plan, tierName)
	return {
		...bar,
		covered: false,
		key: bar.model === null ? tierKey : `${tierKey}@${bar.model}`,
		tier: tierName,
		tokens: tokens * factor,
		low: bar.low === null ? null : bar.low * factor,
		high: bar.high === null ? null : bar.high * factor,
		derived: true,
		scaledFrom: fromTier,
		factor,
		mixScaled,
		collecting: null,
	}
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
	const from = catalog === null ? null : catalogTier(catalog, tier)
	if (catalog === null || from === null) return []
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
		// A per-model bar scales by vendor-stated multipliers only, never by a usage-mix ratio.
		if (scaled === null || (bar.model !== null && scaled.mixScaled)) continue
		variants.push(buildVariant(bar, option.name, tokens, tier, scaled.factor, scaled.mixScaled))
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
 * one plan to another. A per-model bar scales only by a multiplier the vendor states; a usage-mix
 * ratio would claim a measurement we did not make. A variant keeps the source bar's `rough` and
 * `points`, so a barely-used bar stays flagged when scaled.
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
	return rankPlanBars([...bars, ...variants])
}
