import { describe, expect, test } from "bun:test"
import { finalChecks } from "./checks-final"
import { editLocal } from "./device-edit"
import { memberOf } from "./device-member"
import { startPush } from "./device-push"
import type { Device, DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import { executeEvent } from "./execute"
import { aSim, grantEpochs, logOf, modelOf } from "./fixture"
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

function withLog(
	sim: Sim,
	index: number,
): { readonly device: Device; readonly space: DeviceSpace } {
	const device = modelOf(sim, index)
	const space = device.spaces.get(0)
	if (space === undefined) throw new Error(`device ${index} is not in space 0`)
	space.log.push(...logOf(sim, 0))
	grantEpochs(sim, space)
	return { device, space }
}

const ev = (device: number, extra: object): EventOf<"member"> =>
	({ tick: 0, kind: "member", device, space: 0, ...extra }) as EventOf<"member">

/** Delivers due network messages until the device has nothing in flight. */
function drain(sim: Sim, index: number): void {
	for (let step = 0; step < 120 && sim.devices[index]?.busy(); step++) startTick(sim)
}

describe("eviction", () => {
	test("learning of a remove drops the copy and withdraws only that device's local edits", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const victim = withLog(sim, 1)
		const owner = withLog(sim, 0)
		startTick(sim)
		editLocal(victim.device, victim.space, sim.tick, "note", "n-pushed", [["body", "pushed"]])
		startPush(sim, victim.device, victim.space, sim.tick)
		drain(sim, 1)
		executeEvent(sim, {
			tick: sim.tick,
			kind: "edit",
			device: 1,
			space: 0,
			type: "note",
			id: "n-local",
			edit: { op: "set", field: "body", value: "local" },
		})
		executeEvent(sim, {
			tick: sim.tick,
			kind: "edit",
			device: 0,
			space: 0,
			type: "note",
			id: "n-owner",
			edit: { op: "set", field: "body", value: "owner-local" },
		})
		expect(sim.acked.some((a) => a.local === true && a.device === 1)).toBe(true)
		expect(memberOf(sim, owner.device, ev(0, { op: "remove", target: 1 }))).toBe(true)
		drain(sim, 0)
		sim.devices[1]?.sync(sim, 0, "pull")
		for (let step = 0; step < 120 && victim.device.spaces.has(0); step++) startTick(sim)
		drain(sim, 1)
		expect(victim.device.spaces.has(0)).toBe(false)
		expect(sim.evictions).toBeGreaterThanOrEqual(1)
		expect(sim.acked.some((a) => a.local === true && a.device === 1 && a.space === 0)).toBe(false)
		expect(sim.acked.some((a) => a.state.id === "n-pushed" && a.local !== true)).toBe(true)
		expect(sim.acked.some((a) => a.local === true && a.device === 0)).toBe(true)
	})

	test("a copy dropped while its account is a member at the relay head is retaken empty", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const victim = withLog(sim, 1)
		startTick(sim)
		editLocal(victim.device, victim.space, sim.tick, "note", "n-1", [["body", "dropped"]])
		const wrapper = sim.devices[1]
		if (wrapper === undefined) throw new Error("no device 1")
		sim.evicted(wrapper, 0)
		expect(sim.evictions).toBe(1)
		const copy = victim.device.spaces.get(0)
		expect(copy).toBeDefined()
		expect(copy?.log).toEqual([])
		expect(copy?.records.size).toBe(0)
	})

	test("a demoted device's unpushed edit is not expected once settled", () => {
		const sim = demotedRun(true)
		finalChecks(sim)
		expect(sim.failures.map((f) => f.kind)).not.toContain("lost-edit")
	})

	test("the same unpushed edit is lost-edit while its maker still writes", () => {
		const sim = demotedRun(false)
		finalChecks(sim)
		expect(sim.failures.map((f) => f.kind)).toContain("lost-edit")
	})
})

/** A run where device 1 (a writer of space 0) holds one unpushed local edit, demoted or not. */
function demotedRun(demote: boolean): Sim {
	const sim = aSim(SEED)
	sim.net.faults = false
	withLog(sim, 1)
	const owner = withLog(sim, 0)
	startTick(sim)
	executeEvent(sim, {
		tick: sim.tick,
		kind: "edit",
		device: 1,
		space: 0,
		type: "note",
		id: "n-demoted",
		edit: { op: "set", field: "body", value: "too-late" },
	})
	if (demote) {
		expect(memberOf(sim, owner.device, ev(0, { op: "set-role", target: 1, role: "reader" }))).toBe(
			true,
		)
		drain(sim, 0)
	}
	return sim
}
