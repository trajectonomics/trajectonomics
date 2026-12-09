import type { JsonObject, RecordState } from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import type { Ctx } from "../../store/context"
import { write } from "../../store/guard"
import { demote } from "./apply-attempt"
import { mainPlanOf } from "./apply-main"
import { passes } from "./apply-passes"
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

const BATCH = "sync_batch"

/** One try at the batch: its result, and the main-plan winner the passes refused, if one did. */
type Try = { result: ApplyResult; refused: string | null }

/**
 * One try at the batch in a savepoint of its own (cli ADR-0095 §4): the main plan, the demotions it
 * makes, then the passes. When the winner of the plan is refused, the try is rolled back, so the
 * stored main row it would have unmarked keeps its mark.
 */
function tryBatch(
	ctx: Ctx,
	spaceId: string,
	batch: readonly RecordState[],
	excluded: ReadonlySet<string>,
): Try {
	ctx.db.run(`SAVEPOINT ${BATCH}`)
	const plan = mainPlanOf(ctx.db, spaceId, batch, excluded)
	const result: ApplyResult = { written: [], applied: new Map(), review: new Map(), followUps: [] }
	demote(ctx, plan, result)
	passes(ctx, batch, plan, result)
	const refused = plan.winner !== null && result.review.has(plan.winner) ? plan.winner : null
	if (refused !== null) ctx.db.run(`ROLLBACK TO ${BATCH}`)
	ctx.db.run(`RELEASE ${BATCH}`)
	return { result, refused }
}

/**
 * The batch's result. A main-plan winner the passes refuse gives up its claim, and the batch is
 * tried again without it, so a refused scenario never unmarks the stored main plan. Each retry
 * leaves one more claim out, so the loop ends after at most as many tries as the batch has claims.
 */
function applyBatch(ctx: Ctx, spaceId: string, batch: readonly RecordState[]): ApplyResult {
	const excluded = new Set<string>()
	let tried = tryBatch(ctx, spaceId, batch, excluded)
	while (tried.refused !== null) {
		excluded.add(tried.refused)
		tried = tryBatch(ctx, spaceId, batch, excluded)
	}
	return tried.result
}

/**
 * Writes the records that changed, and the ones kept for review, into the ledger tables (cli
 * ADR-0095 §6). `spaceId` is the space those records came from, which the ledger's rows map to, and
 * the space whose stored rows the batch's checks read. `sync.*` records and types the ledger does not
 * map are never written. The batch is one write: a failure outside a record's own checks rolls the
 * whole batch back.
 */
export function applyRecords(
	ctx: Ctx,
	spaceId: string,
	records: readonly RecordState[],
): ApplyResult | AppError {
	const latest = new Map<string, RecordState>()
	for (const record of records) {
		if (isSyncType(record.type)) latest.set(keyOf(record.type, record.id), record)
	}
	return write(ctx.db, () => applyBatch(ctx, spaceId, [...latest.values()]))
}
