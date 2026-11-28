/**
 * A bar's or dot's identity: the plan on its measured tier, or a scaled tier of it. The plan alone
 * names a bar on a plan the tier catalogue does not know.
 */
export function planKey(plan: string, tier: string | null): string {
	return tier === null ? plan : `${plan}:${tier}`
}
