import type { RecordState } from "@trajectonomics/sync-core"
import { isAccountType } from "../../store/account-fields"
import { PERSONAL_ENTITY_ID } from "../../store/ids"
import type { AccountRow, EntityRow, ScenarioRow } from "../../store/rows"
import { ACCOUNT, ENTITY, type RowFor, type SyncType, TRANSACTION } from "./mapping-types"
import { bookkeepingOf, flagField, flagStamp, optionalText, requiredText } from "./record-fields"
import { txPartsOf } from "./record-tx"
import { malformed } from "./refusal"

function entityRowOf(record: RecordState): EntityRow {
	const stamps = bookkeepingOf(record)
	return {
		id: record.id,
		name: requiredText(record, "name"),
		version: stamps.version,
		createdAt: stamps.createdAt,
		updatedAt: stamps.updatedAt,
		deletedAt: flagStamp(record, "deleted", "openretire.deleted_at"),
	}
}

function accountRowOf(record: RecordState): AccountRow {
	const stamps = bookkeepingOf(record)
	const type = requiredText(record, "type")
	if (!isAccountType(type)) return malformed()
	return {
		id: record.id,
		entityId: optionalText(record, "entity") ?? PERSONAL_ENTITY_ID,
		name: requiredText(record, "name"),
		type,
		currency: requiredText(record, "currency"),
		parentId: optionalText(record, "parent"),
		archivedAt: flagStamp(record, "archived", "openretire.archived_at"),
		version: stamps.version,
		createdAt: stamps.createdAt,
		updatedAt: stamps.updatedAt,
		deletedAt: flagStamp(record, "deleted", "openretire.deleted_at"),
	}
}

function scenarioRowOf(record: RecordState): ScenarioRow {
	const stamps = bookkeepingOf(record)
	return {
		id: record.id,
		entityId: optionalText(record, "entity") ?? PERSONAL_ENTITY_ID,
		name: requiredText(record, "name"),
		document: requiredText(record, "document"),
		contentHash: requiredText(record, "content_hash"),
		forkedFrom: optionalText(record, "forked_from"),
		household: optionalText(record, "household"),
		tax: optionalText(record, "tax"),
		notes: optionalText(record, "notes"),
		main: flagField(record, "main"),
		unstated: optionalText(record, "unstated"),
		version: stamps.version,
		createdAt: stamps.createdAt,
		updatedAt: stamps.updatedAt,
		deletedAt: flagStamp(record, "deleted", "openretire.deleted_at"),
	}
}

/**
 * The row a record becomes (cli ADR-0095 §4). The bookkeeping columns come from the record's own
 * `openretire.*` fields when it has them, so two devices holding one record write the same row.
 * A transaction's entity and an account's are the personal entity when the record names none.
 */
export function rowOf<T extends SyncType>(type: T, record: RecordState): RowFor[T] {
	const row: RowFor[SyncType] =
		type === ENTITY
			? entityRowOf(record)
			: type === ACCOUNT
				? accountRowOf(record)
				: type === TRANSACTION
					? txPartsOf(record)
					: scenarioRowOf(record)
	return row as RowFor[T]
}
