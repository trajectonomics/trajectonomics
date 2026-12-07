import { describe, expect, test } from "bun:test"
import type { Storage, StoredChange } from "./ports"
import { change, envelopes, first, metaAt, second, stateAt } from "./storage-contract-fixtures"
import { SPACE_ID } from "./test-people"

/** What a row holds, and what comes back exactly: changes in seq order, every field, and the envelopes' bytes. */
export function contractRows(makeStorage: () => Storage): void {
	describe("the rows a space keeps come back as they were written", () => {
		test("changesAfter is ascending by seq even when a replacement wrote a higher seq for an earlier blind id", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.writeChanges([change(1, "b1"), change(2, "b2")], 100)
			space.writeChanges([change(3, "b1")], 200)
			expect(space.changesAfter(0, 10).map((c) => c.seq)).toEqual([2, 3])
		})

		test("a stored change comes back whole: every field, including cause, author, signature and received_at", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			const numbered: StoredChange = {
				...change(1, "b1", 64, 77),
				cause: 7,
				author: "acc-cy",
				signature: new Uint8Array(64).fill(9),
			}
			const restored: StoredChange = { ...change(2, "b2", 32, 88), cause: "restore" }
			space.writeChanges([numbered, restored], 100)
			expect(space.current("b1")).toEqual(numbered)
			expect(space.changesAfter(0, 10)).toEqual([numbered, restored])
			space.writeChanges([change(3, "b1", 16, 99)], 200)
			expect(space.history(-1, 0, 10)).toEqual([
				{ ...numbered, history_id: expect.any(Number), replaced_at: 200 },
			])
		})

		test("an envelope's sealed bytes come back exactly, with its entry number, recipient and epoch", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			expect(space.envelopesOf("acc-ana", 0, 0)).toEqual(
				envelopes.map((envelope) => ({ n: 0, ...envelope })),
			)
		})

		test("dropEnvelopes removes every envelope to one recipient, in every entry, and keeps the others", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			const toBen = [{ recipient: "acc-ben", epoch: 1, sealed: new Uint8Array(113).fill(4) }]
			space.appendLog(second?.entry as never, toBen, stateAt(1))
			expect(space.envelopesOf("acc-ben", 0, 5)).toHaveLength(1)
			space.dropEnvelopes("acc-ben")
			expect(space.envelopesOf("acc-ben", 0, 5)).toEqual([])
			expect(space.envelopesOf("acc-ana", 0, 5)).toHaveLength(1)
		})
	})
}
