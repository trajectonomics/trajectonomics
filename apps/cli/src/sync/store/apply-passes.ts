import type { RecordState } from "@trajectonomics/sync-core"
import type { Ctx } from "../../store/context"
import type { ApplyResult } from "./apply"
import { attempt } from "./apply-attempt"
import type { MainPlan } from "./apply-main"
import { canonicalOrder } from "./apply-order"
import { accountIndexCache, keyOf } from "./mapping"

/**
 * The batch in canonical order, in passes until a pass writes nothing. Whatever is left is kept for
 * review with the codes of its last refusal, and a later batch that carries it again retries it.
 * The passes share one account index, which each account write drops (see `attempt`).
 */
export function passes(
	ctx: Ctx,
	batch: readonly RecordState[],
	plan: MainPlan,
	result: ApplyResult,
): void {
	const accounts = accountIndexCache(ctx.db)
	let pending = canonicalOrder(batch)
	const reasons = new Map<string, string[]>()
	let progress = true
	while (progress && pending.length > 0) {
		progress = false
		const kept: RecordState[] = []
		for (const record of pending) {
			const key = keyOf(record.type, record.id)
			const outcome = attempt(ctx, record, plan, accounts)
			if (outcome.ok) {
				result.written.push(key)
				result.applied.set(key, outcome.local.values)
				result.followUps.push(...outcome.followUps)
				reasons.delete(key)
				progress = true
			} else {
				reasons.set(key, outcome.codes)
				kept.push(record)
			}
		}
		pending = kept
	}
	for (const record of pending) {
		const key = keyOf(record.type, record.id)
		result.review.set(key, reasons.get(key) ?? [])
	}
}
