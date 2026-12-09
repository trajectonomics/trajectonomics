import { describe, expect, test } from "bun:test"
import type { Envelope } from "@trajectonomics/sync-core"
import { editLocal } from "./device-edit"
import { finishAppend, memberOf } from "./device-member"
import { finishLogRead } from "./device-pull"
import { finishPush, startPush } from "./device-push"
import type { Device, DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import { aSim, grantEpochs, logOf, modelOf } from "./fixture"
import { buildMemberEntry } from "./member-entry"
import { callRelay } from "./relay-calls"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"
import { b64 } from "./wire"

/** A device's copy of a space with the genesis log and its held epochs. */
function withLog(
	sim: Sim,
	deviceIndex: number,
	spaceIndex: number,
): { device: Device; space: DeviceSpace } {
	const device = modelOf(sim, deviceIndex)
	const space = device.spaces.get(spaceIndex)
	if (space === undefined) throw new Error(`device ${deviceIndex} is not in space ${spaceIndex}`)
	space.log.push(...logOf(sim, spaceIndex))
	grantEpochs(sim, space)
	return { device, space }
}

const wire = (e: Envelope): Record<string, unknown> => ({
	recipient: e.recipient,
	epoch: e.epoch,
	sealed: b64(e.sealed),
})

const ev = (device: number, space: number, extra: object): EventOf<"member"> =>
	({ tick: 0, kind: "member", device, space, ...extra }) as EventOf<"member">

/** Delivers due network messages until the device has nothing in flight. */
function drain(sim: Sim, deviceIndex: number): void {
	for (let step = 0; step < 40 && sim.devices[deviceIndex]?.busy(); step++) startTick(sim)
}

describe("a member append answered by the relay", () => {
	test("a 409 not-head drops the event, sets needsLog, and counts as membersLost", () => {
		const sim = aSim(3)
		sim.net.faults = false
		const { device, space } = withLog(sim, 0, 0)
		const before = space.log.length
		expect(memberOf(sim, device, ev(0, 0, { op: "rotate" }))).toBe(true)
		const sent = device.outstanding
		if (sent === undefined) throw new Error("the append was not sent")
		finishAppend(sim, device, space, sent, {
			id: sent.id,
			status: 409,
			body: { error: "conflict", problem: "not-head" },
			generation: null,
		})
		expect(space.log.length).toBe(before)
		expect(space.needsLog).toBe(true)
		expect(sim.membersLost).toBe(1)
	})
})

describe("a push refused for a stale log", () => {
	test("a 422 wrong-epoch reads the log, and the same refusal with no new entry throws", () => {
		const sim = aSim(3)
		sim.net.faults = false
		const { device, space } = withLog(sim, 0, 0)
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-1", [["body", "hello"]])
		startPush(sim, device, space, sim.tick)
		const sent = device.outstanding
		if (sent === undefined) throw new Error("the push was not sent")
		finishPush(sim, device, space, sent, {
			id: sent.id,
			status: 422,
			body: { problem: "wrong-epoch" },
			generation: null,
		})
		expect(space.dirty.size).toBe(1)
		expect(space.needsLog).toBe(true)
		expect(device.outstanding?.op).toBe("log")
		const logId = device.outstanding?.id ?? ""
		expect(() =>
			finishLogRead(
				sim,
				device,
				space,
				{
					id: logId,
					status: 200,
					body: { entries: [], envelopes: [], more: false },
					generation: null,
				},
				sim.tick,
			),
		).toThrow("unexplained")
	})

	test("a 422 wrong-epoch push reads the new entry from the log and retries the push", () => {
		const sim = aSim(3)
		sim.net.faults = false
		const { device, space } = withLog(sim, 0, 0)
		// A rotate the device has not read reaches the relay head from its own builder.
		const built = buildMemberEntry(sim, device, space, ev(0, 0, { op: "rotate" }))
		if (built === undefined) throw new Error("no rotate entry")
		const reply = callRelay(sim, {
			space: 0,
			author: 0,
			method: "POST",
			op: "log",
			body: { entry: built.entry, envelopes: built.envelopes.map(wire) },
		})
		expect(reply.status).toBe(200)
		editLocal(device, space, sim.tick, "note", "n-1", [["body", "hello"]])
		startPush(sim, device, space, sim.tick)
		const sent = device.outstanding
		if (sent === undefined) throw new Error("the push was not sent")
		finishPush(sim, device, space, sent, {
			id: sent.id,
			status: 422,
			body: { problem: "wrong-epoch" },
			generation: null,
		})
		expect(device.outstanding?.op).toBe("log")
		const last = space.log.at(-1)
		const read = callRelay(sim, {
			space: 0,
			author: 0,
			method: "GET",
			op: "log",
			query: last === undefined ? {} : { after: String(last.n) },
		})
		expect(read.status).toBe(200)
		const logId = device.outstanding?.id ?? ""
		const before = space.log.length
		finishLogRead(sim, device, space, { ...read, id: logId }, sim.tick)
		expect(space.log.length).toBe(before + 1)
		expect(space.epochs.has(2)).toBe(true)
		expect(device.outstanding?.op).toBe("pull")
		// The pull answers clean, and the dirty record is pushed again at the new head.
		device.outstanding = undefined
		startPush(sim, device, space, sim.tick)
		expect(modelOf(sim, 0).outstanding?.op).toBe("push")
	})
})

describe("joining on an add", () => {
	test("a joined device reads the log, holds its envelopes' epochs, and converges", () => {
		const sim = aSim(4)
		sim.net.faults = false
		const { device: owner, space: ownerSpace } = withLog(sim, 1, 1)
		const outsider = sim.devices[0]
		if (outsider === undefined || outsider.has(1))
			throw new Error("device 0 should not hold space 1")
		expect(memberOf(sim, owner, ev(1, 1, { op: "add", target: 0, role: "writer" }))).toBe(true)
		drain(sim, 1)
		expect(outsider.has(1)).toBe(true)
		const joined = modelOf(sim, 0).spaces.get(1)
		if (joined === undefined) throw new Error("the join left no copy")
		expect(joined.log.length).toBe(0)
		outsider.sync(sim, 1, "pull")
		drain(sim, 0)
		expect(joined.log.length).toBe(ownerSpace.log.length)
		expect([...joined.epochs]).toEqual([1])
		editLocal(owner, ownerSpace, sim.tick, "note", "n-1", [["body", "joined"]])
		startPush(sim, owner, ownerSpace, sim.tick)
		drain(sim, 1)
		outsider.sync(sim, 1, "pull")
		drain(sim, 0)
		const record = outsider.recordOf(1, "note", "n-1")
		expect(record?.fields["body"]?.[0]).toBe("joined")
		expect(sim.failures).toEqual([])
	})
})
