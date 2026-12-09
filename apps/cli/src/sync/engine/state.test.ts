import { describe, expect, test } from "bun:test"
import { type RecordState, stateHash, toHex } from "@trajectonomics/sync-core"
import type { Input } from "./input"
import type { WireChange } from "./output"
import { pullOf, signedChange } from "./signed"
import { snapshotOf } from "./snapshot"
import { startEngine } from "./start"
import { anaSeed, BASE_CLOCK, LATER, pageOf, run, snapshotText } from "./support"
import { baseStart } from "./vector-start.test-helper"

const device = (id: string, hash: string): RecordState => ({
	type: "sync.device",
	id,
	fields: {
		point: [0, BASE_CLOCK],
		state_hash: [hash, BASE_CLOCK],
		generation: [null, BASE_CLOCK],
	},
})

describe("device comparison", () => {
	test("compare records the point only when it moves, and counts the peers that agree", async () => {
		const base = baseStart()
		const hash = toHex(stateHash(base.records))
		const peers = [device("00000000000000b0", hash), device("00000000000000c0", "00")]
		const state = startEngine({
			...base,
			records: [...base.records, ...peers],
			cleanSincePush: true,
		})
		const [written, first] = await run(state, { client: "compare" })
		expect(first.comparison).toEqual({ agree: 1, disagree: ["00000000000000c0"] })
		expect(first.changed.map((record) => record.type)).toEqual(["sync.device"])
		expect(written.dirty.size).toBe(1)
		const again = await run(written, { client: "compare" })
		expect(again[1].comparison).toBeUndefined()

		const prepared = await run(written, { client: "prepare-push" })
		const wire = prepared[1].push?.changes[0] as WireChange
		const accepted = await run(prepared[0], { relay: "push-accepted", seqs: [5] })
		const echoed = await run(accepted[0], { relay: "pull", response: pageOf([pullOf(wire, 5)]) })
		expect(echoed[1].verdicts).toEqual([{ verdict: "applied", seq: 5 }])
		const settled = await run(echoed[0], { client: "compare" })
		expect(settled[0].dirty.size).toBe(0)
		expect(settled[1].comparison).toEqual({ agree: 1, disagree: ["00000000000000c0"] })
	})
})

describe("device comparison after a restore", () => {
	test("compare rewrites sync.device when only the generation moved", async () => {
		const base = baseStart()
		const own: RecordState = {
			type: "sync.device",
			id: base.deviceId ?? "",
			fields: {
				point: [0, BASE_CLOCK],
				state_hash: ["00", BASE_CLOCK],
				generation: ["aa".repeat(16), BASE_CLOCK],
			},
		}
		const state = startEngine({
			...base,
			records: [...base.records, own],
			generation: "bb".repeat(16),
			cleanSincePush: true,
		})
		const [written, out] = await run(state, { client: "compare" })
		const rewritten = out.changed.find((record) => record.type === "sync.device")
		expect(rewritten?.fields["generation"]?.[0]).toBe("bb".repeat(16))
		expect(written.dirty.size).toBe(1)
	})
})

describe("immutability and secrecy", () => {
	test("step never changes the state it is given, and a snapshot holds no key or seed", async () => {
		const base = baseStart()
		const state = startEngine({ ...base, dirty: [{ type: "transaction", id: "t1" }] })
		const before = snapshotText(state)
		const memo: RecordState = { type: "transaction", id: "t1", fields: { memo: ["x", LATER] } }
		const wire = signedChange({ seq: 5, record: memo, start: base, logHead: state.logState.head })
		const held = await run(state, { relay: "pull", response: pageOf([wire]) })
		expect(held[0].held.length).toBe(1)
		await run(state, { client: "prepare-push" })
		await run(state, { client: "approve" })
		expect(snapshotText(state)).toBe(before)
		const keys = base.keys[0]
		for (const secret of [keys?.spaceKey, keys?.indexKey, base.x25519, toHex(anaSeed())]) {
			expect(before).not.toContain(secret ?? "")
		}
		expect(JSON.parse(before)).toEqual(snapshotOf(state))
	})
})

describe("hostile and impossible inputs", () => {
	test("an edit the clock cannot take leaves the state as it was, and says why", async () => {
		const state = startEngine(baseStart())
		const before = snapshotText(state)
		const edit: Input = {
			client: "edit",
			type: "transaction",
			id: "t1",
			field: "memo",
			value: "x",
			atMs: -1,
		}
		const [after, output] = await run(state, edit)
		expect(output.verdicts).toEqual([{ verdict: "refused", problem: "invalid-input" }])
		expect(after).toBe(state)
		expect(snapshotText(after)).toBe(before)
	})

	test("a hostile input gets a verdict, never a throw", async () => {
		const state = startEngine(baseStart())
		const hostile: Input[] = [
			{ relay: "pull", response: null },
			{ relay: "pull", response: { changes: [{ seq: "x" }], cursor: 1, more: false } },
			{ relay: "log", entries: "nope" },
			{ relay: "envelope", epoch: 9, envelope: 5 },
			{ relay: "bundle", bundle: { version: 1 } },
			{ relay: "deletion", notice: {} as never },
			{ relay: "push-accepted", seqs: [1, 2] },
		]
		for (const input of hostile) {
			const [, output] = await run(state, input)
			expect(output.verdicts.length).toBeGreaterThan(0)
		}
	})
})
