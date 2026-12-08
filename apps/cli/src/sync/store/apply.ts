import type { JsonObject, RecordState } from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import type { Ctx } from "../../store/context"
import { write } from "../../store/guard"
import { attempt, demote } from "./apply-attempt"
import { type MainPlan, mainPlanOf } from "./apply-main"
import { canonicalOrder } from "./apply-order"
import type { Edit } from "./local-edits"
import { isSyncType, keyOf } from "./mapping"

/**
 * What a batch did (cli ADR-0095 §6): the keys it wrote, the `applied` values each written record
 * now holds, the review codes of each record it kept, and the `main: false` edits a scenario that
 * lost the main plan still owes the record (ADR-0095 §4).
 */
export type ApplyResult = {
	written: string[]
	applied: Map<string, JsonObject>
	review: Map<string, string[]>
	followUps: Edit[]
}

/**
 * The batch in canonical order, in passes until a pass writes nothing. Whatever is left is kept for
 * review with the codes of its last refusal, and a later batch that carries it again retries it.
 */
function applyBatch(ctx: Ctx, batch: readonly RecordState[]): ApplyResult {
	const result: ApplyResult = { written: [], applied: new Map(), review: new Map(), followUps: [] }
	const plan: MainPlan = mainPlanOf(ctx.db, batch)
	demote(ctx, plan, result)
	let pending = canonicalOrder(batch)
	const reasons = new Map<string, string[]>()
	let progress = true
	while (progress && pending.length > 0) {
		progress = false
		const kept: RecordState[] = []
		for (const record of pending) {
			const key = keyOf(record.type, record.id)
			const outcome = attempt(ctx, record, plan)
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
	return result
}

/**
 * Writes the records that changed, and the ones kept for review, into the ledger tables (cli
 * ADR-0095 §6). `sync.*` records and types the ledger does not map are never written. The batch is
 * one write: a failure outside a record's own checks rolls the whole batch back.
 */
export function applyRecords(ctx: Ctx, records: readonly RecordState[]): ApplyResult | AppError {
	const latest = new Map<string, RecordState>()
	for (const record of records) {
		if (isSyncType(record.type)) latest.set(keyOf(record.type, record.id), record)
	}
	return write(ctx.db, () => applyBatch(ctx, [...latest.values()]))
}
