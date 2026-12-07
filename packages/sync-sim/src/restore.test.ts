import { describe, expect, test } from "bun:test"
import type { Event } from "./events"
import { play, relayRecord } from "./play"

const edit = (tick: number, body: string): Event => ({
	tick,
	kind: "edit",
	device: 0,
	space: 0,
	type: "note",
	id: "n-3",
	edit: { op: "set", field: "body", value: body },
})

describe("a restore", () => {
	test("restores the version the space held at its tick, and the restore wins the merge", () => {
		const timeline: Event[] = [
			{ tick: 2, kind: "pull", device: 0, space: 0 },
			edit(4, "a"),
			{ tick: 5, kind: "push", device: 0, space: 0 },
			edit(10, "b"),
			{ tick: 11, kind: "push", device: 0, space: 0 },
			{ tick: 13, kind: "restore", device: 0, space: 0, toTick: 8 },
		]
		const sim = play(0, timeline, 20)
		expect(sim.failures).toEqual([])
		expect(sim.tally["restore"]).toBe(1)
		expect(relayRecord(sim, 0, "n-3")?.fields["body"]?.[0]).toBe("a")
	})
})
