import { describe, expect, test } from "bun:test"
import { finishLogRead, finishPull, startPull } from "./device-pull"
import type { Device, DeviceSpace } from "./device-types"
import { aSim, logOf, signedChange } from "./fixture"
import { record } from "./relay-calls"
import type { Sim } from "./sim-types"
import { b64, decodeWire } from "./wire"

const SEED = 1

function deviceOf(sim: Sim, index: number): Device {
	const device = sim.devices[index]
	if (device === undefined) throw new Error(`no device ${index}`)
	return device
}

/** A device's copy of space 0 with the world's genesis log, as a device that has read it holds it. */
function withLog(sim: Sim, index: number): DeviceSpace {
	const space = deviceOf(sim, index).spaces.get(0)
	if (space === undefined) throw new Error(`device ${index} is not in space 0`)
	space.log.push(...logOf(sim, 0))
	return space
}

type Sent = {
	readonly method: string
	readonly path: string
	readonly query: Record<string, string>
	readonly body: unknown
}

/** The last request a device put on the network, read back from its JSON text. */
function lastRequest(sim: Sim): Sent {
	const message = sim.net.queue.at(-1)
	if (message === undefined) throw new Error("no request was sent")
	return decodeWire(message.body) as Sent
}

/** A pull page's change, in the wire's form, whose log head the device's log does not hold. */
function changeAtUnknownHead(sim: Sim, seq: number): Record<string, unknown> {
	const signed = signedChange(sim, 0, 0, record("n-9"))
	return {
		seq,
		blind_id: signed.wire["blind_id"],
		epoch: 1,
		author: sim.world.accounts[0]?.id,
		log_head: b64(new Uint8Array(32).fill(9)),
		ciphertext: signed.wire["ciphertext"],
		signature: signed.wire["signature"],
	}
}

describe("a device's pull and its log read", () => {
	test("a device with no log reads it first, with no after, then pulls from its cursor", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const device = deviceOf(sim, 0)
		const space = device.spaces.get(0) as DeviceSpace
		startPull(sim, device, space, sim.tick)
		expect(device.outstanding?.op).toBe("log")
		expect(lastRequest(sim)).toMatchObject({
			method: "GET",
			path: `/v1/spaces/${space.spaceId}/log`,
			query: {},
		})
		const id = device.outstanding?.id ?? ""
		finishLogRead(
			sim,
			device,
			space,
			{
				id,
				status: 200,
				body: { entries: logOf(sim, 0), envelopes: [], more: false },
				generation: null,
			},
			sim.tick,
		)
		expect(space.log.length).toBe(logOf(sim, 0).length)
		expect(device.outstanding?.op).toBe("pull")
		expect(lastRequest(sim)).toMatchObject({
			method: "POST",
			path: `/v1/spaces/${space.spaceId}/pull`,
			body: { cursor: 0, limit: 50 },
		})
	})

	test("a page naming a head the log lacks is dropped, and the log is read after the last entry before the same cursor is pulled again", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const device = deviceOf(sim, 0)
		const space = withLog(sim, 0)
		space.cursor = 4
		startPull(sim, device, space, sim.tick)
		const pulling = device.outstanding?.id ?? ""
		finishPull(
			sim,
			device,
			space,
			{
				id: pulling,
				status: 200,
				body: { changes: [changeAtUnknownHead(sim, 5)], cursor: 5, more: false },
				generation: null,
			},
			sim.tick,
			sim.epoch,
		)
		expect(space.needsLog).toBe(true)
		expect(space.cursor).toBe(4)
		expect(space.cleanEpoch).toBeUndefined()
		expect(device.outstanding?.op).toBe("log")
		const last = logOf(sim, 0).at(-1)
		expect(lastRequest(sim).query).toEqual({ after: String(last?.n) })
		finishLogRead(
			sim,
			device,
			space,
			{
				id: device.outstanding?.id ?? "",
				status: 200,
				body: { entries: [], envelopes: [], more: false },
				generation: null,
			},
			sim.tick,
		)
		expect(space.needsLog).toBe(false)
		expect(lastRequest(sim)).toMatchObject({ body: { cursor: 4, limit: 50 } })
		const again = device.outstanding?.id ?? ""
		const page = { changes: [changeAtUnknownHead(sim, 5)], cursor: 5, more: false }
		finishPull(sim, device, space, { id: again, status: 200, body: page, generation: null }, 0, 0)
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["unknown-head"])
		expect(space.cursor).toBe(4)
		expect(lastRequest(sim)).toMatchObject({ body: { cursor: 4, limit: 50 } })
	})

	test("a log answer that says more is read on from the last entry the device holds", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const device = deviceOf(sim, 0)
		const space = device.spaces.get(0) as DeviceSpace
		startPull(sim, device, space, sim.tick)
		const first = logOf(sim, 0)[0]
		if (first === undefined) throw new Error("the world has no genesis entry")
		const id = device.outstanding?.id ?? ""
		const page = { entries: [first], envelopes: [], more: true }
		finishLogRead(sim, device, space, { id, status: 200, body: page, generation: null }, sim.tick)
		expect(space.log.map((entry) => entry.n)).toEqual([first.n])
		expect(device.outstanding?.op).toBe("log")
		expect(lastRequest(sim).query).toEqual({ after: String(first.n) })
	})
})
