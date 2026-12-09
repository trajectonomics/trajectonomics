import { describe, expect, test } from "bun:test"
import type { RecordState } from "@trajectonomics/sync-core"
import type { EngineStart } from "./input"
import { signedChange } from "./signed"
import { startEngine } from "./start"
import { BASE_CLOCK, LATER, pageOf, run } from "./support"
import { baseStart } from "./vector-start.test-helper"

const GEN_A = "a".repeat(32)
const GEN_B = "b".repeat(32)

/** Six records, so one writer's single change stays under the mass-change hold and applies. */
const sixRecords = (start: EngineStart): RecordState[] => [
	...start.records,
	...[3, 4, 5, 6].map(
		(n): RecordState => ({
			type: "transaction",
			id: `t${n}`,
			fields: { amount: [n * 100, BASE_CLOCK], memo: [`m${n}`, BASE_CLOCK] },
		}),
	),
]

const withDirtyT1 = (start: EngineStart): EngineStart => ({
	...start,
	dirty: [{ type: "transaction", id: "t1" }],
})

const t1Change = (start: EngineStart, head: string) =>
	signedChange({
		seq: 5,
		record: {
			type: "transaction",
			id: "t1",
			fields: { amount: [999, LATER], memo: ["pulled", LATER] },
		},
		start,
		logHead: head,
	})

describe("a new generation drops the push-side state", () => {
	test("relaySeqs: a restart clears the seqs a pull set, so the next push bases on 0", async () => {
		const start = withDirtyT1({ ...baseStart(), generation: GEN_A, records: [] })
		const withRecords = { ...start, records: sixRecords(baseStart()) }
		const state = startEngine(withRecords)
		const wire = t1Change(withRecords, state.logState.head)
		const [pulled, out] = await run(state, { relay: "pull", response: pageOf([wire]) })
		expect(out.verdicts).toEqual([{ verdict: "applied", seq: 5 }])
		expect([...pulled.relaySeqs.values()]).toEqual([5])
		const [restarted] = await run(pulled, { relay: "generation", generation: GEN_B })
		expect(restarted.relaySeqs.size).toBe(0)
		const [, push] = await run(restarted, { client: "prepare-push" })
		expect(push.push?.changes).toHaveLength(1)
		expect(push.push?.changes[0]?.base_seq).toBe(0)
	})

	test("restore: the next finished sync marks dirty every record the relay did not return", async () => {
		const start = { ...baseStart(), generation: "aa", lastAppliedSeq: 4 }
		const restored = await run(startEngine(start), { relay: "generation", generation: "bb" })
		expect(restored[0].highestSeq).toBe(0)
		expect(restored[0].lastAppliedSeq).toBe(0)
		const [after, out] = await run(restored[0], { relay: "pull", response: pageOf([], false, 0) })
		expect(out.verdicts).toEqual([])
		expect([...after.dirty.values()].map((record) => record.id).sort()).toEqual(["t1", "t2"])
		expect(after.restore).toBeUndefined()
	})

	test("batch: a batch prepared before the restart is dropped, so its answer is refused", async () => {
		const start = withDirtyT1({ ...baseStart(), generation: GEN_A })
		const [prepared] = await run(startEngine(start), { client: "prepare-push" })
		expect(prepared.batch).toBeDefined()
		const [restarted] = await run(prepared, { relay: "generation", generation: GEN_B })
		expect(restarted.batch).toBeUndefined()
		const [, out] = await run(restarted, { relay: "push-accepted", seqs: [7] })
		expect(out.verdicts).toEqual([{ verdict: "refused", problem: "bad-push-response" }])
	})

	test("cleanSincePush: true after a finished sync, false after the restart", async () => {
		const start = { ...baseStart(), generation: GEN_A }
		const withRecords = { ...start, records: sixRecords(baseStart()) }
		const state = startEngine(withRecords)
		const wire = t1Change(withRecords, state.logState.head)
		const [pulled, out] = await run(state, { relay: "pull", response: pageOf([wire]) })
		expect(out.verdicts).toEqual([{ verdict: "applied", seq: 5 }])
		expect(pulled.cleanSincePush).toBe(true)
		const [restarted] = await run(pulled, { relay: "generation", generation: GEN_B })
		expect(restarted.cleanSincePush).toBe(false)
	})
})
