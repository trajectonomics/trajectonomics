import type { Database } from "bun:sqlite"
import type { AccountIndex } from "@trajectonomics/sync-core"
import {
	ACCOUNT_COLUMNS,
	ENTITY_COLUMNS,
	POSTING_COLUMNS,
	SCENARIO_COLUMNS,
	TX_COLUMNS,
} from "../../store/columns"
import type { AccountRow, EntityRow, ScenarioRow, TxRow } from "../../store/rows"
import { type RawScenarioRow, toScenarioRow } from "../../store/scenario-read"
import { parsePosting } from "../../store/tx-content"
import type { TxParts } from "./mapping-types"

// Row reads. Every read returns tombstones too: a synced row is a row whether or not it is deleted.
// `id` null reads every row; a value reads that one row.

export function entitiesWhere(db: Database, id: string | null): EntityRow[] {
	return db
		.query<EntityRow, [string | null]>(
			`SELECT ${ENTITY_COLUMNS} FROM entity WHERE ?1 IS NULL OR id = ?1 ORDER BY id`,
		)
		.all(id)
}

export function accountsWhere(db: Database, id: string | null): AccountRow[] {
	return db
		.query<AccountRow, [string | null]>(
			`SELECT ${ACCOUNT_COLUMNS} FROM account WHERE ?1 IS NULL OR id = ?1 ORDER BY id`,
		)
		.all(id)
}

export function scenariosWhere(db: Database, id: string | null): ScenarioRow[] {
	return db
		.query<RawScenarioRow, [string | null]>(
			`SELECT ${SCENARIO_COLUMNS} FROM scenario WHERE ?1 IS NULL OR id = ?1 ORDER BY id`,
		)
		.all(id)
		.map(toScenarioRow)
}

type StoredPosting = Parameters<typeof parsePosting>[0]

export function transactionsWhere(db: Database, id: string | null): TxParts[] {
	const txs = db
		.query<TxRow, [string | null]>(
			`SELECT ${TX_COLUMNS} FROM tx WHERE ?1 IS NULL OR id = ?1 ORDER BY id`,
		)
		.all(id)
	const postings = db
		.query<StoredPosting, [string | null]>(
			`SELECT ${POSTING_COLUMNS} FROM posting
			WHERE ?1 IS NULL OR tx_id = ?1 ORDER BY tx_id, ordinal`,
		)
		.all(id)
		.map(parsePosting)
	const byTx = Map.groupBy(postings, (posting) => posting.txId)
	return txs.map((tx) => ({ tx, postings: byTx.get(tx.id) ?? [] }))
}

/** Each account's type and currency by id, for a transaction's shape (sync-core's `shapeOf`). */
export function accountIndexOf(accounts: readonly AccountRow[]): AccountIndex {
	return Object.fromEntries(accounts.map((a) => [a.id, { type: a.type, currency: a.currency }]))
}

/** The only row a read found; a row this device has just written is always there. */
export function onlyRow<T>(rows: readonly T[]): T {
	const [row] = rows
	if (row === undefined) throw new Error("a row this device just wrote is missing")
	return row
}
