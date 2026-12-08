import type { Database } from "bun:sqlite"
import { describe, expect, it } from "bun:test"
import { exportJsonl } from "../../interchange/write"
import { must } from "../../store/testing"
import { localEdits } from "./local-edits"
import {
	ACCOUNT,
	ENTITY,
	isSyncType,
	type RowFor,
	rowOf,
	SCENARIO,
	type SyncType,
	TRANSACTION,
} from "./mapping"
import { mirrorOfBuilt } from "./mirror-testing"
import {
	accountsWhere,
	entitiesWhere,
	onlyRow,
	scenariosWhere,
	transactionsWhere,
} from "./row-reads"
import { storedOf } from "./testing"

/** The row a record of `type` and `id` is, as the ledger holds it now. */
function rowIn(db: Database, type: SyncType, id: string): RowFor[SyncType] {
	if (type === ENTITY) return onlyRow(entitiesWhere(db, id))
	if (type === ACCOUNT) return onlyRow(accountsWhere(db, id))
	if (type === TRANSACTION) return onlyRow(transactionsWhere(db, id))
	if (type === SCENARIO) return onlyRow(scenariosWhere(db, id))
	throw new Error(`no row for ${type}`)
}

describe("a ledger written back from its own records (cli ADR-0095 §4 and §6)", () => {
	it("exports byte for byte what the ledger it came from exports", () => {
		const mirror = mirrorOfBuilt()
		expect(mirror.result.review.size).toBe(0)
		expect(mirror.result.written.length).toBe(mirror.records.length)
		expect(must(exportJsonl(mirror.store))).toBe(mirror.source)
	})

	it("maps every record to the row it is, field for field", () => {
		const { db, records } = mirrorOfBuilt()
		for (const record of records) {
			if (!isSyncType(record.type)) throw new Error(`not a sync type: ${record.type}`)
			expect(rowOf(record.type, record)).toEqual(rowIn(db, record.type, record.id))
		}
	})

	it("finds no local edit, because every record agrees with its row", () => {
		const { db, records, result } = mirrorOfBuilt()
		expect(localEdits(db, storedOf(records, result.applied)).edits).toEqual([])
	})
})
