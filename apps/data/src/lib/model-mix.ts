import { modelKey, modelPriceOn, tokenCost } from "@trajectonomics/data-collector/price-catalog"
import type { CatalogTier, ModelLimit } from "@trajectonomics/data-collector/tier-catalog"
import type { TableRow } from "./table"

/**
 * The factor from one tier's allowance to another's over our own usage mix, and how many rows it
 * had to leave out for want of a usable split. A dropped row is one both tiers limit and we price,
 * but whose token cost cannot be worked out, for example a daily-export row with no in/out split.
 */
export type MixFactor = { factor: number | null; droppedRows: number }

type Share =
	| { kind: "counted"; from: number; to: number }
	| { kind: "dropped" }
	| { kind: "ignored" }

/** One row's share of each tier's allowance, if it counts; dropped when it has no usable cost. */
function shares(
	row: TableRow,
	from: Readonly<Record<string, ModelLimit>>,
	to: Readonly<Record<string, ModelLimit>>,
): Share {
	const key = modelKey(row.model)
	const fromLimit = Object.hasOwn(from, key) ? (from[key]?.usdMonth ?? 0) : 0
	const toLimit = Object.hasOwn(to, key) ? (to[key]?.usdMonth ?? 0) : 0
	if (fromLimit <= 0 || toLimit <= 0) return { kind: "ignored" }
	const price = modelPriceOn(row.model)
	if (price === null) return { kind: "ignored" }
	const cost = tokenCost(row, price)
	if (cost === null || cost <= 0) return { kind: "dropped" }
	return { kind: "counted", from: cost / fromLimit, to: cost / toLimit }
}

/**
 * The factor from one tier's allowance to another's over our own usage mix. Each model's API cost
 * over its monthly limit is the share of the tier's allowance the usage takes, so the ratio of the
 * shares' sums is how much more the target tier holds. Only a model both tiers state a limit for
 * and we price counts. The factor is null when either tier states no per-model limit, or no row
 * qualifies; `droppedRows` still counts the rows left out for want of a split.
 */
export function mixFactor(
	rows: readonly TableRow[],
	from: CatalogTier,
	to: CatalogTier,
): MixFactor {
	const fromLimits = from.modelLimits
	const toLimits = to.modelLimits
	if (fromLimits === undefined || toLimits === undefined) return { factor: null, droppedRows: 0 }
	let fromShare = 0
	let toShare = 0
	let droppedRows = 0
	for (const row of rows) {
		const share = shares(row, fromLimits, toLimits)
		if (share.kind === "dropped") {
			droppedRows++
			continue
		}
		if (share.kind !== "counted") continue
		fromShare += share.from
		toShare += share.to
	}
	const factor = fromShare <= 0 || toShare <= 0 ? null : fromShare / toShare
	return { factor, droppedRows }
}
