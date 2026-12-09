import { describe, expect, test } from "bun:test"
import { formatClock } from "@trajectonomics/sync-core"
import { finalChecks } from "./checks-final"
import { BASE_MS } from "./constants"
import { processPage } from "./device-apply"
import { editLocal } from "./device-edit"
import { logStateOf } from "./device-log"
import { appendLogEntries } from "./device-logread"
import { startPush } from "./device-push"
import type { DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import { aSim, grantEpochs, logOf, modelOf, signedChange } from "./fixture"
import { buildMemberEntry } from "./member-entry"
import { keyOf } from "./record-key"
import { pushRecord } from "./relay-calls"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"
import { buildWorld, startingRole } from "./world"

const SEED =
	[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((seed) => {
		const world = buildWorld(seed)
		const space = world.spaces[0]
		return (
			world.accounts.length >= 2 &&
			space !== undefined &&
			(startingRole(space, 1) === "writer" || startingRole(space, 1) === "admin")
		)
	}) ?? 1

const AT = (ms: number) => formatClock({ ms, counter: 0, device: "0011223344556677" })

/** The owner's copy of space 0 with the genesis log and its held epochs. */
function withLog(sim: Sim, index: number): DeviceSpace {
	const space = modelOf(sim, index).spaces.get(0)
	if (space === undefined) throw new Error(`device ${index} is not in space 0`)
	space.log.push(...logOf(sim, 0))
	grantEpochs(sim, space)
	return space
}

function ev(device: number, extra: object): EventOf<"member"> {
	return { tick: 0, kind: "member", device, space: 0, ...extra } as EventOf<"member">
}

describe("waiting changes", () => {
	test("a waiting change is superseded by a higher seq for the same blind id, whatever follows", () => {
		const sim = aSim(SEED)
		const device = modelOf(sim, 0)
		const space = withLog(sim, 0)
		const built = buildMemberEntry(sim, device, space, ev(0, { op: "remove", target: 1 }))
		if (built === undefined) throw new Error("no remove entry")
		appendLogEntries(space, [built.entry])
		const state = logStateOf(sim, space)
		if (state === undefined) throw new Error("the log should replay")
		startTick(sim)
		const victim = signedChange(sim, 0, 1, {
			type: "note",
			id: "n-1",
			fields: { body: ["victim", AT(BASE_MS + 60_000)] },
		})
		processPage(sim, device, space, state, [{ ...victim.parsed, seq: 5 }], false, sim.tick)
		expect(space.waiting.size).toBe(1)
		expect(space.records.has(keyOf("note", "n-1"))).toBe(false)
		const owner = signedChange(sim, 0, 0, {
			type: "note",
			id: "n-1",
			fields: { body: ["owner", AT(BASE_MS + 120_000)] },
		})
		processPage(sim, device, space, state, [{ ...owner.parsed, seq: 6 }], false, sim.tick)
		expect(space.waiting.size).toBe(0)
		expect(space.records.get(keyOf("note", "n-1"))?.fields["body"]?.[0]).toBe("owner")
	})

	test("a record with a waiting change is not pushed over, and stays dirty", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const device = modelOf(sim, 0)
		const space = withLog(sim, 0)
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-1", [["body", "blocked"]])
		editLocal(device, space, sim.tick, "note", "n-2", [["body", "free"]])
		const waiting = signedChange(sim, 0, 0, {
			type: "note",
			id: "n-1",
			fields: { body: ["waiting", AT(BASE_MS + 60_000)] },
		})
		space.waiting.set(waiting.blind, { ...waiting.parsed, seq: 3 })
		startPush(sim, device, space, sim.tick)
		expect(device.outstanding?.op).toBe("push")
		expect(device.outstanding?.keys).toEqual([keyOf("note", "n-2")])
		for (let step = 0; step < 40 && device.outstanding !== undefined; step++) startTick(sim)
		expect(space.dirty.has(keyOf("note", "n-1"))).toBe(true)
		expect(space.dirty.has(keyOf("note", "n-2"))).toBe(false)
	})

	test("a push of only waiting-blocked records sends nothing", () => {
		const sim = aSim(SEED)
		const device = modelOf(sim, 0)
		const space = withLog(sim, 0)
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-1", [["body", "blocked"]])
		const waiting = signedChange(sim, 0, 0, {
			type: "note",
			id: "n-1",
			fields: { body: ["waiting", AT(BASE_MS + 60_000)] },
		})
		space.waiting.set(waiting.blind, waiting.parsed)
		startPush(sim, device, space, sim.tick)
		expect(device.outstanding).toBeUndefined()
		expect(space.dirty.size).toBe(1)
	})

	test("a waiting change still current at the relay is waiting-left once settled", () => {
		const sim = aSim(SEED)
		const pushed = pushRecord(sim, "n-9", 0)
		expect(pushed.reply.status).toBe(200)
		const space = withLog(sim, 0)
		const change = signedChange(sim, 0, 0, {
			type: "note",
			id: "n-9",
			fields: { body: ["hello", AT(BASE_MS + 60_000)] },
		})
		space.waiting.set(change.blind, { ...change.parsed, seq: 1 })
		finalChecks(sim)
		expect(sim.failures.map((failure) => failure.kind)).toContain("waiting-left")
	})

	test("a waiting change the relay has since replaced is not waiting-left once settled", () => {
		const sim = aSim(SEED)
		const pushed = pushRecord(sim, "n-9", 0)
		expect(pushed.reply.status).toBe(200)
		const space = withLog(sim, 0)
		const change = signedChange(sim, 0, 0, {
			type: "note",
			id: "n-9",
			fields: { body: ["hello", AT(BASE_MS + 60_000)] },
		})
		space.waiting.set(change.blind, { ...change.parsed, seq: 0 })
		finalChecks(sim)
		expect(sim.failures.map((failure) => failure.kind)).not.toContain("waiting-left")
	})
})
