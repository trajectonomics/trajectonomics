import { Database } from "bun:sqlite"
import { expect, test } from "bun:test"
import { bunSqlDb } from "../bun/sqlite"
import { first, metaAt } from "../core/storage-contract-fixtures"
import { createMemoryStorage } from "../memory/index"
import { deleteLapsed } from "./lapse-delete"
import { SPACE_OBJECT_TABLES } from "./object-state"

test("a lapsed space loses its data and its log, and every member is queued off it through the outbox", () => {
	const sqlite = new Database(":memory:")
	for (const table of SPACE_OBJECT_TABLES) sqlite.exec(table)
	const db = bunSqlDb(sqlite)
	const storage = createMemoryStorage()
	const base = metaAt(0, 0)
	const meta = {
		...base,
		state: {
			...base.state,
			members: [
				{ account_id: "ana", role: "administrator" },
				{ account_id: "bo", role: "writer" },
			],
		},
	}
	const space = storage.space(meta.space_id)
	space.create(meta as never, first?.entry as never, [])
	const members = meta.state.members.map((member) => member.account_id).sort()

	expect(deleteLapsed(db, storage, meta.space_id, 5_000)).toBe(true)
	expect(space.tombstone()).toEqual({ kind: "lapsed", at: 5_000 })
	expect(space.logEntries(-1, 10)).toEqual([])
	expect(sqlite.query("SELECT account_id, role FROM outbox ORDER BY account_id").all()).toEqual(
		members.map((accountId) => ({ account_id: accountId, role: null })),
	)
	expect(
		sqlite.query("SELECT value FROM space_state WHERE key = 'membership_clock'").all(),
	).toEqual([{ value: members.length }])
	expect(deleteLapsed(db, storage, meta.space_id, 6_000)).toBe(false)
})

test("no space to delete is not an error: nothing is queued", () => {
	const sqlite = new Database(":memory:")
	for (const table of SPACE_OBJECT_TABLES) sqlite.exec(table)
	const missing = metaAt(0, 0).space_id
	expect(deleteLapsed(bunSqlDb(sqlite), createMemoryStorage(), missing, 1)).toBe(false)
	expect(sqlite.query("SELECT COUNT(*) AS n FROM outbox").all()).toEqual([{ n: 0 }])
})
