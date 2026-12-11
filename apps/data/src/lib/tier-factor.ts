import type { CatalogTier } from "@trajectonomics/data-collector/tier-catalog"
import { mixFactor } from "./model-mix"
import type { planCatalog } from "./plan-catalog"
import type { TableRow } from "./table"
import { catalogTier, multiplierOf } from "./tier-scale"
import type { PeakWindowKey } from "./types"

/** One tier's stated multiplier, or null when the vendor states none or a useless one. */
export function usableMultiplier(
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
export function factorTo(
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
	if (mix.factor === null || mix.factor <= 0 || mix.factor === 1) return null
	return { factor: mix.factor, mixScaled: true }
}
