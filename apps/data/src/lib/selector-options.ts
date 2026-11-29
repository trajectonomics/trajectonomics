import type { PlanBar } from "./plan-bars"
import { planCatalog } from "./plan-catalog"
import { barSelectionKey } from "./plan-key"

/** One tier a plan shows in the selector. */
export type SelectorOption = {
	key: string
	tier: string | null
	/** The tier is scaled from a measured one, so the chart marks it estimated. */
	scaled: boolean
}

/** One plan's tiers in the selector, in the order the chips are drawn. */
export type SelectorGroup = {
	plan: string
	planName: string
	options: SelectorOption[]
}

/**
 * One group per plan in first-seen order: its measured tier first, then scaled tiers by catalogue.
 * A plan's model bars share the tier's chip, so they never add an option of their own.
 */
export function selectorOptions(bars: readonly PlanBar[]): SelectorGroup[] {
	const groups = new Map<
		string,
		{ planName: string; measured: SelectorOption[]; scaled: SelectorOption[] }
	>()
	const seen = new Set<string>()
	for (const bar of bars) {
		let group = groups.get(bar.plan)
		if (group === undefined) {
			group = { planName: bar.planName, measured: [], scaled: [] }
			groups.set(bar.plan, group)
		}
		const key = barSelectionKey(bar)
		if (seen.has(key)) continue
		seen.add(key)
		const option = { key, tier: bar.tier, scaled: bar.scaledFrom !== null }
		if (bar.scaledFrom === null) group.measured.push(option)
		else group.scaled.push(option)
	}
	return [...groups.entries()].map(([plan, group]) => ({
		plan,
		planName: group.planName,
		options: [...group.measured, ...inCatalogOrder(plan, group.scaled)],
	}))
}

function inCatalogOrder(plan: string, options: readonly SelectorOption[]): SelectorOption[] {
	const catalog = planCatalog(plan)
	if (catalog === null) return [...options]
	const order = new Map(catalog.tiers.map((tier, index) => [tier.name, index]))
	const rank = (option: SelectorOption): number =>
		option.tier === null ? catalog.tiers.length : (order.get(option.tier) ?? catalog.tiers.length)
	return [...options].sort((left, right) => rank(left) - rank(right))
}
