import { describe, expect, test } from "bun:test"
import { cloneDevice } from "./device-clone"
import { aSim, modelOf } from "./fixture"
import { drainedOf, quietOf } from "./model-settle"

/** A device of space 0 that owes a restore whose re-stamp waits for a quarantined clock. */
function waitingOnClock() {
	const sim = aSim(1)
	const device = modelOf(sim, 0)
	const space = device.spaces.get(0)
	if (space === undefined) throw new Error("device 0 holds no copy of space 0")
	for (const copy of device.spaces.values()) copy.cleanEpoch = sim.epoch
	space.restore = { toTick: 1, phase: "restamp", rows: [], cursor: 0 }
	space.quarantine.push({} as never)
	return { sim, device, space }
}

describe("an owed restore while settling", () => {
	test("a re-stamp waiting for a quarantined clock lets the drain finish, but the device is not quiet", () => {
		const { sim, device } = waitingOnClock()
		expect(drainedOf(sim, device)).toBe(true)
		expect(quietOf(device)).toBe(false)
	})

	test("a restore still reading the history holds up the drain", () => {
		const { sim, device, space } = waitingOnClock()
		space.restore = { toTick: 1, phase: "history", rows: [], cursor: 0 }
		expect(drainedOf(sim, device)).toBe(false)
	})

	test("a clone owes no restore and has nothing to report", () => {
		const { device } = waitingOnClock()
		device.restoredReports.push({ space: 0, toTick: 1, records: [] })
		const clone = cloneDevice(device, 9)
		expect(clone.spaces.get(0)?.restore).toBeUndefined()
		expect(clone.restoredReports).toEqual([])
		expect(device.spaces.get(0)?.restore).toBeDefined()
	})
})
