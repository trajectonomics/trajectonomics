import { describe, expect, test } from "bun:test"
import type { Envelope } from "@trajectonomics/sync-core"
import { editLocal } from "./device-edit"
import { finishLogRead, finishPull, startPull } from "./device-pull"
import { finishPush, startPush } from "./device-push"
import { finishHistory, restoreOf } from "./device-restore"
import type { Device, DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import { aSim, grantEpochs, logOf, modelOf } from "./fixture"
import { buildMemberEntry } from "./member-entry"
import { receiveOf } from "./model-tick"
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

/** A log read after a refusal that brings no new entry throws: the refusal is unexplained. */
function unexplained(sim: Sim, device: Device, space: DeviceSpace): void {
	expect(() =>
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
		),
	).toThrow("unexplained")
}

describe("a request answered 403 (a stale-log refusal)", () => {
	test("a pull answered 403 keeps the dirty records, sets needsLog and reads the log next", () => {
		const sim = aSim(3)
		sim.net.faults = false
		const { device, space } = withLog(sim, 0, 0)
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-1", [["body", "hello"]])
		startPull(sim, device, space, sim.tick)
		const sent = device.outstanding
		if (sent === undefined) throw new Error("the pull was not sent")
		finishPull(
			sim,
			device,
			space,
			{ id: sent.id, status: 403, body: { error: "forbidden" }, generation: null },
			sim.tick,
			sim.epoch,
		)
		expect(space.needsLog).toBe(true)
		expect(space.dirty.size).toBe(1)
		expect(device.outstanding?.op).toBe("log")
		unexplained(sim, device, space)
	})

	test("a push answered 403 keeps the dirty records, sets needsLog and reads the log next", () => {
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
			status: 403,
			body: { error: "forbidden" },
			generation: null,
		})
		expect(space.needsLog).toBe(true)
		expect(space.dirty.size).toBe(1)
		expect(device.outstanding?.op).toBe("log")
		unexplained(sim, device, space)
	})

	test("a history answered 403 keeps the restore, reads the log, then resumes the restore", () => {
		const sim = aSim(3)
		sim.net.faults = false
		const { device, space } = withLog(sim, 0, 0)
		// A rotate the device has not read reaches the relay head from its own builder.
		const built = buildMemberEntry(sim, device, space, ev(0, 0, { op: "rotate" }))
		if (built === undefined) throw new Error("no rotate entry")
		const appended = callRelay(sim, {
			space: 0,
			author: 0,
			method: "POST",
			op: "log",
			body: { entry: built.entry, envelopes: built.envelopes.map(wire) },
		})
		expect(appended.status).toBe(200)
		expect(restoreOf(sim, device, 0, 5)).toBe(true)
		const sent = device.outstanding
		if (sent === undefined) throw new Error("the history read was not sent")
		finishHistory(sim, device, space, {
			id: sent.id,
			status: 403,
			body: { error: "forbidden" },
			generation: null,
		})
		expect(space.restore?.phase).toBe("history")
		expect(space.needsLog).toBe(true)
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
		const before = space.log.length
		finishLogRead(sim, device, space, { ...read, id: device.outstanding?.id ?? "" }, sim.tick)
		expect(space.log.length).toBe(before + 1)
		expect(space.restore?.phase).toBe("history")
		expect(device.outstanding?.op).toBe("pull")
		// The pull's answer steps the owed restore: a history read is sent again.
		const pullId = device.outstanding?.id ?? ""
		receiveOf(sim, device, {
			id: pullId,
			status: 200,
			body: { changes: [], cursor: space.cursor, more: false },
			generation: null,
		})
		expect(space.restore?.phase).toBe("history")
		expect(device.outstanding?.op).toBe("history")
	})

	test("a history answered 403 whose log read brings no new entry throws, keeping the restore", () => {
		const sim = aSim(3)
		sim.net.faults = false
		const { device, space } = withLog(sim, 0, 0)
		expect(restoreOf(sim, device, 0, 5)).toBe(true)
		const sent = device.outstanding
		if (sent === undefined) throw new Error("the history read was not sent")
		finishHistory(sim, device, space, {
			id: sent.id,
			status: 403,
			body: { error: "forbidden" },
			generation: null,
		})
		expect(space.restore?.phase).toBe("history")
		expect(space.needsLog).toBe(true)
		expect(device.outstanding?.op).toBe("log")
		unexplained(sim, device, space)
		expect(space.restore?.phase).toBe("history")
	})
})
