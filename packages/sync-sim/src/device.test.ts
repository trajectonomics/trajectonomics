import { describe, expect, test } from "bun:test"
import { formatClock, type PulledChange } from "@trajectonomics/sync-core"
import { BASE_MS, HOUR_MS } from "./constants"
import { processPage, retryQuarantine } from "./device-apply"
import { editLocal } from "./device-edit"
import { decide } from "./device-hold"
import { logStateOf } from "./device-log"
import { startPull } from "./device-pull"
import { startPush } from "./device-push"
import { type DeviceSpace, keyOf } from "./device-types"
import { aSim, logOf, signedChange } from "./fixture"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"
import { buildWorld } from "./world"

const SEED = [1, 2, 3, 4, 5].find((seed) => buildWorld(seed).accounts.length >= 2) ?? 1
const AT = (ms: number) => formatClock({ ms, counter: 0, device: "0011223344556677" })

/** A device's copy of space 0, with the genesis log it would have pulled. */
function ready(sim: Sim, index: number): DeviceSpace {
	const space = sim.devices[index]?.spaces.get(0)
	if (space === undefined) throw new Error(`device ${index} is not in space 0`)
	space.log.push(...logOf(sim, 0))
	return space
}

function ticks(sim: Sim, count: number): void {
	for (let step = 0; step < count; step++) startTick(sim)
}

function deleteOf(sim: Sim, index: number, deletedAt: string): PulledChange {
	const change = signedChange(sim, 0, 0, {
		type: "note",
		id: `n-${index}`,
		fields: { deleted: [true, deletedAt] },
	})
	return { ...change.parsed, seq: 100 + index }
}

describe("a device", () => {
	test("a push from one device reaches another through the relay", () => {
		const sim = aSim(SEED)
		const [alice, bob] = [sim.devices[0], sim.devices[1]]
		if (alice === undefined || bob === undefined) throw new Error("the world needs two devices")
		const aliceSpace = ready(sim, 0)
		const bobSpace = ready(sim, 1)
		startTick(sim)
		editLocal(alice, aliceSpace, sim.tick, "note", "n-1", [["body", "hello"]])
		startPush(sim, alice, aliceSpace, sim.tick)
		ticks(sim, 12)
		expect(aliceSpace.dirty.size).toBe(0)
		startPull(sim, bob, bobSpace, sim.tick)
		ticks(sim, 12)
		expect(bobSpace.records.get(keyOf("note", "n-1"))?.fields["body"]?.[0]).toBe("hello")
		expect(bobSpace.cleanEpoch).toBe(sim.epoch)
	})

	test("a pull that deletes most of a device's records is held, and approving it applies it", () => {
		const sim = aSim(SEED)
		const device = sim.devices[0]
		if (device === undefined) throw new Error("no device")
		const space = ready(sim, 0)
		startTick(sim)
		for (let index = 1; index <= 5; index++) {
			editLocal(device, space, sim.tick, "note", `n-${index}`, [["body", "x"]])
		}
		const state = logStateOf(sim, space)
		if (state === undefined) throw new Error("the log should replay")
		const deletes = [1, 2, 3, 4].map((index) => deleteOf(sim, index, AT(BASE_MS + 5 * 60_000)))
		processPage(sim, device, space, state, deletes, false, sim.tick)
		expect(space.held.length).toBe(1)
		expect(space.reports.length).toBe(1)
		expect(device.holdsDetected).toBe(1)
		expect(space.records.get(keyOf("note", "n-1"))?.fields["deleted"]).toBeUndefined()
		decide(sim, device, true, sim.tick)
		expect(space.held.length).toBe(0)
		expect(space.records.get(keyOf("note", "n-1"))?.fields["deleted"]?.[0]).toBe(true)
	})

	test("denying a hold re-stamps the device's own version and marks it to push as a restore for an owner", () => {
		const sim = aSim(SEED)
		const device = sim.devices[0]
		if (device === undefined) throw new Error("no device")
		const space = ready(sim, 0)
		startTick(sim)
		for (let index = 1; index <= 5; index++) {
			editLocal(device, space, sim.tick, "note", `n-${index}`, [["body", "x"]])
		}
		const state = logStateOf(sim, space)
		if (state === undefined) throw new Error("the log should replay")
		const deletes = [1, 2, 3, 4].map((index) => deleteOf(sim, index, AT(BASE_MS + 5 * 60_000)))
		processPage(sim, device, space, state, deletes, false, sim.tick)
		decide(sim, device, false, sim.tick)
		const key = keyOf("note", "n-1")
		const restamped = space.records.get(key)?.fields["deleted"]
		expect(restamped?.[0]).toBe(false)
		expect(restamped && restamped[1] > AT(BASE_MS + 5 * 60_000)).toBe(true)
		expect(space.dirty.get(key)).toBe(true)
		expect(space.baseSeq.get(key)).toBe(101)
	})

	test("a first pull holds nothing, however many records it changes", () => {
		const sim = aSim(SEED)
		const device = sim.devices[0]
		if (device === undefined) throw new Error("no device")
		const space = ready(sim, 0)
		startTick(sim)
		for (let index = 1; index <= 5; index++) {
			editLocal(device, space, sim.tick, "note", `n-${index}`, [["body", "x"]])
		}
		const state = logStateOf(sim, space)
		if (state === undefined) throw new Error("the log should replay")
		const deletes = [1, 2, 3, 4].map((index) => deleteOf(sim, index, AT(BASE_MS + 5 * 60_000)))
		processPage(sim, device, space, state, deletes, true, sim.tick)
		expect(space.held.length).toBe(0)
		expect(device.holdsDetected).toBe(0)
	})

	test("a change whose clock is over a day ahead waits in quarantine, then is let in once time passes it", () => {
		const sim = aSim(SEED)
		const device = sim.devices[0]
		if (device === undefined) throw new Error("no device")
		const space = ready(sim, 0)
		startTick(sim)
		const future = signedChange(sim, 0, 0, {
			type: "note",
			id: "n-9",
			fields: { body: ["future", AT(BASE_MS + 72 * HOUR_MS)] },
		})
		const state = logStateOf(sim, space)
		if (state === undefined) throw new Error("the log should replay")
		processPage(sim, device, space, state, [{ ...future.parsed, seq: 7 }], false, sim.tick)
		expect(space.quarantine.length).toBe(1)
		expect(device.quarantines).toBe(1)
		expect(space.records.has(keyOf("note", "n-9"))).toBe(false)
		device.drift = 3 * 24 * HOUR_MS
		retryQuarantine(sim, device, space, sim.tick)
		expect(space.quarantine.length).toBe(0)
		expect(space.records.get(keyOf("note", "n-9"))?.fields["body"]?.[0]).toBe("future")
	})
})
