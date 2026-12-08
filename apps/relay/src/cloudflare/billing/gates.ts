import type { LapseRow } from "./rules"

export const DAY_MS = 86_400_000

/** The UTC day, `YYYY-MM-DD`. */
export const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/**
 * Whether a lapsed space may be deleted now. Every gate must pass: the owner is uncovered, the last reconcile ran
 * today, the lapse is 30 days old, and the second notice went out at least 7 days ago. No emergency flow exists
 * yet, so nothing else holds the deletion back (#1358 adds one).
 */
export function deletionAllowed(input: {
	readonly lapse: LapseRow | undefined
	readonly lastReconcileDay: string | undefined
	readonly today: string
	readonly covered: boolean
	readonly now: number
}): boolean {
	const { lapse } = input
	return (
		!input.covered &&
		lapse !== undefined &&
		input.lastReconcileDay === input.today &&
		input.now - lapse.lapsedAt >= 30 * DAY_MS &&
		lapse.emailDay0At !== null &&
		lapse.emailDay23At !== null &&
		lapse.emailDay23At <= input.now - 7 * DAY_MS
	)
}
