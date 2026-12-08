import type { PlanDetail, PlanSource } from "../plan"
import { type BillingDb, rowOf } from "./db"
import { accountFacts } from "./facts"
import { dayOf, deletionAllowed } from "./gates"
import { coveredNow, type LapseRow, statusFor } from "./rules"
import type { BillingSettings } from "./settings"
import { lapseAccount } from "./writes"

/** How long one answer is kept, per isolate (relay ADR 0002, decision 9). */
export const PLAN_CACHE_MS = 60_000

const cache = new Map<string, { readonly at: number; readonly detail: PlanDetail }>()

/** Forgets every cached answer. Tests use it; a Worker never needs to. */
export function resetPlanCache(): void {
	cache.clear()
}

/**
 * The plan source over D1. An answer is kept for a minute per isolate. A read that fails throws, and the caller
 * decides: a call fails over to `503`, and maintenance skips its run.
 */
export function polarPlan(
	db: BillingDb,
	settings: BillingSettings,
	maxSpaceBytes: number,
	cached = true,
): PlanSource {
	return {
		async statusOf(accountId, now) {
			const hit = cache.get(accountId)
			if (cached && hit !== undefined && now >= hit.at && now - hit.at < PLAN_CACHE_MS) {
				return hit.detail
			}
			const facts = await accountFacts(db, accountId)
			const detail = statusFor(facts, accountId, now, {
				paidFrom: settings.paidFrom,
				maxSpaceBytes,
			})
			cache.set(accountId, { at: now, detail })
			return detail
		},
	}
}

/** The lapse of an owner, as the space's maintenance reads it. */
export type LapseGate = {
	/**
	 * Records the lapse of an uncovered owner (from the paid start, for a beta space that never paid), then answers
	 * whether the space may be deleted now. `false` before the paid start. Reads D1 fresh, and throws when it can't.
	 */
	refresh(owner: string, now: number): Promise<boolean>
}

export function lapseGate(db: BillingDb, settings: BillingSettings): LapseGate {
	return {
		async refresh(owner, now) {
			const paidFrom = settings.paidFrom
			if (paidFrom === undefined || now < paidFrom) return false
			const facts = await accountFacts(db, owner)
			const covered = coveredNow(facts, owner, now, paidFrom)
			if (!covered && facts.lapse === undefined) {
				await db.batch([lapseAccount(db, owner, paidFrom)])
			}
			const lapse: LapseRow | undefined =
				facts.lapse ??
				(covered ? undefined : { lapsedAt: paidFrom, emailDay0At: null, emailDay23At: null })
			const last = await rowOf<{ day: string }>(db, "SELECT day FROM reconciles WHERE key = 'last'")
			return deletionAllowed({
				lapse,
				lastReconcileDay: last?.day,
				today: dayOf(now),
				covered,
				now,
			})
		},
	}
}
