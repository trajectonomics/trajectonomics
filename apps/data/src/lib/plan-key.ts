import type { PlanBar } from "./plan-bars"

/**
 * A bar's or dot's identity: the plan on its measured tier, or a scaled tier of it. The plan alone
 * names a bar on a plan the tier catalogue does not know.
 */
export function planKey(plan: string, tier: string | null): string {
	return tier === null ? plan : `${plan}:${tier}`
}

/**
 * The key a bar answers to in the selector. A per-model bar has its own drawing key, but it is
 * shown and hidden with the plan tier it belongs to, never on its own.
 */
export function barSelectionKey(bar: PlanBar): string {
	return bar.model === null ? bar.key : planKey(bar.plan, bar.tier)
}
