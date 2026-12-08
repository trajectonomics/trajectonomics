import { expect, test } from "bun:test"
import { createMemoryStorage } from "../memory/index"
import { maintain } from "./maintain"
import { DEFAULT_CONFIG } from "./request"
import { change, envelopes, first, metaAt } from "./storage-contract-fixtures"
import { SPACE_ID } from "./test-people"

const DAY = 86_400_000

/** One history row, replaced at `200`, and one rate bucket at minute 1. */
function seeded() {
	const storage = createMemoryStorage()
	const space = storage.space(SPACE_ID)
	space.create(metaAt(0, 0), first?.entry as never, envelopes)
	space.writeChanges([change(1, "b1")], 100)
	space.writeChanges([change(2, "b1")], 200)
	space.addRate("acc-ben", 1, 1)
	return storage
}

test("maintain prunes history against now by default", () => {
	const storage = seeded()
	maintain(storage, 200 + 30 * DAY + 1, DEFAULT_CONFIG)
	expect(storage.space(SPACE_ID).history(-1, 0, 10)).toEqual([])
})

test("maintain ages history by historyNow, so paused days keep a row", () => {
	const storage = seeded()
	maintain(storage, 200 + 30 * DAY + 1, DEFAULT_CONFIG, { historyNow: 200 + 1 })
	expect(
		storage
			.space(SPACE_ID)
			.history(-1, 0, 10)
			.map((row) => row.seq),
	).toEqual([1])
})

test("maintain still cuts rate buckets by now when historyNow is given", () => {
	const storage = seeded()
	maintain(storage, 200 + 30 * DAY + 1, DEFAULT_CONFIG, { historyNow: 200 + 1 })
	expect(storage.space(SPACE_ID).rateBuckets("acc-ben", 0)).toEqual([])
})
