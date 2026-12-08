import { describe, expect, test } from "bun:test"
import type { RecordState } from "@trajectonomics/sync-core"
import { signedChange } from "./signed"
import { startEngine } from "./start"
import { LATER, pageOf, run, UNSEEN_HEAD } from "./support"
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
})
