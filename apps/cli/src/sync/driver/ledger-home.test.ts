import { describe, expect, test } from "bun:test"
import { readDevice, readSpace, writeDevice, writeSpace } from "../store/tables"
import { readRecords } from "../store/tables-records"
import { dropSpaceRows, moveLedgerHome } from "./ledger-home"
import { emptyRelay } from "./relay-stubs-testing"
import { device } from "./triggers-shared.test-support"

const HOUSEHOLD = "cd".repeat(16)
const CLOCK = "2026-01-02T00:00:00.000.0000000000000aa1"
const FIELDS = (memo: string): string => JSON.stringify({ memo: [memo, CLOCK] })
const APPLIED = (memo: string): string => JSON.stringify({ memo })

/** A device whose personal space is the ledger's, holding a household state row it does not sync yet. */
async function fixture() {
	const session = await device(emptyRelay())
	const db = session.db
	const personal = readSpace(db, session.keys.spaceId)
	if (personal === null) throw new Error("the fixture has no personal space")
	writeSpace(db, { ...personal, spaceId: HOUSEHOLD, kind: "household" })
	return { session, db, personal: session.keys.spaceId }
}

function seedRecord(
	db: Parameters<typeof readRecords>[0],
	spaceId: string,
	type: string,
	id: string,
	memo: string,
	review: string | null,
): void {
	db.run(
		`INSERT INTO sync_record (space_id, type, id, fields, applied, dirty, review)
		VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)
		ON CONFLICT (space_id, type, id) DO UPDATE SET fields = excluded.fields,
			applied = excluded.applied, dirty = 0, review = excluded.review`,
		[spaceId, type, id, FIELDS(memo), APPLIED(memo), review],
	)
}

describe("moving the ledger home", () => {
	test("rows replace stale personal copies, sync records stay, and the cursor and pending reset", async () => {
		const { db, personal } = await fixture()
		// The household is the ledger, with a stale copy of the same transaction in the personal space.
		const deviceMeta = readDevice(db)
		if (deviceMeta === null) throw new Error("the fixture has no device row")
		writeDevice(db, { ...deviceMeta, ledgerSpace: HOUSEHOLD })
		seedRecord(db, personal, "ledger.transaction", "tx1", "stale", null)
		seedRecord(db, HOUSEHOLD, "ledger.transaction", "tx1", "fresh", '["account-in-use"]')
		seedRecord(db, HOUSEHOLD, "ledger.transaction", "tx2", "only-home", null)
		seedRecord(db, HOUSEHOLD, "sync.card", "someone", "card", null)
		seedRecord(db, personal, "sync.joined", HOUSEHOLD, "joined", null)
		const personalState = readSpace(db, personal)
		if (personalState === null) throw new Error("the fixture lost its personal space")
		writeSpace(db, {
			...personalState,
			meta: { ...personalState.meta, highestSeq: 99, firstPull: false },
		})
		db.run(
			"INSERT INTO sync_pending (space_id, seq, kind, blind_id, author, body) VALUES (?1, 7, 'held', 'blind', 'local', '{}')",
			[personal],
		)

		moveLedgerHome(db, HOUSEHOLD, personal)

		const moved = readRecords(db, personal).find(
			(record) => record.type === "ledger.transaction" && record.id === "tx1",
		)
		expect(moved?.fields["memo"]?.[0]).toBe("fresh")
		expect(moved?.applied).toEqual({ memo: "fresh" })
		expect(moved?.dirty).toBe(true)
		expect(moved?.review).toEqual(["account-in-use"])
		const kept = readRecords(db, personal).find((record) => record.type === "sync.joined")
		expect(kept?.fields["memo"]?.[0]).toBe("joined")
		expect(readRecords(db, personal).some((record) => record.type === "sync.card")).toBe(false)
		expect(readRecords(db, personal).some((record) => record.id === "tx2")).toBe(true)
		expect(readSpace(db, personal)?.meta).toMatchObject({ highestSeq: 0, firstPull: true })
		expect(
			db
				.query<{ n: number }, [string]>(
					"SELECT count(*) AS n FROM sync_pending WHERE space_id = ?1",
				)
				.get(personal)?.n,
		).toBe(0)
		expect(readDevice(db)?.ledgerSpace).toBe(personal)
	}, 60_000)

	test("dropping a space's rows removes only that space", async () => {
		const { db, personal } = await fixture()
		seedRecord(db, HOUSEHOLD, "ledger.transaction", "tx1", "fresh", null)
		db.run(
			"INSERT INTO sync_join (space_id, invite_id, genesis, inviter, requested_at) VALUES (?1, 'i', 'g', 'a', 1)",
			[HOUSEHOLD],
		)
		dropSpaceRows(db, HOUSEHOLD)
		expect(readSpace(db, HOUSEHOLD)).toBeNull()
		expect(readRecords(db, HOUSEHOLD)).toEqual([])
		expect(
			db
				.query<{ n: number }, [string]>("SELECT count(*) AS n FROM sync_join WHERE space_id = ?1")
				.get(HOUSEHOLD)?.n,
		).toBe(0)
		expect(readSpace(db, personal)).not.toBeNull()
	}, 60_000)
})
