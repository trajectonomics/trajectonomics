import { describe, expect, test } from "bun:test"
import type { Storage } from "./ports"
import { change, envelopes, first, headOf, metaAt } from "./storage-contract-fixtures"
import { SPACE_ID } from "./test-people"

/** History, rate buckets, deletion and pruning, and tombstones. */
export function contractRetention(makeStorage: () => Storage): void {
	describe("history, rate buckets, deletion and pruning", () => {
		test("history is ordered by history_id and filters by replaced_at and the cursor", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.writeChanges([change(1, "b1")], 100)
			space.writeChanges([change(2, "b1")], 200)
			space.writeChanges([change(3, "b1")], 300)
			const all = space.history(-1, 0, 10)
			expect(all.map((h) => h.seq)).toEqual([1, 2])
			expect(all.map((h) => h.history_id)).toEqual(
				[...all.map((h) => h.history_id)].sort((a, b) => a - b),
			)
			expect(space.history(250, 0, 10).map((h) => h.seq)).toEqual([2])
			expect(space.history(-1, all[0]?.history_id ?? 0, 10).map((h) => h.seq)).toEqual([2])
			expect(space.history(-1, 0, 1)).toHaveLength(1)
		})

		test("rate buckets add up, and list from a minute in order", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.addRate("acc-ben", 12, 4)
			space.addRate("acc-ben", 10, 2)
			space.addRate("acc-ben", 10, 1)
			expect(space.rateBuckets("acc-ben", 0)).toEqual([
				{ minute: 10, count: 3 },
				{ minute: 12, count: 4 },
			])
			expect(space.rateBuckets("acc-ben", 11)).toEqual([{ minute: 12, count: 4 }])
			expect(space.rateBuckets("acc-ben", 12)).toEqual([{ minute: 12, count: 4 }])
			expect(space.rateBuckets("acc-ana", 0)).toEqual([])
		})

		test("setGeneration replaces the generation", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.setGeneration("bb".repeat(16))
			expect(space.meta()?.generation).toBe("bb".repeat(16))
		})

		test("deleteSpace drops the changes, history, envelopes and rate buckets, and keeps the log", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.writeChanges([change(1, "b1"), change(2, "b1")], 100)
			space.addRate("acc-ben", 10, 2)
			space.deleteSpace({ kind: "deleted", at: 900, notice: null })
			expect(space.tombstone()).toEqual({ kind: "deleted", at: 900, notice: null })
			expect(space.current("b1")).toBeUndefined()
			expect(space.changesAfter(0, 10)).toEqual([])
			expect(space.history(-1, 0, 10)).toEqual([])
			expect(space.envelopesOf("acc-ana", 0, 0)).toEqual([])
			expect(space.rateBuckets("acc-ben", 0)).toEqual([])
			expect(space.logEntries(-1, 10)).toHaveLength(1)
			expect(space.meta()?.bytes).toBe(0)
		})

		test("dropLog empties the log and makes a deleted notice null", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			const notice = { space_id: SPACE_ID, log_head: "cc".repeat(32), signature: "dd".repeat(64) }
			space.deleteSpace({ kind: "deleted", at: 900, notice })
			expect(space.headN(headOf(0))).toBe(0)
			space.dropLog()
			expect(space.logEntries(-1, 10)).toEqual([])
			expect(space.headN(headOf(0))).toBeUndefined()
			expect(space.tombstone()).toEqual({ kind: "deleted", at: 900, notice: null })
		})

		test("prune drops history replaced before the cut, with its bytes, and buckets before the minute", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.writeChanges([change(1, "b1", 64)], 100)
			space.writeChanges([change(2, "b1", 32)], 150)
			space.writeChanges([change(3, "b1", 16)], 300)
			space.addRate("acc-ben", 5, 1)
			space.addRate("acc-ben", 9, 1)
			space.prune({ historyBefore: 200, rateBeforeMinute: 6 })
			expect(space.history(-1, 0, 10).map((h) => h.seq)).toEqual([2])
			expect(space.meta()?.bytes).toBe(112 - 64)
			expect(space.rateBuckets("acc-ben", 0)).toEqual([{ minute: 9, count: 1 }])
		})

		test("a lapsed tombstone is stored as written, and the log stays", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.deleteSpace({ kind: "lapsed", at: 500 })
			expect(space.tombstone()).toEqual({ kind: "lapsed", at: 500 })
			expect(space.logEntries(-1, 10)).toHaveLength(1)
		})
	})
}
