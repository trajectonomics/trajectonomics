import { describe, expect, test } from "bun:test"
import type { StoredChange } from "@trajectonomics/relay/core"
import { utf8 } from "@trajectonomics/sync-core"
import { markerOf } from "./constants"
import { aSim } from "./fixture"
import { createRelay, storeOf } from "./relay"
import { pushRecord } from "./relay-calls"
import type { Sim } from "./sim-types"
import type { Bug } from "./types"

const SEED = 1
type Seen = { readonly space: number; readonly change: StoredChange }

/** A run over the same world whose relay records each acknowledged change in `seen`, and decrypts none. */
function simWith(bug: Bug | undefined, seen: Seen[]): Sim {
	const base = aSim(SEED)
	const relay = createRelay({
		seed: SEED,
		world: base.world,
		marker: markerOf(SEED),
		...(bug === undefined ? {} : { bug }),
		onAccept: (space, change) => {
			seen.push({ space, change })
		},
	})
	return { ...base, relay }
}

describe("the storage wrapper", () => {
	test("a marker in a stored ciphertext is reported as a leak", () => {
		const sim = simWith(undefined, [])
		const marked = utf8(sim.marker.padEnd(64, "x"))
		expect(pushRecord(sim, "n-1", 0, marked).reply.status).toBe(200)
		expect(sim.relay.leaks).toEqual(["space 0 seq 1"])
	})

	test("a run with no bug stores every change it acknowledges", () => {
		const sim = simWith(undefined, [])
		for (const id of ["a", "b", "c"]) expect(pushRecord(sim, id, 0).reply.status).toBe(200)
		expect(
			storeOf(sim.relay, 0)
				.changesAfter(0, 10)
				.map((change) => change.seq),
		).toEqual([1, 2, 3])
	})

	test("drop-ack acknowledges the third change without storing it, and the next push gets a fresh seq", () => {
		const sim = simWith("drop-ack", [])
		const store = () => storeOf(sim.relay, 0)
		expect(pushRecord(sim, "a", 0).reply.body).toEqual({ seqs: [1] })
		expect(pushRecord(sim, "b", 0).reply.body).toEqual({ seqs: [2] })
		const third = pushRecord(sim, "c", 0)
		expect(third.reply.body).toEqual({ seqs: [3] })
		expect(store().current(String(third.wire["blind_id"]))).toBeUndefined()
		expect(
			store()
				.changesAfter(0, 10)
				.map((change) => change.seq),
		).toEqual([1, 2])
		const fourth = pushRecord(sim, "d", 0)
		expect(fourth.reply.body).toEqual({ seqs: [4] })
		expect(store().current(String(fourth.wire["blind_id"]))?.seq).toBe(4)
		expect(sim.relay.counts.accepted).toBe(4)
	})

	test("the oracle's hook sees every acknowledged change, the dropped one included", () => {
		const seen: Seen[] = []
		const sim = simWith("drop-ack", seen)
		for (const id of ["a", "b", "c"]) pushRecord(sim, id, 0)
		expect(seen.map((entry) => entry.change.seq)).toEqual([1, 2, 3])
		expect(seen.every((entry) => entry.space === 0)).toBe(true)
	})
})
