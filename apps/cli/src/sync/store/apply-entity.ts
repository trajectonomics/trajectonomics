import type { RecordState } from "@trajectonomics/sync-core"
import type { Ctx } from "../../store/context"
import { PERSONAL_ENTITY_ID } from "../../store/ids"
import { ENTITY, type LocalRecord, localRowOf, rowOf } from "./mapping"
import { refuse } from "./refusal"

/**
 * Writes the personal entity's row. Only the personal entity is held (the Store reads one entity),
 * so another entity's record is kept for review, and a tombstone of the personal entity is refused:
 * the ledger keeps its own rows (cli ADR-0095 §6).
 */
export function applyEntity(ctx: Ctx, record: RecordState): LocalRecord {
	const row = rowOf(ENTITY, record)
	if (row.id !== PERSONAL_ENTITY_ID) refuse("other-entity")
	if (row.deletedAt !== null) refuse("entity-deleted")
	ctx.db.run(
		`INSERT INTO entity (id, name, version, created_at, updated_at, deleted_at)
		VALUES (?1, ?2, ?3, ?4, ?5, NULL)
		ON CONFLICT (id) DO UPDATE SET name = excluded.name, version = excluded.version,
		created_at = excluded.created_at, updated_at = excluded.updated_at, deleted_at = NULL`,
		[row.id, row.name, row.version, row.createdAt, row.updatedAt],
	)
	return localRowOf(ctx.db, ENTITY, row.id)
}
