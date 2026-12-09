import { describe, expect, test } from "bun:test"
import type { Event } from "./events"
import { runTrace } from "./run"

/**
 * One timeline on three writers of space 0: account 1 writes a record, the owner removes it,
 * demotes account 2 to reader, writes again, then changes its own keys. The appends and the
 * re-signs are the network's to deliver; the settle finishes what the ticks leave in flight.
 */
function timeline(): Event[] {
	return [
		{ tick: 2, kind: "pull", device: 1, space: 0 },
		{ tick: 3, kind: "pull", device: 2, space: 0 },
		{ tick: 4, kind: "pull", device: 0, space: 0 },
		{
			tick: 6,
			kind: "edit",
			device: 1,
			space: 0,
			type: "note",
			id: "n-1",
			edit: { op: "set", field: "body", value: "victim-1" },
		},
		{ tick: 7, kind: "push", device: 1, space: 0 },
		{
			tick: 9,
			kind: "edit",
			device: 0,
			space: 0,
			type: "note",
			id: "n-3",
			edit: { op: "set", field: "body", value: "owner-1" },
		},
		{ tick: 10, kind: "push", device: 0, space: 0 },
		{ tick: 13, kind: "member", device: 0, space: 0, op: "remove", target: 1 },
		{ tick: 21, kind: "member", device: 0, space: 0, op: "set-role", target: 2, role: "reader" },
		{
			tick: 29,
			kind: "edit",
			device: 0,
			space: 0,
			type: "note",
			id: "n-4",
			edit: { op: "set", field: "body", value: "owner-2" },
		},
		{ tick: 30, kind: "push", device: 0, space: 0 },
		{ tick: 36, kind: "member", device: 0, space: 0, op: "key-change", target: 0, generation: 1 },
		{ tick: 44, kind: "pull", device: 0, space: 0 },
	]
}

describe("a run with a remove, a demotion and a key-change", () => {
	// Seed 3 pinned: its space 0 starts with accounts 1 and 2 both writing, as the timeline
	// needs, and the replay appends all three ops and re-signs. A regression fails here
	// deterministically instead of being searched past.
	test("the trace appends all three, re-signs, and passes every check", () => {
		const result = runTrace({ seed: 3, ticks: 200, events: timeline() })
		expect(result.ok).toBe(true)
		expect(result.failures).toEqual([])
		expect(result.stats.appended["remove"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.appended["set-role"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.appended["key-change"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.resigned).toBeGreaterThanOrEqual(1)
	}, 120_000)
})
