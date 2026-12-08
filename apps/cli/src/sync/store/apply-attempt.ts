import { SQLiteError } from "bun:sqlite"
import { LedgerValidationError } from "@trajectonomics/core/ledger"
import type { RecordState } from "@trajectonomics/sync-core"
import type { Ctx } from "../../store/context"
import { fromLedgerError } from "../../store/ledger-errors"
import type { ApplyResult } from "./apply"
import { applyAccount } from "./apply-account"
import { applyEntity } from "./apply-entity"
import { lostMainPlan, type MainPlan } from "./apply-main"
import { applyScenario } from "./apply-scenario"
import { applyTransaction } from "./apply-tx"
import type { Edit } from "./local-edits"
import {
	ACCOUNT,
	type AccountIndexCache,
	ENTITY,
	keyOf,
	type LocalRecord,
	localRowOf,
	SCENARIO,
	TRANSACTION,
} from "./mapping"
import { Refusal } from "./refusal"

/** What one record's attempt came to: written with its values, or kept with its review codes. */
export type Outcome =
	| { ok: true; local: LocalRecord; followUps: Edit[] }
	| { ok: false; codes: string[] }

const POINT = "sync_record"

/** Maps what a failed record raised to its review codes; anything else is a bug and is rethrown. */
function codesOf(error: unknown): string[] {
	if (error instanceof Refusal) return [...error.codes]
	if (error instanceof LedgerValidationError) return [fromLedgerError(error).body.code]
	if (error instanceof SQLiteError && (error.code ?? "").startsWith("SQLITE_CONSTRAINT")) {
		return ["constraint"]
	}
	throw error
}

function applyOne(
	ctx: Ctx,
	record: RecordState,
	plan: MainPlan,
	accounts: AccountIndexCache,
): LocalRecord {
	if (record.type === ENTITY) return applyEntity(ctx, record)
	if (record.type === ACCOUNT) return applyAccount(ctx, record)
	if (record.type === TRANSACTION) return applyTransaction(ctx, record, accounts)
	return applyScenario(ctx, record, plan)
}

/** The `main: false` edit a scenario that lost the main plan owes its record (ADR-0095 §4). */
export function followUpOf(local: LocalRecord): Edit {
	return { type: local.type, id: local.id, field: "main", value: false, atMs: local.updatedAtMs }
}

/**
 * One record, inside a savepoint: it is written whole or not at all, so a refusal leaves the ledger
 * as the record found it and the batch goes on. A written account can change the shape of the
 * transactions that post to it, so the batch's account index is dropped after one (ADR-0095 §6).
 */
export function attempt(
	ctx: Ctx,
	record: RecordState,
	plan: MainPlan,
	accounts: AccountIndexCache,
): Outcome {
	ctx.db.run(`SAVEPOINT ${POINT}`)
	try {
		const local = applyOne(ctx, record, plan, accounts)
		ctx.db.run(`RELEASE ${POINT}`)
		if (record.type === ACCOUNT) accounts.reset()
		const followUps = lostMainPlan(record, plan) ? [followUpOf(local)] : []
		return { ok: true, local, followUps }
	} catch (error) {
		ctx.db.run(`ROLLBACK TO ${POINT}`)
		ctx.db.run(`RELEASE ${POINT}`)
		return { ok: false, codes: codesOf(error) }
	}
}

/**
 * Unmarks every stored main row the plan demotes. The batch did not carry those rows, so the
 * unmarking is recorded as the row's own change, with its `main: false` edit for the engine.
 */
export function demote(ctx: Ctx, plan: MainPlan, result: ApplyResult): void {
	for (const id of plan.demoted) {
		ctx.db.run("UPDATE scenario SET main = 0 WHERE id = ?1", [id])
		const local = localRowOf(ctx.db, SCENARIO, id)
		const key = keyOf(SCENARIO, id)
		result.written.push(key)
		result.applied.set(key, local.values)
		result.followUps.push(followUpOf(local))
	}
}
