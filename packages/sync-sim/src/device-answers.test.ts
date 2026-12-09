import { describe, expect, test } from "bun:test"
import { editLocal } from "./device-edit"
import { noteGeneration } from "./device-generation"
import { finishLogRead, finishPull, startPull } from "./device-pull"
import { finishPush, startPush } from "./device-push"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import { aSim, logOf } from "./fixture"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"

const SEED = 1

function deviceOf(sim: Sim, index: number): Device {
	const device = sim.devices[index]
	if (device === undefined) throw new Error(`no device ${index}`)
	return device
}

/** The owner's device with its copy of space 0 and the world's genesis log: a writer that can push. */
function writer(sim: Sim): { readonly device: Device; readonly space: DeviceSpace } {
	const device = deviceOf(sim, 0)
	const space = device.spaces.get(0)
	if (space === undefined) throw new Error("device 0 is not in space 0")
	space.log.push(...logOf(sim, 0))
	return { device, space }
}

/** A dirty record and the push that sends it, with the outstanding request it leaves in flight. */
function pushing(sim: Sim): {
	readonly device: Device
	readonly space: DeviceSpace
	readonly sent: Outstanding
} {
	const { device, space } = writer(sim)
	startTick(sim)
	editLocal(device, space, sim.tick, "note", "n-1", [["body", "hello"]])
	startPush(sim, device, space, sim.tick)
	const sent = device.outstanding
	if (sent === undefined) throw new Error("the push was not sent")
	return { device, space, sent }
}

describe("a device's answers to a push", () => {
	test.each([402, 413, 429])(
		"a push answered %i wrote nothing, so every record stays dirty",
		(status) => {
			const sim = aSim(SEED)
			sim.net.faults = false
			const { space, sent } = pushing(sim)
			finishPush(sim, space, sent, {
				id: sent.id,
				status,
				body: { error: "refused" },
				generation: null,
			})
			expect(space.dirty.size).toBe(1)
			expect(space.baseSeq.size).toBe(0)
			expect(sim.epoch).toBe(0)
		},
	)

	test("a push refused with any other status throws, so a real refusal shows as an exception", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const { space, sent } = pushing(sim)
		const answer = { id: sent.id, status: 400, body: { error: "bad-request" }, generation: null }
		expect(() => finishPush(sim, space, sent, answer)).toThrow("push refused with 400")
	})

	test("a pull and a log read answered other than 200 throw", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const { device, space } = writer(sim)
		const id = "0.9"
		const refused = { id, status: 422, body: { error: "rejected" }, generation: null }
		expect(() => finishPull(sim, device, space, refused, sim.tick, sim.epoch)).toThrow(
			"pull refused",
		)
		expect(() => finishLogRead(sim, device, space, { ...refused, status: 403 }, sim.tick)).toThrow(
			"log read refused with 403",
		)
	})
})

describe("the generation of a space", () => {
	test("the first generation a device sees is kept, and a later one that differs is reported", () => {
		const sim = aSim(SEED)
		const { space } = writer(sim)
		noteGeneration(sim, space, "aa".repeat(16))
		noteGeneration(sim, space, "aa".repeat(16))
		noteGeneration(sim, space, null)
		expect(sim.failures).toEqual([])
		noteGeneration(sim, space, "bb".repeat(16))
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["generation-changed"])
	})

	test("a relay whose space changes generation without a restore is reported through the network", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const { device, space } = writer(sim)
		startPull(sim, device, space, sim.tick)
		for (let step = 0; step < 3; step++) startTick(sim)
		expect(space.generation).toBe(sim.relay.generations[0])
		expect(sim.failures).toEqual([])
		sim.relay.storage.space(space.spaceId).setGeneration("cd".repeat(16))
		startPull(sim, device, space, sim.tick)
		for (let step = 0; step < 3; step++) startTick(sim)
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["generation-changed"])
	})
})
