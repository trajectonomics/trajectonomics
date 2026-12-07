import { describe, expect, test } from "bun:test"
import type { Event } from "./events"
import { play, relayRecord } from "./play"
import { buildWorld, startingRole } from "./world"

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

/** The rows the relay holds that were re-signed: authored by `author`, with a numeric cause (ADR 0002, decision 4). */
function resignedBy(sim: ReturnType<typeof play>, author: string): number {
	return [...(sim.relay.spaces[0]?.rows.values() ?? [])].filter(
		(row) => row.author === author && typeof row.cause === "number",
	).length
}

describe("re-signs", () => {
	test("after a remove, the owner re-signs the removed writer's record, with a cause that checks out", () => {
		const timeline: Event[] = [
			{ tick: 2, kind: "pull", device: 1, space: 0 },
			{
				tick: 5,
				kind: "edit",
				device: 1,
				space: 0,
				type: "note",
				id: "n-1",
				edit: { op: "set", field: "body", value: "w1" },
			},
			{ tick: 6, kind: "push", device: 1, space: 0 },
			{ tick: 8, kind: "pull", device: 0, space: 0 },
			{ tick: 10, kind: "member", device: 0, space: 0, op: "remove", target: 1 },
			{ tick: 14, kind: "pull", device: 0, space: 0 },
		]
		const sim = play(SEED, timeline, 20)
		expect(sim.failures).toEqual([])
		expect(relayRecord(sim, 0, "n-1")?.fields["body"]?.[0]).toBe("w1")
		expect(resignedBy(sim, "acc-0")).toBeGreaterThanOrEqual(1)
		expect(sim.relay.resigned).toBeGreaterThanOrEqual(1)
		expect(sim.tally["cause:true"] ?? 0).toBeGreaterThanOrEqual(1)
	})

	test("after a key-change, the target re-signs its own record under its new key", () => {
		const timeline: Event[] = [
			{ tick: 2, kind: "pull", device: 1, space: 0 },
			{
				tick: 5,
				kind: "edit",
				device: 1,
				space: 0,
				type: "note",
				id: "n-1",
				edit: { op: "set", field: "body", value: "w1" },
			},
			{ tick: 6, kind: "push", device: 1, space: 0 },
			{ tick: 8, kind: "pull", device: 0, space: 0 },
			{
				tick: 10,
				kind: "member",
				device: 0,
				space: 0,
				op: "key-change",
				target: 1,
				generation: 1,
			},
			{ tick: 14, kind: "pull", device: 1, space: 0 },
		]
		const sim = play(SEED, timeline, 20)
		expect(sim.failures).toEqual([])
		expect(sim.generations[1]).toBe(1)
		expect(resignedBy(sim, "acc-1")).toBeGreaterThanOrEqual(1)
		expect(relayRecord(sim, 0, "n-1")?.fields["body"]?.[0]).toBe("w1")
	})
})
