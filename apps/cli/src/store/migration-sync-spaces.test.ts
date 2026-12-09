import { Database } from "bun:sqlite"
import { describe, expect, it } from "bun:test"
import { isAppError } from "../errors"
import { HEAD, openStore, preMigrationCopies } from "./index"
import { fixtures } from "./open-fixtures"
import { dbOf, versionOf } from "./pre-migration-test-support"
import { mustOpen, steppingClock, tempHome } from "./testing"

/** The version 7 sync state of one ledger: the device's fields and the space's, in one object as version 7 wrote it. */
const STATE_V7 = {
	bundleVersion: 2,
	clock: "0000000000001000:0000:00000000000000aa",
	cleanSincePush: true,
	comparison: null,
	deviceId: "00000000000000aa",
	firstPull: false,
	generation: "gen-1",
	gone: null,
	highestSeq: 4,
	knownHeads: ["head-0"],
	lastAppliedSeq: 4,
	log: { n: 0, head: "head-0" },
	logState: { n: 0, head: "head-0" },
	me: "acct-1",
	restore: null,
	rev: 3,
	sync: [],
}

/** The fields of `STATE_V7` that the device keeps, and the ones the space keeps (cli ADR-0095 §3). */
const DEVICE_KEYS = ["bundleVersion", "clock", "deviceId", "me"]

function withoutKeys(object: Record<string, unknown>, keys: readonly string[]) {
	return Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)))
}

/** Reads a database's rows as JSON objects, in the order the query gives them. */
function rowsOf(home: string, sql: string): Record<string, unknown>[] {
	const db = new Database(dbOf(home), { readonly: true })
	try {
		return db.query<Record<string, unknown>, []>(sql).all()
	} finally {
		db.close()
	}
}

/**
 * A version 7 ledger that turned sync on: one row in every sync table, all of them for the space `space-a`, and each
 * row in a shape the version 7 writer produces.
 */
async function syncOnAtVersion7(home: string): Promise<void> {
	await fixtures[7]!(home)
	const db = new Database(dbOf(home))
	try {
		db.run("INSERT INTO sync_state (id, space_id, meta) VALUES (1, 'space-a', ?1)", [
			JSON.stringify(STATE_V7),
		])
		db.run(
			`INSERT INTO sync_record (type, id, fields, applied, dirty, review) VALUES
			('ledger.account', 'acc-1', '{"name":["Cash","0000000000001000:0000:00000000000000aa"]}', '{"name":"Cash"}', 1, NULL),
			('sync.device', 'dev-aa', '{}', NULL, 0, '["too-large"]')`,
		)
		db.run("INSERT INTO sync_seq (blind_id, seq) VALUES ('blind-1', 4)")
		db.run(
			"INSERT INTO sync_pending (seq, kind, blind_id, author, body) VALUES (5, 'waiting', 'blind-2', 'acct-2', '{}')",
		)
		db.run("INSERT INTO sync_log (n, entry, envelopes) VALUES (0, '{\"n\":0}', '[]')")
		db.run("INSERT INTO sync_envelope (epoch, sealed) VALUES (1, 'sealed-1')")
	} finally {
		db.close()
	}
}

describe("schema version 8: the sync tables are keyed by space (cli ADR-0095 §3)", () => {
	it("migrates a version 7 ledger with sync on, keeping every row under the space its sync state named", async () => {
		const home = tempHome()
		await syncOnAtVersion7(home)
		mustOpen(home).close()
		expect(versionOf(dbOf(home))).toBe(HEAD)
		expect(HEAD).toBeGreaterThanOrEqual(8)
		expect(preMigrationCopies(dbOf(home)).map((copy) => copy.schemaVersion)).toEqual([7])

		const [device] = rowsOf(home, "SELECT id, meta FROM sync_device")
		expect(device).toMatchObject({ id: 1 })
		expect(JSON.parse(String(device?.["meta"]))).toEqual({
			...Object.fromEntries(
				DEVICE_KEYS.map((key) => [key, STATE_V7[key as keyof typeof STATE_V7]]),
			),
			ledgerSpace: "space-a",
		})

		const [space] = rowsOf(home, "SELECT space_id, kind, meta FROM sync_state")
		expect(space).toMatchObject({ space_id: "space-a", kind: "personal" })
		expect(JSON.parse(String(space?.["meta"]))).toEqual(withoutKeys(STATE_V7, DEVICE_KEYS))

		expect(
			rowsOf(
				home,
				"SELECT space_id, type, id, fields, applied, dirty, review FROM sync_record ORDER BY type, id",
			),
		).toEqual([
			{
				space_id: "space-a",
				type: "ledger.account",
				id: "acc-1",
				fields: '{"name":["Cash","0000000000001000:0000:00000000000000aa"]}',
				applied: '{"name":"Cash"}',
				dirty: 1,
				review: null,
			},
			{
				space_id: "space-a",
				type: "sync.device",
				id: "dev-aa",
				fields: "{}",
				applied: null,
				dirty: 0,
				review: '["too-large"]',
			},
		])
		expect(rowsOf(home, "SELECT space_id, blind_id, seq FROM sync_seq")).toEqual([
			{ space_id: "space-a", blind_id: "blind-1", seq: 4 },
		])
		expect(
			rowsOf(home, "SELECT space_id, seq, kind, blind_id, author, body FROM sync_pending"),
		).toEqual([
			{
				space_id: "space-a",
				seq: 5,
				kind: "waiting",
				blind_id: "blind-2",
				author: "acct-2",
				body: "{}",
			},
		])
		expect(rowsOf(home, "SELECT space_id, n, entry, envelopes FROM sync_log")).toEqual([
			{ space_id: "space-a", n: 0, entry: '{"n":0}', envelopes: "[]" },
		])
		expect(rowsOf(home, "SELECT space_id, epoch, sealed FROM sync_envelope")).toEqual([
			{ space_id: "space-a", epoch: 1, sealed: "sealed-1" },
		])
	})

	it("migrates a version 7 ledger that never turned sync on to empty sync tables, with no device row", async () => {
		const home = tempHome()
		await fixtures[7]!(home)
		mustOpen(home).close()
		expect(versionOf(dbOf(home))).toBe(HEAD)
		for (const table of [
			"sync_device",
			"sync_state",
			"sync_record",
			"sync_seq",
			"sync_pending",
			"sync_log",
			"sync_envelope",
		]) {
			expect({ table, rows: rowsOf(home, `SELECT count(*) AS rows FROM ${table}`) }).toEqual({
				table,
				rows: [{ rows: 0 }],
			})
		}
	})

	it("refuses sync rows with no sync state row, rather than guessing their space, and stays at version 7", async () => {
		const home = tempHome()
		await fixtures[7]!(home)
		const db = new Database(dbOf(home))
		db.run("INSERT INTO sync_seq (blind_id, seq) VALUES ('blind-1', 4)")
		db.close()
		const refused = openStore({ env: { TRAJ_HOME: home }, clock: steppingClock() })
		expect(isAppError(refused) ? refused.body.code : undefined).toBe("migration_failed")
		expect(versionOf(dbOf(home))).toBe(7)
		expect(rowsOf(home, "SELECT blind_id FROM sync_seq")).toEqual([{ blind_id: "blind-1" }])
	})
})
