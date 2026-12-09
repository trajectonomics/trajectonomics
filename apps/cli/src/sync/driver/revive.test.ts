import { describe, expect, test } from "bun:test"
import { toBase64url, validateShareRecord } from "@trajectonomics/sync-core"
import { cryptoRandom } from "../random"
import { isGone, shareValues } from "./record-values"
import { emptyRelay } from "./relay-stubs-testing"
import { liveEdits } from "./revive"
import { editSpace, liveRecord, tombstone } from "./shared"
import { personalSpaceOf } from "./spaces"
import { device } from "./triggers-shared.test-support"

const SPACE = "ab".repeat(16)
const GENESIS = toBase64url(cryptoRandom(32))

/** A device whose personal space holds a tombstoned `sync.ledger` pointer naming `SPACE`. */
async function tombstonedPointer() {
	const session = await device(emptyRelay())
	const personal = personalSpaceOf(session.db)
	if (personal === null) throw new Error("the fixture has no personal space")
	const written = await editSpace(session, personal, [
		{ type: "sync.ledger", id: "ledger", field: "space_id", value: SPACE },
		{ type: "sync.ledger", id: "ledger", field: "genesis", value: GENESIS },
		tombstone("sync.ledger", "ledger"),
	])
	if (written !== undefined) throw new Error(`the tombstone did not write: ${written.body.code}`)
	return { session, personal }
}

describe("reviving a tombstoned sharing record", () => {
	test("a pointer written over a tombstone is live, and the read path that strips deleted reads it", async () => {
		const { session, personal } = await tombstonedPointer()
		expect(liveRecord(session.db, personal, "sync.ledger", "ledger")).toBeUndefined()
		const edits = liveEdits(session.db, personal, "sync.ledger", "ledger", {
			space_id: "cd".repeat(16),
			genesis: GENESIS,
		})
		expect(edits).toContainEqual({
			type: "sync.ledger",
			id: "ledger",
			field: "deleted",
			value: false,
		})
		const written = await editSpace(session, personal, edits)
		if (written !== undefined) throw new Error(`the revival did not write: ${written.body.code}`)
		const revived = liveRecord(session.db, personal, "sync.ledger", "ledger")
		if (revived === undefined) throw new Error("the revived pointer is not live")
		expect(isGone(revived)).toBe(false)
		const values = shareValues(revived)
		expect(values).toEqual({ space_id: "cd".repeat(16), genesis: GENESIS })
		if (values === undefined) throw new Error("the revived pointer held no values")
		expect(validateShareRecord("sync.ledger", "ledger", values)).toEqual({ ok: true })
	}, 60_000)

	test("a record that is absent or already live takes no revival edit", async () => {
		const { session, personal } = await tombstonedPointer()
		const fresh = liveEdits(session.db, personal, "sync.joined", SPACE, {
			genesis: GENESIS,
			inviter: "inviter",
			kind: "household",
		})
		expect(fresh.map((edit) => edit.field)).toEqual(["genesis", "inviter", "kind"])
	})
})
