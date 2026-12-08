import type { Database } from "bun:sqlite"
import type { JsonObject } from "@trajectonomics/sync-core"
import {
	ACCOUNT,
	ENTITY,
	type LocalRecord,
	SCENARIO,
	type SyncType,
	TRANSACTION,
} from "./mapping-types"
import {
	accountIndexOf,
	accountsWhere,
	entitiesWhere,
	onlyRow,
	scenariosWhere,
	transactionsWhere,
} from "./row-reads"
import { accountValues, entityValues, scenarioValues, transactionValues } from "./row-values"

function localOf(
	type: SyncType,
	row: { id: string; updatedAt: string },
	values: JsonObject,
): LocalRecord {
	return { type, id: row.id, values, updatedAtMs: Date.parse(row.updatedAt) }
}

/** Every syncable row of the ledger, tombstones included, as its mapped values (cli ADR-0095 §4). */
export function localValues(db: Database): LocalRecord[] {
	const accounts = accountsWhere(db, null)
	const index = accountIndexOf(accounts)
	return [
		...entitiesWhere(db, null).map((row) => localOf(ENTITY, row, entityValues(row))),
		...accounts.map((row) => localOf(ACCOUNT, row, accountValues(row))),
		...transactionsWhere(db, null).map(({ tx, postings }) =>
			localOf(TRANSACTION, tx, transactionValues(tx, postings, index)),
		),
		...scenariosWhere(db, null).map((row) => localOf(SCENARIO, row, scenarioValues(row))),
	]
}

/** The one row with this id, as `localValues` gives it. Called right after a write put the row there. */
export function localRowOf(db: Database, type: SyncType, id: string): LocalRecord {
	if (type === ENTITY) {
		const row = onlyRow(entitiesWhere(db, id))
		return localOf(type, row, entityValues(row))
	}
	if (type === ACCOUNT) {
		const row = onlyRow(accountsWhere(db, id))
		return localOf(type, row, accountValues(row))
	}
	if (type === SCENARIO) {
		const row = onlyRow(scenariosWhere(db, id))
		return localOf(type, row, scenarioValues(row))
	}
	const index = accountIndexOf(accountsWhere(db, null))
	const { tx, postings } = onlyRow(transactionsWhere(db, id))
	return localOf(type, tx, transactionValues(tx, postings, index))
}
