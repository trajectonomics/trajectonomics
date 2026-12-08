import type { PlanPort } from "../core/index"

/** A plan status with the lapse's start, which the pause clock needs (relay ADR 0002, decision 8). */
export type PlanDetail = {
	readonly covered: boolean
	readonly sizeCap: number | null
	readonly lapsedAt: number | null
}

/** Reads an account's plan. Asynchronous, because a hosted plan lives in another store. */
export interface PlanSource {
	statusOf(accountId: string, now: number): Promise<PlanDetail>
}

/** This PR's only source: every account is covered, with the size cap the config sets (relay ADR 0002, decision 9 comes later). */
export function freePlan(sizeCap: number): PlanSource {
	return { statusOf: async () => ({ covered: true, sizeCap, lapsedAt: null }) }
}

/** Reads the plans of the given accounts before a call, so the core can read them synchronously. */
export async function resolvePlans(
	source: PlanSource,
	accountIds: readonly string[],
	now: number,
): Promise<Map<string, PlanDetail>> {
	const ids = [...new Set(accountIds)]
	const details = await Promise.all(ids.map((id) => source.statusOf(id, now)))
	return new Map(ids.map((id, index) => [id, details[index] as PlanDetail]))
}

/** A synchronous plan port over statuses already read. An account that was not read is a bug in the caller, so it throws. */
export function resolvedPlan(statuses: ReadonlyMap<string, PlanDetail>): PlanPort {
	return {
		statusOf(accountId) {
			const status = statuses.get(accountId)
			if (status === undefined) throw new Error(`the plan of ${accountId} was not resolved`)
			return { covered: status.covered, sizeCap: status.sizeCap }
		},
	}
}

/**
 * The plan port a call runs with. An account the call did not read (a `transfer` landed between the read and the
 * transaction) is not covered for this call: it never throws, so the call answers as a lapsed plan does.
 */
export function resolvedOrUncovered(statuses: ReadonlyMap<string, PlanDetail>): PlanPort {
	return {
		statusOf(accountId) {
			const status = statuses.get(accountId)
			return status === undefined
				? { covered: false, sizeCap: null }
				: { covered: status.covered, sizeCap: status.sizeCap }
		},
	}
}
