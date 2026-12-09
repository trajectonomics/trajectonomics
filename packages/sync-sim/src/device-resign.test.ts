import { describe, expect, test } from "bun:test"
import type { StoredChange } from "@trajectonomics/relay/core"
import { canonicalize, type JsonValue } from "@trajectonomics/sync-core"
import { cloneDevice } from "./device-clone"
import { editLocal } from "./device-edit"
import { memberOf } from "./device-member"
import { startPush } from "./device-push"
import { finishResignPush } from "./device-resign-push"
import type { Device, DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import { executeEvent } from "./execute"
import { aSim, grantEpochs, logOf, modelOf } from "./fixture"
import { storeOf as relayStore } from "./relay"
import { decodeChange } from "./relay-decode"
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

/** Delivers due network messages until the device is idle and owes no re-sign. */
function drain(sim: Sim, index: number): void {
	const device = modelOf(sim, index)
	for (let step = 0; step < 120; step++) {
		const space = device.spaces.get(0)
		if (device.outstanding === undefined && (space?.resign.length ?? 0) === 0) return
		startTick(sim)
	}
}

/** The relay's current row for a note id, and its decrypted record. */
function rowOf(sim: Sim, id: string): { row: StoredChange; fields: string } {
	const rows = relayStore(sim.relay, 0).changesAfter(0, Number.MAX_SAFE_INTEGER)
	const wanted = rows.find((row) => {
		const decoded = decodeChange(sim.world, 0, row)
		return decoded.type === "note" && decoded.id === id
	})
	if (wanted === undefined) throw new Error(`no relay row for ${id}`)
	return {
		row: wanted,
		fields: canonicalize(decodeChange(sim.world, 0, wanted).fields as unknown as JsonValue),
	}
}

describe("the re-sign scan", () => {
	test("after a remove, only the removed member's pre-entry rows are re-signed, as they stood", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const victim = withLog(sim, 1)
		const owner = withLog(sim, 0)
		startTick(sim)
		editLocal(victim.device, victim.space, sim.tick, "note", "n-1", [["body", "victim-1"]])
		editLocal(victim.device, victim.space, sim.tick, "note", "n-2", [["body", "victim-2"]])
		startPush(sim, victim.device, victim.space, sim.tick)
		drain(sim, 1)
		editLocal(owner.device, owner.space, sim.tick, "note", "n-3", [["body", "owner-1"]])
		startPush(sim, owner.device, owner.space, sim.tick)
		drain(sim, 0)
		const before1 = rowOf(sim, "n-1")
		const before2 = rowOf(sim, "n-2")
		expect(memberOf(sim, owner.device, ev(0, { op: "remove", target: 1 }))).toBe(true)
		drain(sim, 0)
		const entry = owner.space.log.length - 1
		const after1 = rowOf(sim, "n-1")
		const after2 = rowOf(sim, "n-2")
		expect(after1.row.author).toBe("acc-0")
		expect(after1.row.cause).toBe(entry)
		expect(after2.row.cause).toBe(entry)
		expect(after1.fields).toBe(before1.fields)
		expect(after2.fields).toBe(before2.fields)
		expect(rowOf(sim, "n-3").row.cause).toBeUndefined()
		expect(sim.resigned).toBeGreaterThanOrEqual(2)
		expect(sim.failures).toEqual([])
	})

	test("a 409 answer to a re-sign push restarts the scan from 0", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const victim = withLog(sim, 1)
		const owner = withLog(sim, 0)
		startTick(sim)
		editLocal(victim.device, victim.space, sim.tick, "note", "n-1", [["body", "victim-1"]])
		startPush(sim, victim.device, victim.space, sim.tick)
		drain(sim, 1)
		expect(memberOf(sim, owner.device, ev(0, { op: "remove", target: 1 }))).toBe(true)
		for (let step = 0; step < 120 && owner.device.outstanding?.op !== "resign"; step++) {
			startTick(sim)
		}
		const owed = owner.space.resign[0]
		if (owed === undefined) throw new Error("no re-sign owed")
		// Let the scan pull answer and the re-sign push go out, then answer that push 409.
		for (let step = 0; step < 120 && owed.phase !== "push"; step++) startTick(sim)
		const sent = owner.device.outstanding
		if (sent === undefined) throw new Error("the re-sign push was not sent")
		finishResignPush(sim, owner.device, owner.space, {
			id: sent.id,
			status: 409,
			body: { stale: [] },
			generation: null,
		})
		expect(owed.cursor).toBe(0)
		expect(owner.device.outstanding?.op).toBe("resign")
		drain(sim, 0)
		const entry = owner.space.log.length - 1
		expect(rowOf(sim, "n-1").row.cause).toBe(entry)
		expect(sim.failures).toEqual([])
	})

	test("a demotion that takes writing away re-signs the demoted member's rows, as they stood", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const victim = withLog(sim, 1)
		const owner = withLog(sim, 0)
		startTick(sim)
		editLocal(victim.device, victim.space, sim.tick, "note", "n-1", [["body", "victim-1"]])
		startPush(sim, victim.device, victim.space, sim.tick)
		drain(sim, 1)
		const before = rowOf(sim, "n-1")
		expect(memberOf(sim, owner.device, ev(0, { op: "set-role", target: 1, role: "reader" }))).toBe(
			true,
		)
		drain(sim, 0)
		const entry = owner.space.log.find((candidate) => candidate.kind === "set-role")?.n
		const after = rowOf(sim, "n-1")
		expect(after.row.author).toBe("acc-0")
		expect(after.row.cause).toBe(entry)
		expect(after.fields).toBe(before.fields)
		expect(sim.failures).toEqual([])
	})

	test("a clone carries an owed re-sign", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const victim = withLog(sim, 1)
		const owner = withLog(sim, 0)
		startTick(sim)
		editLocal(victim.device, victim.space, sim.tick, "note", "n-1", [["body", "victim-1"]])
		startPush(sim, victim.device, victim.space, sim.tick)
		drain(sim, 1)
		expect(memberOf(sim, owner.device, ev(0, { op: "remove", target: 1 }))).toBe(true)
		for (let step = 0; step < 120 && owner.space.resign.length === 0; step++) startTick(sim)
		const clone = cloneDevice(owner.device, 90)
		const copy = clone.spaces.get(0)
		expect(copy?.resign).toHaveLength(1)
		expect(copy?.resign[0]?.targets).toEqual(["acc-1"])
		expect(copy?.resign[0]?.entry).toBe(owner.space.resign[0]?.entry)
	})

	test("after a key-change, the member re-signs its own rows signed under the new generation", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const victim = withLog(sim, 1)
		const owner = withLog(sim, 0)
		startTick(sim)
		editLocal(victim.device, victim.space, sim.tick, "note", "n-1", [["body", "victim-1"]])
		startPush(sim, victim.device, victim.space, sim.tick)
		drain(sim, 1)
		const event: EventOf<"member"> = {
			tick: sim.tick,
			kind: "member",
			device: 0,
			space: 0,
			op: "key-change",
			target: 1,
			generation: 1,
		}
		executeEvent(sim, event)
		drain(sim, 0)
		expect(sim.keyGenerations[1]).toBe(1)
		editLocal(owner.device, owner.space, sim.tick, "note", "n-3", [["body", "owner-1"]])
		startPush(sim, owner.device, owner.space, sim.tick)
		drain(sim, 0)
		victim.device.online = true
		sim.devices[1]?.sync(sim, 0, "pull")
		drain(sim, 1)
		const entry = owner.space.log.findIndex((candidate) => candidate.kind === "key-change")
		const row = rowOf(sim, "n-1")
		expect(row.row.author).toBe("acc-1")
		expect(row.row.cause).toBe(entry)
		// The re-sign was accepted only under the new key; a fresh edit signs under it too.
		editLocal(victim.device, victim.space, sim.tick, "note", "n-2", [["body", "victim-2"]])
		startPush(sim, victim.device, victim.space, sim.tick)
		drain(sim, 1)
		expect(victim.space.dirty.size).toBe(0)
		expect(rowOf(sim, "n-2").row.author).toBe("acc-1")
		expect(sim.failures).toEqual([])
	})
})
