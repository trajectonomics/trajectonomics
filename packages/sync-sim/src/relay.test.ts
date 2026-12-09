import { describe, expect, test } from "bun:test"
import type { LogEntry } from "@trajectonomics/sync-core"
import { aSim } from "./fixture"
import { storeOf } from "./relay"
import { callRelay, pushRecord } from "./relay-calls"

const SEED = 1

type Page = { readonly changes: readonly { readonly seq: number; readonly ciphertext: string }[] }

describe("the relay that runs the simulator", () => {
	test("setup creates every space, and each space's log is the world's genesis log", () => {
		const sim = aSim(SEED)
		for (const space of sim.world.spaces) {
			const stored: LogEntry[] = storeOf(sim.relay, space.index).logEntries(-1, 1000)
			expect(JSON.stringify(stored)).toBe(JSON.stringify(space.log))
		}
		expect(sim.relay.generations).toHaveLength(sim.world.spaces.length)
	})

	test("a push is stored, and a pull after it returns the change", () => {
		const sim = aSim(SEED)
		const pushed = pushRecord(sim, "n-1", 0)
		expect(pushed.reply.status).toBe(200)
		const pulled = callRelay(sim, {
			method: "POST",
			op: "pull",
			body: { cursor: 0, limit: 50 },
		})
		expect(pulled.status).toBe(200)
		const page = pulled.body as Page
		expect(page.changes.map((change) => change.seq)).toEqual([1])
		expect(page.changes[0]?.ciphertext).toBe(String(pushed.wire["ciphertext"]))
	})

	test("a stale base_seq is a 409 and counts one conflict", () => {
		const sim = aSim(SEED)
		expect(pushRecord(sim, "n-1", 0).reply.status).toBe(200)
		expect(pushRecord(sim, "n-1", 0).reply.status).toBe(409)
		expect(sim.relay.counts.conflicts).toBe(1)
	})

	test("every space answer carries the generation the space was created with", () => {
		const sim = aSim(SEED)
		const created = String(sim.relay.generations[0])
		expect(created).toMatch(/^[0-9a-f]{32}$/)
		const answers = [
			pushRecord(sim, "n-1", 0).reply,
			callRelay(sim, { method: "POST", op: "pull", body: { cursor: 0, limit: 50 } }),
			callRelay(sim, { method: "GET", op: "log" }),
		]
		for (const answer of answers) expect(answer.generation).toBe(created)
	})

	test("a log read without after returns every entry, and with after only the later ones", () => {
		const sim = aSim(SEED)
		const log = sim.world.spaces[0]?.log ?? []
		const all = callRelay(sim, { method: "GET", op: "log" })
		const everything = all.body as { readonly entries: readonly LogEntry[] }
		expect(everything.entries.map((entry) => entry.n)).toEqual(log.map((entry) => entry.n))
		const later = callRelay(sim, { method: "GET", op: "log", query: { after: "0" } })
		const after = later.body as { readonly entries: readonly LogEntry[] }
		expect(after.entries.map((entry) => entry.n)).toEqual(log.slice(1).map((entry) => entry.n))
	})

	test("a pull by a stranger is refused without a change", () => {
		const sim = aSim(SEED)
		expect(pushRecord(sim, "n-1", 0).reply.status).toBe(200)
		const stranger = callRelay(sim, {
			author: 99,
			method: "POST",
			op: "pull",
			body: { cursor: 0, limit: 50 },
		})
		expect(stranger.status).toBe(404)
		expect(stranger.generation).toBeNull()
	})
})
