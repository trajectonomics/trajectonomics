import { describe, expect, test } from "bun:test"
import { type LogEntry, replayLog } from "@trajectonomics/sync-core"
import { aSim, logOf } from "./fixture"
import { newMemo, replayMemo } from "./memo"

/** Seed 3's space 0 has a genesis log of three entries: the owner's, then two `add`s. */
function threeEntries(): { log: LogEntry[]; spaceId: string } {
	const log = logOf(aSim(3), 0)
	if (log.length < 3) throw new Error(`seed 3 space 0 has ${log.length} entries, not 3`)
	return { log, spaceId: log[0]?.space_id ?? "" }
}

/** The log with entry `at`'s signature broken, so `replayLog` refuses it there. */
function brokenAt(log: readonly LogEntry[], at: number): LogEntry[] {
	return log.map((entry, index) =>
		index === at ? { ...entry, signature: "00".repeat(64) } : entry,
	)
}

describe("the replay memo extends a memoised prefix with replayLog's own verdict", () => {
	test("an ok prefix, then the whole log", () => {
		const { log, spaceId } = threeEntries()
		for (let prefix = 1; prefix < log.length; prefix++) {
			const memo = newMemo()
			replayMemo(memo, log.slice(0, prefix), spaceId)
			expect(replayMemo(memo, log, spaceId)).toEqual(replayLog(log, { spaceId }))
		}
	})

	test("an ok prefix, then a log broken among the new entries or in the prefix", () => {
		const { log, spaceId } = threeEntries()
		for (let prefix = 1; prefix < log.length; prefix++) {
			for (let at = 0; at < log.length; at++) {
				const memo = newMemo()
				replayMemo(memo, log.slice(0, prefix), spaceId)
				const broken = brokenAt(log, at)
				const expected = replayLog(broken, { spaceId })
				expect(expected.ok).toBe(false)
				expect(replayMemo(memo, broken, spaceId)).toEqual(expected)
			}
		}
	})

	test("a refused prefix, then a longer log", () => {
		const { log, spaceId } = threeEntries()
		for (let prefix = 1; prefix < log.length; prefix++) {
			for (let at = 0; at < prefix; at++) {
				const memo = newMemo()
				const broken = brokenAt(log, at)
				expect(replayMemo(memo, broken.slice(0, prefix), spaceId).ok).toBe(false)
				expect(replayMemo(memo, broken, spaceId)).toEqual(replayLog(broken, { spaceId }))
			}
		}
	})

	test("two logs that share a prefix and differ at the last entry", () => {
		const { log, spaceId } = threeEntries()
		const memo = newMemo()
		replayMemo(memo, log.slice(0, 2), spaceId)
		expect(replayMemo(memo, log, spaceId)).toEqual(replayLog(log, { spaceId }))
		const other = brokenAt(log, 2)
		expect(replayMemo(memo, other, spaceId)).toEqual(replayLog(other, { spaceId }))
		expect(replayMemo(memo, log, spaceId).ok).toBe(true)
	})

	test("a log that extends no memoised one, and the empty log", () => {
		const { log, spaceId } = threeEntries()
		const memo = newMemo()
		replayMemo(memo, log.slice(0, 2), spaceId)
		const skipped = [log[0], log[2]] as LogEntry[]
		const expected = replayLog(skipped, { spaceId })
		expect(expected.ok).toBe(false)
		expect(replayMemo(memo, skipped, spaceId)).toEqual(expected)
		expect(replayMemo(memo, [], spaceId)).toEqual(replayLog([], { spaceId }))
	})
})
