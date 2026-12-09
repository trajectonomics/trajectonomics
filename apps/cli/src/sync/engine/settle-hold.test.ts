import { describe, expect, test } from "bun:test"
import type { RecordState } from "@trajectonomics/sync-core"
import { signedChange } from "./signed"
import { startEngine } from "./start"
import { ANA_DEVICE, BASE_CLOCK, LATER, pageOf, run } from "./support"
import { baseStart } from "./vector-start.test-helper"

/** The `sync.*` records a small space holds beside its two transactions: six records in all. */
function syncRecords(): RecordState[] {
	return [
		{
			type: "sync.device",
			id: ANA_DEVICE,
			fields: { point: [0, BASE_CLOCK], state_hash: ["00", BASE_CLOCK] },
		},
		{ type: "sync.space", id: "space", fields: { name: ["Plan", BASE_CLOCK] } },
		{ type: "sync.card", id: "acc-ana", fields: { name: ["Ana", BASE_CLOCK] } },
		{ type: "sync.card", id: "acc-bo", fields: { name: ["Bo", BASE_CLOCK] } },
	]
}

describe("the hold over a small space", () => {
	test("a sync.* change beside a real change never counts toward the hold (ADR 0002, decision 4)", async () => {
		const base = { ...baseStart(), records: [...baseStart().records, ...syncRecords()] }
		const state = startEngine(base)
		const device: RecordState = {
			type: "sync.device",
			id: ANA_DEVICE,
			fields: { point: [7, LATER], state_hash: ["ff", LATER] },
		}
		const memo: RecordState = {
			type: "transaction",
			id: "t1",
			fields: { memo: ["changed", LATER] },
		}
		const head = state.logState.head
		const page = pageOf([
			signedChange({ seq: 5, record: device, start: base, logHead: head }),
			signedChange({ seq: 6, record: memo, start: base, logHead: head }),
		])
		const [settled, out] = await run(state, { relay: "pull", response: page })
		expect(out.verdicts).toEqual([
			{ verdict: "applied", seq: 5 },
			{ verdict: "applied", seq: 6 },
		])
		expect(settled.held).toEqual([])
		expect(settled.records.get(JSON.stringify(["transaction", "t1"]))?.fields["memo"]?.[0]).toBe(
			"changed",
		)
		expect(
			settled.records.get(JSON.stringify(["sync.device", ANA_DEVICE]))?.fields["point"]?.[0],
		).toBe(7)
	})
})
