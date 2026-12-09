import { describe, expect, test } from "bun:test"
import type { RecordState } from "@trajectonomics/sync-core"
import { signedChange } from "./signed"
import { startEngine } from "./start"
import { FUTURE_CLOCK, LATER, NOW_MS, pageOf, run } from "./support"
import { baseStart } from "./vector-start.test-helper"

const TXN_T1 = JSON.stringify(["transaction", "t1"])
const DAY_MS = 86_400_000

describe("storage generation", () => {
	test("a new generation restarts from seq 0, marks what the relay lacks, and is not a rolled-back pull", async () => {
		const start = { ...baseStart(), generation: "aa".repeat(16), lastAppliedSeq: 4 }
		const restored = await run(startEngine(start), {
			relay: "generation",
			generation: "bb".repeat(16),
		})
		expect(restored[0].highestSeq).toBe(0)
		expect(restored[0].lastAppliedSeq).toBe(0)
		const [after, out] = await run(restored[0], { relay: "pull", response: pageOf([], false, 0) })
		expect(out.verdicts).toEqual([])
		expect([...after.dirty.values()].map((record) => record.id).sort()).toEqual(["t1", "t2"])
		expect(after.restore).toBeUndefined()
	})

	test("a malformed generation is refused, and the recorded one is unchanged", async () => {
		const recorded = "aa".repeat(16)
		const start = { ...baseStart(), generation: recorded, lastAppliedSeq: 4 }
		for (const malformed of [
			recorded.toUpperCase(),
			"bb".repeat(16).slice(0, 31),
			"g".repeat(32),
			"bb".repeat(16) + "0",
			"",
		]) {
			const [after, out] = await run(startEngine(start), {
				relay: "generation",
				generation: malformed,
			})
			expect(out.verdicts).toEqual([{ verdict: "refused", problem: "bad-generation" }])
			expect(after.generation).toBe(recorded)
			expect(after.highestSeq).toBe(4)
		}
	})
})

describe("quarantine and recheck", () => {
	test("a quarantined change waits for a recheck, and a recheck releases it once the clock catches up", async () => {
		const base = baseStart()
		const future: RecordState = {
			type: "transaction",
			id: "t9",
			fields: { amount: [900, FUTURE_CLOCK], memo: ["late", FUTURE_CLOCK] },
		}
		const wire = signedChange({
			seq: 5,
			record: future,
			start: base,
			logHead: startEngine(base).logState.head,
		})
		const [held, page] = await run(startEngine(base), { relay: "pull", response: pageOf([wire]) })
		expect(page.verdicts).toEqual([{ verdict: "refused", seq: 5, problem: "clock-ahead" }])
		expect(held.quarantined.map((item) => item.seq)).toEqual([5])
		const early = await run(held, { client: "recheck" }, NOW_MS)
		expect(early[1].verdicts).toEqual([])
		expect(early[0].quarantined.length).toBe(1)
		const late = await run(early[0], { client: "recheck" }, NOW_MS + 2 * DAY_MS)
		expect(late[1].verdicts).toEqual([{ verdict: "applied", seq: 5 }])
		expect(late[0].quarantined.length).toBe(0)
		expect(late[0].records.has(JSON.stringify(["transaction", "t9"]))).toBe(true)
	})
})

describe("approve", () => {
	test("a held change applies only on approve", async () => {
		const base = baseStart()
		const state = startEngine(base)
		const memo: RecordState = {
			type: "transaction",
			id: "t1",
			fields: { memo: ["changed", LATER] },
		}
		const wire = signedChange({ seq: 5, record: memo, start: base, logHead: state.logState.head })
		const [held, page] = await run(state, { relay: "pull", response: pageOf([wire]) })
		expect(page.verdicts).toEqual([{ verdict: "held", seq: 5 }])
		expect(held.held.map((item) => item.seq)).toEqual([5])
		expect(held.records.get(TXN_T1)?.fields["memo"]?.[0]).toBe("rice")
		const [approved, out] = await run(held, { client: "approve" })
		expect(out.verdicts).toEqual([{ verdict: "applied", seq: 5 }])
		expect(approved.held.length).toBe(0)
		expect(approved.records.get(TXN_T1)?.fields["memo"]?.[0]).toBe("changed")
		expect(out.changed.map((record) => record.id)).toEqual(["t1"])
	})
})
