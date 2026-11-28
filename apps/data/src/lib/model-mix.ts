import { modelKey, modelPriceOn, tokenCost } from "@trajectonomics/data-collector/price-catalog"
import type { CatalogTier, ModelLimit } from "@trajectonomics/data-collector/tier-catalog"
import type { TableRow } from "./table"

/** One row's share of each tier's allowance, or null when the row cannot be counted. */
function shares(
	row: TableRow,
	from: Readonly<Record<string, ModelLimit>>,
	to: Readonly<Record<string, ModelLimit>>,
): { from: number; to: number } | null {
	const key = modelKey(row.model)
	const fromLimit = from[key]?.usdMonth ?? 0
	const toLimit = to[key]?.usdMonth ?? 0
	if (fromLimit <= 0 || toLimit <= 0) return null
	const price = modelPriceOn(row.model)
	if (price === null) return null
	const cost = tokenCost(row, price)
	if (cost === null || cost <= 0) return null
	return { from: cost / fromLimit, to: cost / toLimit }
}

/**
 * The factor from one tier's allowance to another's over our own usage mix. Each model's API cost
 * over its monthly limit is the share of the tier's allowance the usage takes, so the ratio of the
 * shares' sums is how much more the target tier holds. Only a model both tiers state a limit for
 * and we price counts. Null when either tier states no per-model limit, or no row qualifies.
 */
export function mixFactor(
	rows: readonly TableRow[],
	from: CatalogTier,
	to: CatalogTier,
): number | null {
	const fromLimits = from.modelLimits
	const toLimits = to.modelLimits
	if (fromLimits === undefined || toLimits === undefined) return null
	let fromShare = 0
	let toShare = 0
	for (const row of rows) {
		const share = shares(row, fromLimits, toLimits)
		if (share === null) continue
		fromShare += share.from
		toShare += share.to
	}
	if (fromShare <= 0 || toShare <= 0) return null
	return fromShare / toShare
}
