import { describe, expect, test } from "bun:test"
import type { Storage } from "./ports"
import { change, envelopes, first, metaAt } from "./storage-contract-fixtures"
import { SPACE_ID } from "./test-people"

/** The cuts history and rate buckets are made at: each is inclusive on the side that keeps, and `history_id` never repeats. */
export function contractPruning(makeStorage: () => Storage): void {
	describe("the cuts of history and rate buckets", () => {
		test("history with a since is strictly after it: a row replaced at exactly since is left out", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.writeChanges([change(1, "b1")], 100)
			space.writeChanges([change(2, "b1")], 200)
			expect(space.history(200, 0, 10)).toEqual([])
			expect(space.history(199, 0, 10).map((h) => h.seq)).toEqual([1])
		})

		test("prune keeps a row replaced at exactly historyBefore, and a bucket at exactly rateBeforeMinute", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.writeChanges([change(1, "b1", 64)], 100)
			space.writeChanges([change(2, "b1", 64)], 200)
			space.addRate("acc-ben", 5, 1)
			space.addRate("acc-ben", 6, 1)
			space.prune({ historyBefore: 200, rateBeforeMinute: 6 })
			expect(space.history(-1, 0, 10).map((h) => h.seq)).toEqual([1])
			expect(space.meta()?.bytes).toBe(128)
			expect(space.rateBuckets("acc-ben", 0)).toEqual([{ minute: 6, count: 1 }])
		})

		test("history_id starts above 0 and is never handed out twice, even after a prune", () => {
			const storage = makeStorage()
			const space = storage.space(SPACE_ID)
			space.create(metaAt(0, 0), first?.entry as never, envelopes)
			space.writeChanges([change(1, "b1")], 100)
			space.writeChanges([change(2, "b1")], 200)
			space.writeChanges([change(3, "b1")], 300)
			const issued = space.history(-1, 0, 10).map((h) => h.history_id)
			expect(Math.min(...issued)).toBeGreaterThan(0)
			space.prune({ historyBefore: 10_000, rateBeforeMinute: 0 })
			expect(space.history(-1, 0, 10)).toEqual([])
			space.writeChanges([change(4, "b1")], 400)
			const next = space.history(-1, 0, 10).map((h) => h.history_id)
			expect(next).toHaveLength(1)
			expect(Math.min(...next)).toBeGreaterThan(Math.max(...issued))
		})
	})
}
