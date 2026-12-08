import { type AccountIndex, type JsonObject, shapeOf } from "@trajectonomics/sync-core"
import type { AccountRow, EntityRow, PostingRow, ScenarioRow, TxRow } from "../../store/rows"
import { amountText } from "./amount"

// Row → values (cli ADR-0095 §4). An absent optional value is null, and the openretire.* stamps are
// always written, so a row carries its own bookkeeping through the record.

type Stamped = Pick<EntityRow, "createdAt" | "updatedAt" | "version" | "deletedAt">

function stampsOf(row: Stamped): JsonObject {
	return {
		"openretire.created_at": row.createdAt,
		"openretire.updated_at": row.updatedAt,
		"openretire.version": row.version,
		"openretire.deleted_at": row.deletedAt,
	}
}

export function entityValues(row: EntityRow): JsonObject {
	return { name: row.name, deleted: row.deletedAt !== null, ...stampsOf(row) }
}

export function accountValues(row: AccountRow): JsonObject {
	return {
		name: row.name,
		type: row.type,
		currency: row.currency,
		parent: row.parentId,
		entity: row.entityId,
		archived: row.archivedAt !== null,
		deleted: row.deletedAt !== null,
		"openretire.archived_at": row.archivedAt,
		...stampsOf(row),
	}
}

/** A leg: the posting's account, its amount as text, its currency, and its dimensions when it has any. */
function legValues(posting: PostingRow): JsonObject {
	const leg: JsonObject = {
		account: posting.accountId,
		amount: amountText(posting.amount, posting.currency),
		currency: posting.currency,
	}
	return posting.dimensions === null ? leg : { ...leg, "openretire.dimensions": posting.dimensions }
}

export function transactionValues(
	tx: TxRow,
	postings: readonly PostingRow[],
	index: AccountIndex,
): JsonObject {
	const shape = shapeOf(
		postings.map((p) => ({
			account: p.accountId,
			amount: amountText(p.amount, p.currency),
			currency: p.currency,
		})),
		index,
	)
	return {
		date: tx.date,
		memo: tx.memo,
		entity: tx.entityId,
		external_ref: tx.externalRef,
		legs: postings.map(legValues),
		shape,
		deleted: tx.deletedAt !== null,
		"openretire.linked_to": tx.linkedTo,
		"openretire.correction_kind": tx.correctionKind,
		...stampsOf(tx),
	}
}

export function scenarioValues(row: ScenarioRow): JsonObject {
	return {
		name: row.name,
		entity: row.entityId,
		document: row.document,
		content_hash: row.contentHash,
		forked_from: row.forkedFrom,
		household: row.household,
		tax: row.tax,
		notes: row.notes,
		main: row.main,
		unstated: row.unstated,
		deleted: row.deletedAt !== null,
		...stampsOf(row),
	}
}
