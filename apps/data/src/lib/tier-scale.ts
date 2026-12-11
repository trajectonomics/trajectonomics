import type { CatalogTier, PlanCatalog } from "@trajectonomics/data-collector/tier-catalog"
import { mixFactor } from "./model-mix"
import type { TableRow } from "./table"
import type { TierCell } from "./tier-cells"
import type { MeasuredTier, PeakWindowKey } from "./types"

/** The catalogued tier with this name, or null when the catalogue does not state one. */
export function catalogTier(catalog: PlanCatalog, name: string | null): CatalogTier | null {
	if (name === null) return null
	return catalog.tiers.find((tier) => tier.name === name) ?? null
}

/** The multiplier a vendor states for a window; 30 days use the weekly one. */
export function multiplierOf(tier: CatalogTier, key: PeakWindowKey): number | null {
	return key === "fiveHours" ? tier.multiplier.fiveHours : tier.multiplier.week
}

function sourceMultiplier(
	entry: MeasuredTier,
	catalog: PlanCatalog,
	key: PeakWindowKey,
): number | null {
	const tier = catalogTier(catalog, entry.tier)
	return tier === null ? null : multiplierOf(tier, key)
}

/** Whether a mix can scale to `picked`: both tiers state a per-model limit for this entry. */
function mixCapable(entry: MeasuredTier, catalog: PlanCatalog, picked: CatalogTier): boolean {
	if (entry.tier === null || picked.modelLimits === undefined) return false
	return catalogTier(catalog, entry.tier)?.modelLimits !== undefined
}

/**
 * The measured tier an estimate scales from: the plan's current tier when it can scale to the
 * picked tier in this window, else the measured tier with the largest seven-day peak that can.
 */
export function sourceTier(
	current: string | null,
	measured: readonly MeasuredTier[],
	catalog: PlanCatalog,
	key: PeakWindowKey,
	picked?: CatalogTier,
): MeasuredTier | null {
	const usable = measured.filter(
		(entry) =>
			entry[key] !== null &&
			(sourceMultiplier(entry, catalog, key) !== null ||
				(picked !== undefined && mixCapable(entry, catalog, picked))),
	)
	const preferred = usable.find((entry) => entry.tier === current)
	if (preferred !== undefined) return preferred
	let best: MeasuredTier | null = null
	for (const entry of usable) {
		if (best === null || (entry.sevenDays?.tokens ?? -1) > (best.sevenDays?.tokens ?? -1)) {
			best = entry
		}
	}
	return best
}

/** The ratio from one tier to another: both stated multipliers, else our usage mix in `rows`. */
function scaledFactor(
	fromTier: CatalogTier,
	picked: CatalogTier,
	key: PeakWindowKey,
	rows: readonly TableRow[],
): number | null {
	const fromMultiplier = multiplierOf(fromTier, key)
	const multiplier = multiplierOf(picked, key)
	if (fromMultiplier !== null && fromMultiplier > 0 && multiplier !== null && multiplier > 0) {
		return multiplier / fromMultiplier
	}
	const mix = mixFactor(rows, fromTier, picked).factor
	return mix === null || mix <= 0 || mix === 1 ? null : mix
}

/**
 * One estimated cell. A measured figure is a lower bound on that tier's limit, and the vendor
 * states limit(picked) = limit(from) × ratio, so measured × ratio is a lower bound on the picked
 * tier's limit. Where no multiplier is stated, our usage mix in `rows` gives the ratio instead.
 */
export function estimateCell(
	picked: CatalogTier,
	current: string | null,
	measured: readonly MeasuredTier[],
	catalog: PlanCatalog,
	key: PeakWindowKey,
	rows: readonly TableRow[] = [],
): TierCell {
	const from = sourceTier(current, measured, catalog, key, picked)
	if (from === null || from.tier === null) return { kind: "not-stated" }
	const fromTier = catalogTier(catalog, from.tier)
	if (fromTier === null) return { kind: "not-stated" }
	const peak = from[key]
	if (peak === null) return { kind: "not-measured" }
	const factor = scaledFactor(fromTier, picked, key, rows)
	if (factor === null) return { kind: "not-stated" }
	return {
		kind: "estimated",
		tokens: Math.floor(peak.tokens * factor),
		factor,
		fromTier: from.tier,
	}
}

/** A measured tier's three cells, with a null peak kept as "not reported" in its window. */
export function measuredCells(entry: MeasuredTier): Record<PeakWindowKey, TierCell> {
	return {
		fiveHours: { kind: "measured", peak: entry.fiveHours },
		sevenDays: { kind: "measured", peak: entry.sevenDays },
		thirtyDays: { kind: "measured", peak: entry.thirtyDays },
	}
}
