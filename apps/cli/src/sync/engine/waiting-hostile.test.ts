import { describe, expect, test } from "bun:test"
import type { RecordState } from "@trajectonomics/sync-core"
import { MAX_WAITING } from "./check"
import { startFromSnapshot } from "./restore"
import { signedChange } from "./signed"
import { snapshotOf } from "./snapshot"
import { startEngine } from "./start"
import { FUTURE_CLOCK, LATER, pageOf, run, UNSEEN_HEAD } from "./support"
import { baseStart } from "./vector-start.test-helper"

const ZED = "acc-zed"

const memo = (id: string, text: string, clock = LATER): RecordState => ({
	type: "transaction",
	id,
	fields: { memo: [text, clock] },
})

/** What a hostile relay can do with the waiting list (ADR-0095 §8): it can't park a record, and an old copy never outlives a newer change. */
describe("waiting changes against a hostile relay", () => {
	test("a change from an author the log never listed, at a head it invented, is refused for good", async () => {
		const base = baseStart()
		const state = startEngine({ ...base, dirty: [{ type: "transaction", id: "t1" }] })
		const invented = {
			...signedChange({ seq: 5, record: memo("t1", "x"), start: base, logHead: UNSEEN_HEAD }),
			author: ZED,
		}
		const [after, page] = await run(state, { relay: "pull", response: pageOf([invented]) })
		expect(page.verdicts).toEqual([{ verdict: "refused", seq: 5, problem: "not-a-writer" }])
		expect(after.waiting).toEqual([])
		const [, prepared] = await run(after, { client: "prepare-push" })
		expect(prepared.push?.keys).toEqual([{ type: "transaction", id: "t1" }])
	})

	test("a newer change for the same blind id drops the older waiting copy", async () => {
		const base = baseStart()
		const state = startEngine(base)
		const logHead = state.logState.head
		const older = signedChange({ seq: 5, record: memo("t1", "x"), start: base, logHead, epoch: 2 })
		const newer = signedChange({ seq: 6, record: memo("t1", "y", LATER), start: base, logHead })
		const [parked] = await run(state, { relay: "pull", response: pageOf([older]) })
		expect(parked.waiting.map((item) => item.seq)).toEqual([5])
		const [after] = await run(parked, { relay: "pull", response: pageOf([newer]) })
		expect(after.waiting).toEqual([])
	})

	test("the waiting list stops at its cap, and a change past it is refused for good", async () => {
		const base = baseStart()
		const state = startEngine(base)
		const logHead = state.logState.head
		const one = signedChange({ seq: 5, record: memo("t1", "x"), start: base, logHead, epoch: 2 })
		const [parked] = await run(state, { relay: "pull", response: pageOf([one]) })
		const snapshot = snapshotOf(parked)
		const [item] = snapshot.waiting
		if (item === undefined) throw new Error("nothing waited")
		const full = startFromSnapshot(
			{ ...snapshot, waiting: Array.from({ length: MAX_WAITING }, () => item) },
			{ x25519: base.x25519, keys: base.keys },
		)
		const extra = signedChange({ seq: 6, record: memo("t2", "y"), start: base, logHead, epoch: 2 })
		const [after, page] = await run(full, { relay: "pull", response: pageOf([extra]) })
		expect(page.verdicts).toEqual([{ verdict: "refused", seq: 6, problem: "unknown-epoch" }])
		expect(after.waiting.length).toBe(MAX_WAITING)
		expect(after.waiting.some((waiting) => waiting.seq === 6)).toBe(false)
	})

	test("a newer change for the same blind id drops an older quarantined copy", async () => {
		const base = baseStart()
		const state = startEngine(base)
		const logHead = state.logState.head
		const future: RecordState = {
			type: "transaction",
			id: "t1",
			fields: { memo: ["z", FUTURE_CLOCK] },
		}
		const ahead = signedChange({ seq: 5, record: future, start: base, logHead })
		const newer = signedChange({ seq: 6, record: memo("t1", "y"), start: base, logHead })
		const [held] = await run(state, { relay: "pull", response: pageOf([ahead]) })
		expect(held.quarantined.map((item) => item.seq)).toEqual([5])
		const [after] = await run(held, { relay: "pull", response: pageOf([newer]) })
		expect(after.quarantined).toEqual([])
	})
})
