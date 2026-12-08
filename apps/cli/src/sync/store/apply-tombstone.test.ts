import type { Database } from "bun:sqlite"
import { describe, expect, it } from "bun:test"
import { type RecordState, setField } from "@trajectonomics/sync-core"
import { keyOf, TRANSACTION } from "./mapping"
import { applyBatch, mirrorOfBuilt } from "./mirror-testing"
import { onlyRow, transactionsWhere } from "./row-reads"
import { clockAt, recordOf } from "./testing"

const LATER_ISO = "2026-03-01T00:00:00.000Z"
const LATER = Date.parse(LATER_ISO)

/** The tombstone of one transaction, as another device sends it (cli ADR-0095 §7). */
function tombstoneOf(records: readonly RecordState[], id: string): RecordState {
	const base = recordOf(records, TRANSACTION, id)
	const deleted = setField(base, "deleted", true, clockAt(LATER))
	return setField(deleted, "openretire.deleted_at", LATER_ISO, clockAt(LATER))
}

/** The reversal a void wrote for a transaction, which is live in the built ledger. */
function reversalOf(db: Database, id: string): string {
	const row = db
		.query<{ id: string }, [string]>(
			"SELECT id FROM tx WHERE linked_to = ?1 AND correction_kind = 'reversal'",
		)
		.get(id)
	if (row === null) throw new Error(`no reversal of ${id}`)
	return row.id
}

describe("a tombstone of a corrected transaction (cli ADR-0095 §7)", () => {
	it("is refused while the live reversal still cancels the transaction, which stays live", () => {
		const mirror = mirrorOfBuilt()
		const { lunch } = mirror.ids
		const result = applyBatch(mirror, [tombstoneOf(mirror.records, lunch)])
		expect(result.review.get(keyOf(TRANSACTION, lunch))).toEqual(["already_corrected"])
		expect(result.written).not.toContain(keyOf(TRANSACTION, lunch))
		expect(onlyRow(transactionsWhere(mirror.db, lunch)).tx.deletedAt).toBeNull()
	})

	it("writes a transaction's tombstone with its reversal's, the pass loop retrying the transaction", () => {
		const mirror = mirrorOfBuilt()
		const { lunch } = mirror.ids
		const reversal = reversalOf(mirror.db, lunch)
		const tombstones = [tombstoneOf(mirror.records, lunch), tombstoneOf(mirror.records, reversal)]
		const result = applyBatch(mirror, tombstones)
		expect(result.review.size).toBe(0)
		expect(result.written).toEqual(
			expect.arrayContaining([keyOf(TRANSACTION, lunch), keyOf(TRANSACTION, reversal)]),
		)
		expect(onlyRow(transactionsWhere(mirror.db, lunch)).tx.deletedAt).toBe(LATER_ISO)
		expect(onlyRow(transactionsWhere(mirror.db, reversal)).tx.deletedAt).toBe(LATER_ISO)
	})
})
