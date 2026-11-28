import { plans } from "@trajectonomics/data-collector/plans"

const ORDER = new Map(plans.map((plan, index) => [plan.id as string, index]))

/** The plan table's display name for an id, or the id itself when the table has no entry. */
export function planName(plan: string): string {
	return plans.find((entry) => entry.id === plan)?.name ?? plan
}

/** The plan table's order, so every list puts plans in the same sequence. */
export function planRank(plan: string): number {
	return ORDER.get(plan) ?? plans.length
}

/** Orders two entries by the plan table, then by plan id for plans the table does not name. */
export function comparePlans(a: { plan: string }, b: { plan: string }): number {
	return planRank(a.plan) - planRank(b.plan) || a.plan.localeCompare(b.plan)
}

/**
 * A plan's display name with a tier: "Claude Max". A tier that opens with the name's last word
 * drops that word, so "OpenCode Go" with "Go Plus" reads "OpenCode Go Plus", never "Go Go Plus".
 */
export function planTierName(name: string, tier: string | null): string {
	if (tier === null) return name
	const words = tier.split(" ")
	if (words[0] !== name.split(" ").pop()) return `${name} ${tier}`
	const rest = words.slice(1).join(" ")
	return rest === "" ? name : `${name} ${rest}`
}
