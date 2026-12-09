import { Database } from "bun:sqlite"
import { describe, expect, it } from "bun:test"
import { HEAD, preMigrationCopies } from "./index"
import { fixtures } from "./open-fixtures"
import { dbOf, versionOf } from "./pre-migration-test-support"
import { mustOpen, tempHome } from "./testing"

describe("schema version 7: the tombstone and the sync tables (cli ADR-0095 §3 and §7)", () => {
	it("migrates a version 6 ledger, keeping a copy of it at version 6", async () => {
		const home = tempHome()
		await fixtures[6]!(home)
		mustOpen(home).close()
		expect(versionOf(dbOf(home))).toBe(HEAD)
		expect(preMigrationCopies(dbOf(home)).map((copy) => copy.schemaVersion)).toEqual([6])
		const db = new Database(dbOf(home), { readonly: true })
		const columns = db
			.query<{ name: string }, []>("SELECT name FROM pragma_table_info('tx')")
			.all()
			.map((column) => column.name)
		const tables = db
			.query<{ name: string }, []>(
				"SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'sync_%' ORDER BY name",
			)
			.all()
			.map((table) => table.name)
		db.close()
		expect(columns).toContain("deleted_at")
		expect(tables).toEqual([
			"sync_device",
			"sync_envelope",
			"sync_join",
			"sync_log",
			"sync_pending",
			"sync_record",
			"sync_seq",
			"sync_state",
		])
	})
})
