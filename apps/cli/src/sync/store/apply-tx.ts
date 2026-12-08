import type { Database } from "bun:sqlite"
import type { RecordState } from "@trajectonomics/sync-core"
import type { Ctx } from "../../store/context"
import { PERSONAL_ENTITY_ID } from "../../store/ids"
import { canonicalDimensions } from "../../store/tx-content"
import { checkDeleted, checkExternalRef, checkLaterBalances, checkLive } from "./apply-tx-checks"
import {
	type AccountIndexCache,
	type LocalRecord,
	localRowOf,
	rowOf,
	TRANSACTION,
	type TxParts,
} from "./mapping"
import { refuse } from "./refusal"

/** Writes the row and replaces its postings, keeping the record's version and timestamps (ADR-0095 §6). */
function writeTransaction(db: Database, { tx, postings }: TxParts): void {
	db.run(
		`INSERT INTO tx (id, entity_id, date, memo, linked_to, external_ref, correction_kind, version,
		created_at, updated_at, deleted_at)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
		ON CONFLICT (id) DO UPDATE SET entity_id = excluded.entity_id, date = excluded.date,
		memo = excluded.memo, linked_to = excluded.linked_to, external_ref = excluded.external_ref,
		correction_kind = excluded.correction_kind, version = excluded.version,
		created_at = excluded.created_at, updated_at = excluded.updated_at,
		deleted_at = excluded.deleted_at`,
		[
			tx.id,
			tx.entityId,
			tx.date,
			tx.memo,
			tx.linkedTo,
			tx.externalRef,
			tx.correctionKind,
			tx.version,
			tx.createdAt,
			tx.updatedAt,
			tx.deletedAt,
		],
	)
	db.run("DELETE FROM posting WHERE tx_id = ?1", [tx.id])
	for (const posting of postings) {
		db.run(
			`INSERT INTO posting (tx_id, ordinal, account_id, amount, currency, dimensions)
			VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
			[
				posting.txId,
				posting.ordinal,
				posting.accountId,
				posting.amount,
				posting.currency,
				canonicalDimensions(posting.dimensions ?? undefined),
			],
		)
	}
}

/**
 * Writes one synced transaction, live or tombstoned. A live one is updated in place when its row
 * exists, so an amended transaction keeps its id (ADR-0095 §7), and its values are read back.
 */
export function applyTransaction(
	ctx: Ctx,
	record: RecordState,
	accounts: AccountIndexCache,
): LocalRecord {
	const parts = rowOf(TRANSACTION, record)
	if (parts.tx.entityId !== PERSONAL_ENTITY_ID) refuse("other-entity")
	const live = parts.tx.deletedAt === null
	if (live) checkLive(ctx, parts)
	else checkDeleted(ctx, parts)
	checkExternalRef(ctx, parts.tx)
	writeTransaction(ctx.db, parts)
	if (live) checkLaterBalances(ctx, parts)
	return localRowOf(ctx.db, TRANSACTION, parts.tx.id, accounts)
}
