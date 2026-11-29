import type { PlanBar } from "./plan-bars"
import { rankBy } from "./rank"

/** Plans by their largest bar, and the bars of one plan largest first; no figure sorts last. */
export function rankPlanBars(bars: readonly PlanBar[]): PlanBar[] {
	const groups = new Map<string, PlanBar[]>()
	for (const bar of bars) {
		const group = groups.get(bar.plan) ?? []
		group.push(bar)
		groups.set(bar.plan, group)
	}
	const largest = new Map<string, number | null>()
	for (const [plan, group] of groups) {
		const figures = group.flatMap((bar) => (bar.tokens === null ? [] : [bar.tokens]))
		largest.set(plan, figures.length === 0 ? null : Math.max(...figures))
	}
	const plans = rankBy([...groups.keys()], (plan) => largest.get(plan) ?? null)
	return plans.flatMap((plan) => rankBy(groups.get(plan) ?? [], (bar) => bar.tokens))
}
