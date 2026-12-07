import { describe, expect, test } from "bun:test"
import { aSim, signedChange } from "./fixture"
import { handleRelay, type Request } from "./relay"
import { storeRow } from "./relay-store"
import { createSim } from "./sim"

const note = (id: string, body: string, clock: string) => ({
	type: "note",
	id,
	fields: { body: [body, clock] as const },
})
const clock = `0000000000010000${"0123456789abcdef"}`
const push = (author: string, changes: readonly unknown[], id = "p1"): Request => ({
	id,
	op: "push",
	space: 0,
	author,
	push: { changes },
})

describe("the model relay", () => {
	test("a push is all or nothing, and stores each change under its next seq", () => {
		const sim = aSim(1)
		const a = signedChange(sim, 0, 0, note("n-1", "a", clock))
		const b = signedChange(sim, 0, 0, note("n-2", "b", clock))
		const reply = handleRelay(sim.relay, push("acc-0", [a.wire, b.wire]), 1)
		expect(reply).toEqual({ status: 200, body: { seqs: [1, 2] } })
		expect(sim.relay.spaces[0]?.rows.size).toBe(2)
	})

	test("a stale base answers 409 with the stale blind ids and stores nothing from that push", () => {
		const sim = aSim(1)
		const first = signedChange(sim, 0, 0, note("n-1", "a", clock))
		handleRelay(sim.relay, push("acc-0", [first.wire]), 1)
		const stale = signedChange(sim, 0, 0, note("n-1", "again", clock), { baseSeq: 0 })
		const fresh = signedChange(sim, 0, 0, note("n-9", "new", clock), { baseSeq: 0 })
		const reply = handleRelay(sim.relay, push("acc-0", [fresh.wire, stale.wire], "p2"), 2)
		expect(reply.status).toBe(409)
		expect((reply.body as { stale: string[] }).stale.length).toBe(1)
		expect(sim.relay.spaces[0]?.seq).toBe(1)
		expect(sim.relay.spaces[0]?.rows.size).toBe(1)
		expect(sim.relay.conflicts).toBe(1)
	})

	test("a non-writer, a forged signature and an unknown author are refused", () => {
		const sim = aSim(1)
		const change = signedChange(sim, 0, 0, note("n-1", "a", clock))
		expect(handleRelay(sim.relay, push("acc-99", [change.wire]), 1).status).toBe(403)
		const wireCiphertext = String(change.wire["ciphertext"])
		const tampered = { ...change.wire, ciphertext: `${wireCiphertext.slice(0, -2)}AA` }
		expect(handleRelay(sim.relay, push("acc-0", [tampered]), 1).status).toBe(400)
		expect(sim.relay.spaces[0]?.seq).toBe(0)
	})

	test("bytes that carry the run's marker are reported as a leak", () => {
		const sim = aSim(1)
		const space = sim.relay.spaces[0]
		if (space === undefined) throw new Error("the world has no space 0")
		const ciphertext = new Uint8Array(64)
		ciphertext.set(new TextEncoder().encode(`${sim.marker}1`), 0)
		const row = {
			blind: new Uint8Array(16),
			seq: 1,
			author: "acc-0",
			epoch: 1,
			logHead: new Uint8Array(32),
			ciphertext,
			signature: new Uint8Array(64),
			ackTick: 1,
		}
		storeRow(sim.relay, space, row)
		expect(sim.relay.leaks.length).toBe(1)
	})

	test("drop-ack acknowledges the third change and stores none of it", () => {
		const sim = createSim(1, "drop-ack")
		const changes = ["n-1", "n-2", "n-3"].map((id) => signedChange(sim, 0, 0, note(id, id, clock)))
		const reply = handleRelay(
			sim.relay,
			push(
				"acc-0",
				changes.map((change) => change.wire),
			),
			1,
		)
		expect(reply).toEqual({ status: 200, body: { seqs: [1, 2, 3] } })
		expect(sim.relay.spaces[0]?.rows.size).toBe(2)
		expect(sim.acked.length).toBe(3)
	})

	test("a pull returns the rows after the cursor, in seq order, one page at a time", () => {
		const sim = aSim(1)
		const changes = ["n-1", "n-2", "n-3"].map((id) => signedChange(sim, 0, 0, note(id, id, clock)))
		handleRelay(
			sim.relay,
			push(
				"acc-0",
				changes.map((change) => change.wire),
			),
			1,
		)
		const pull = (
			cursor: number,
		): {
			readonly page: {
				readonly changes: { seq: number }[]
				readonly cursor: number
				readonly more: boolean
			}
		} =>
			handleRelay(
				sim.relay,
				{ id: "q", op: "pull", space: 0, author: "acc-0", logAfter: 0, pull: { cursor, limit: 2 } },
				2,
			).body as {
				readonly page: {
					readonly changes: { readonly seq: number }[]
					readonly cursor: number
					readonly more: boolean
				}
			}
		const first = pull(0)
		expect(first.page.changes.map((row) => row.seq)).toEqual([1, 2])
		expect(first.page.more).toBe(true)
		expect(first.page.cursor).toBe(2)
		const second = pull(2)
		expect(second.page.changes.map((row) => row.seq)).toEqual([3])
		expect(second.page.more).toBe(false)
	})

	test("a caller that is not a member of the space gets 403 on pull", () => {
		const sim = aSim(1)
		const reply = handleRelay(
			sim.relay,
			{
				id: "q",
				op: "pull",
				space: 0,
				author: "acc-99",
				logAfter: 0,
				pull: { cursor: 0, limit: 5 },
			},
			1,
		)
		expect(reply.status).toBe(403)
	})
})
