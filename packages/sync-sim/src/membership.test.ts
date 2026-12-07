import { describe, expect, test } from "bun:test"
import type { Event } from "./events"
import { play, relayRecord } from "./play"
import { buildWorld, startingRole } from "./world"

/** A seed with a second account that writes in space 0, so the timelines below can push a write from it. */
const SEED =
	[...Array(60).keys()]
		.map((index) => index + 1)
		.find((seed) => {
			const world = buildWorld(seed)
			const owner = world.spaces[0]
			return (
				world.accounts.length >= 2 &&
				owner !== undefined &&
				startingRole(owner, 1) === "writer"
			)
		}) ?? 1

const pull = (tick: number, device: number): Event => ({ tick, kind: "pull", device, space: 0 })
const push = (tick: number, device: number): Event => ({ tick, kind: "push", device, space: 0 })
const write = (tick: number, device: number, id: string, body: string): Event => ({
	tick,
	kind: "edit",
	device,
	space: 0,
	type: "note",
	id,
	edit: { op: "set", field: "body", value: body },
})

describe("membership ops", () => {
	test("each op is accepted by the relay and replays at every member device", () => {
		const owner: Event[] = [
			pull(2, 0),
			{ tick: 10, kind: "member", device: 0, space: 0, op: "key-change", target: 1, generation: 1 },
			{ tick: 14, kind: "member", device: 0, space: 0, op: "set-role", target: 1, role: "reader" },
			{ tick: 18, kind: "member", device: 0, space: 0, op: "rotate" },
			{ tick: 22, kind: "member", device: 0, space: 0, op: "remove", target: 1 },
			{ tick: 26, kind: "member", device: 0, space: 0, op: "add", target: 1, role: "writer", generation: 1 },
			{ tick: 30, kind: "member", device: 0, space: 0, op: "set-role", target: 1, role: "admin" },
		]
		const sim = play(SEED, [...owner, pull(34, 0), pull(36, 1)], 40)
		expect(sim.failures).toEqual([])
		expect(sim.tally["member:key-change"]).toBe(1)
		expect(sim.tally["member:set-role"]).toBe(2)
		expect(sim.tally["member:rotate"]).toBe(1)
		expect(sim.tally["member:remove"]).toBe(1)
		expect(sim.tally["member:add"]).toBe(1)
		const relayLog = sim.relay.spaces[0]?.log.length ?? 0
		expect(relayLog).toBe((sim.world.spaces[0]?.log.length ?? 0) + 7)
		const copy = sim.devices[0]?.spaces.get(0)
		expect(copy?.log.length).toBe(relayLog)
	})

	test("a removed member's later push is refused, and its write never reaches the relay", () => {
		const sim = play(
			SEED,
			[
				pull(2, 1),
				write(5, 1, "n-1", "w1"),
				push(6, 1),
				pull(8, 0),
				{ tick: 10, kind: "member", device: 0, space: 0, op: "remove", target: 1 },
				write(14, 1, "n-2", "late"),
				push(15, 1),
			],
			24,
		)
		expect(sim.failures).toEqual([])
		expect(relayRecord(sim, 0, "n-2")).toBeUndefined()
		expect(relayRecord(sim, 0, "n-1")?.fields["body"]?.[0]).toBe("w1")
	})

	test("an evicted device rejoins after an add, and its first pull holds nothing", () => {
		const sim = play(
			SEED,
			[
				pull(2, 1),
				pull(8, 0),
				{ tick: 10, kind: "member", device: 0, space: 0, op: "remove", target: 1 },
				pull(14, 1),
				{ tick: 20, kind: "member", device: 0, space: 0, op: "add", target: 1, role: "writer", generation: 0 },
				pull(26, 1),
			],
			30,
		)
		expect(sim.failures).toEqual([])
		const copy = sim.devices[1]?.spaces.get(0)
		expect(copy?.evicted).toBe(false)
		expect(copy?.rejoined).toBe(false)
		expect(copy?.held.length).toBe(0)
		expect(copy?.log.length).toBe(sim.relay.spaces[0]?.log.length)
	})
})
