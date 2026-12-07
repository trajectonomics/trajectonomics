import { describe, expect, test } from "bun:test"
import type { Storage } from "./ports"
import {
	change,
	envelopes,
	first,
	headOf,
	metaAt,
	second,
	stateAt,
} from "./storage-contract-fixtures"
import { SPACE_ID } from "./test-people"

/** The space's meta, log, envelopes and current changes. */
export function contractLog(makeStorage: () => Storage): void {
	describe("the space's log, meta and current changes", () => {
		test("an unknown space has no meta, no tombstone, and is not listed", () => {
			const storage = makeStorage()
			expect(storage.space(SPACE_ID).meta()).toBeUndefined()
			expect(storage.space(SPACE_ID).tombstone()).toBeUndefined()
			expect(storage.spaceIds()).toEqual([])
		})

		test("create stores the meta and the genesis, with its head and its envelopes", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			expect(space.meta()).toEqual(metaAt(0, 0))
			expect(space.logEntries(-1, 10).map((entry) => entry.n)).toEqual([0])
			expect(space.headN(headOf(0))).toBe(0)
			expect(space.headN("00".repeat(32))).toBeUndefined()
			expect(space.envelopesOf("acc-ana", 0, 0)).toHaveLength(1)
			expect(storage.spaceIds()).toEqual([SPACE_ID])
		})

		test("appendLog adds an entry after the last, and stores the state it leaves", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.appendLog(second?.entry as never, [], stateAt(1))
			expect(space.logEntries(0, 10).map((entry) => entry.n)).toEqual([1])
			expect(space.logEntries(-1, 1).map((entry) => entry.n)).toEqual([0])
			expect(space.meta()?.state.n).toBe(1)
			expect(space.headN(headOf(1))).toBe(1)
		})

		test("envelopes come back for one recipient and an inclusive range of n", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			expect(space.envelopesOf("acc-ana", 0, 0)).toMatchObject([{ n: 0, recipient: "acc-ana" }])
			expect(space.envelopesOf("acc-ana", 1, 5)).toEqual([])
			expect(space.envelopesOf("acc-ben", 0, 5)).toEqual([])
		})

		test("writeChanges sets seq to the last one, adds bytes, and a replaced change moves to history", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.writeChanges([change(1, "b1"), change(2, "b2")], 100)
			expect(space.meta()).toMatchObject({ seq: 2, bytes: 128 })
			expect(space.changesAfter(0, 10).map((c) => c.seq)).toEqual([1, 2])
			expect(space.changesAfter(1, 10).map((c) => c.seq)).toEqual([2])
			expect(space.changesAfter(0, 1).map((c) => c.seq)).toEqual([1])
			space.writeChanges([change(3, "b1")], 200)
			expect(space.current("b1")?.seq).toBe(3)
			expect(space.history(-1, 0, 10)).toMatchObject([{ seq: 1, replaced_at: 200 }])
			expect(space.meta()).toMatchObject({ seq: 3, bytes: 192 })
		})

		test("a writeChanges of nothing leaves seq as it was", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.writeChanges([], 100)
			expect(space.meta()?.seq).toBe(0)
		})
	})
}
