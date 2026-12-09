import { describe, expect, test } from "bun:test"
import type { Event } from "./events"
import { runTrace } from "./run"
import { buildWorld, startingRole } from "./world"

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

/** A seed whose space 0 starts with accounts 1 and 2 both writing, as the timeline needs. */
function candidate(seed: number): boolean {
	const world = buildWorld(seed)
	const space = world.spaces[0]
	if (space === undefined || world.accounts.length < 3) return false
	const writes = (account: number) => {
		const role = startingRole(space, account)
		return role === "admin" || role === "writer"
	}
	return writes(1) && writes(2)
}

/** Whether a replayed timeline appended a remove, a set-role and a key-change, re-signed, and passed. */
function qualifies(result: ReturnType<typeof runTrace>): boolean {
	const appended = result.stats.appended
	return (
		result.ok &&
		(appended["remove"] ?? 0) >= 1 &&
		(appended["set-role"] ?? 0) >= 1 &&
		(appended["key-change"] ?? 0) >= 1 &&
		result.stats.resigned >= 1
	)
}

describe("a run with a remove, a demotion and a key-change", () => {
	test("the trace appends all three, re-signs, and passes every check", () => {
		let found: number | undefined
		for (let seed = 1; seed <= 300 && found === undefined; seed++) {
			if (candidate(seed) && qualifies(runTrace({ seed, ticks: 200, events: timeline() }))) {
				found = seed
			}
		}
		expect(found).toBeDefined()
	}, 120_000)
})
