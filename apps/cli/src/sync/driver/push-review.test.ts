import { describe, expect, test } from "bun:test"
import { must } from "../../store/testing"
import { readRecords, writeRecords } from "../store/tables-records"
import { pushLeaf } from "./push"
import { emptyRelay } from "./relay-stubs-testing"
import { GENERATION, setUpLocal } from "./session-testing"

/** A relay that takes every change it is sent, and numbers them as a relay does. */
function acceptingRelay() {
	return emptyRelay({
		push: async (_spaceId, changes) => ({
			ok: true,
			status: 200,
			body: { seqs: changes.map((_change, index) => index + 1) },
			generation: GENERATION,
		}),
	})
}

describe("a push round that no longer holds a too-large record", () => {
	test("clears the record's stored too-large code", async () => {
		const session = must(await setUpLocal(acceptingRelay()))
		// A clean device is one that has pushed: its first push writes the device record (ADR-0095 §9).
		must(await pushLeaf(session))
		const device = readRecords(session.db, session.keys.spaceId).find(
			(record) => record.type === "sync.device",
		)
		if (device === undefined) throw new Error("the device has not written its device record")
		// A code kept from an earlier round, for a record this round does not send.
		writeRecords(session.db, session.keys.spaceId, [{ ...device, review: ["too-large"] }])
		must(await pushLeaf(session))
		const after = readRecords(session.db, session.keys.spaceId).find(
			(record) => record.type === "sync.device",
		)
		expect(after?.review).toBeNull()
	})
})
