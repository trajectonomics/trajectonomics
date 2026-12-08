import type { Database } from "bun:sqlite"
import type { RecordState } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { ACCOUNT_COLUMNS } from "../../store/columns"
import type { Ctx } from "../../store/context"
import { PERSONAL_ENTITY_ID } from "../../store/ids"
import { readLedger } from "../../store/ledger"
import type { AccountRow } from "../../store/rows"
import { checkLive, checkTombstone } from "./apply-account-checks"
import { ACCOUNT, type LocalRecord, localRowOf, rowOf } from "./mapping"
import { optionalText } from "./record-fields"
import { refuse, refuseWith } from "./refusal"

function accountById(db: Database, id: string): AccountRow | null {
	return db
		.query<AccountRow, [string]>(`SELECT ${ACCOUNT_COLUMNS} FROM account WHERE id = ?1`)
		.get(id)
}

/** Writes the row, keeping the record's own version and timestamps (ADR-0095 §6). */
function writeAccount(db: Database, row: AccountRow): void {
	db.run(
		`INSERT INTO account (id, entity_id, name, type, currency, parent_id, archived_at, version,
		created_at, updated_at, deleted_at)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
		ON CONFLICT (id) DO UPDATE SET entity_id = excluded.entity_id, name = excluded.name,
		type = excluded.type, currency = excluded.currency, parent_id = excluded.parent_id,
		archived_at = excluded.archived_at, version = excluded.version,
		created_at = excluded.created_at, updated_at = excluded.updated_at,
		deleted_at = excluded.deleted_at`,
		[
			row.id,
			row.entityId,
			row.name,
			row.type,
			row.currency,
			row.parentId,
			row.archivedAt,
			row.version,
			row.createdAt,
			row.updatedAt,
			row.deletedAt,
		],
	)
}

/**
 * Writes one synced account. A change of its type, currency or parent can leave a transaction that
 * posts to it unreadable, so the ledger is read again after the write, and a failure refuses it.
 */
export function applyAccount(ctx: Ctx, record: RecordState): LocalRecord {
	const row = rowOf(ACCOUNT, record)
	if (row.entityId !== PERSONAL_ENTITY_ID) refuse("other-entity")
	if (optionalText(record, "merged_into") !== null) refuse("merged-account")
	const before = accountById(ctx.db, row.id)
	if (row.deletedAt === null) checkLive(ctx, row, before)
	else checkTombstone(ctx.db, row.id)
	writeAccount(ctx.db, row)
	const reshaped =
		before !== null &&
		row.deletedAt === null &&
		(before.type !== row.type ||
			before.currency !== row.currency ||
			before.parentId !== row.parentId)
	if (reshaped) {
		const ledger = readLedger(ctx)
		if (isAppError(ledger)) refuseWith(ledger)
	}
	return localRowOf(ctx.db, ACCOUNT, row.id)
}
