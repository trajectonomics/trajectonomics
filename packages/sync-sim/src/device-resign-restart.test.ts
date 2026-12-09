import { describe, expect, test } from "bun:test"
import type { StoredChange } from "@trajectonomics/relay/core"
import { editLocal } from "./device-edit"
import { memberOf } from "./device-member"
import { startPush } from "./device-push"
import { finishResignPage } from "./device-resign-page"
import { finishResignPush } from "./device-resign-push"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import type { EventOf } from "./events"
import { aSim, grantEpochs, logOf, modelOf } from "./fixture"
import { crashOf } from "./model-tick"
import { storeOf as relayStore } from "./relay"
import { decodeChange } from "./relay-decode"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"
import { buildWorld, startingRole } from "./world"

/** The scan's answers, proved one at a time: a lost push, a stale-log restart, and a 403 drop. */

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

/** Steps until the owner's re-sign push is in flight, and returns it. */
function toResignPush(sim: Sim, owner: Device): Outstanding {
	for (let step = 0; step < 120 && owner.outstanding?.op !== "resign"; step++) startTick(sim)
	const space = owner.spaces.get(0)
	if (space === undefined) throw new Error("no space")
	for (let step = 0; step < 120 && space.resign[0]?.phase !== "push"; step++) startTick(sim)
	const sent = owner.outstanding
	if (sent === undefined) throw new Error("the re-sign push was not sent")
	return sent
}

/** The relay's current row for a note id. */
function rowOf(sim: Sim, id: string): StoredChange {
	const rows = relayStore(sim.relay, 0).changesAfter(0, Number.MAX_SAFE_INTEGER)
	const wanted = rows.find((row) => {
		const decoded = decodeChange(sim.world, 0, row)
		return decoded.type === "note" && decoded.id === id
	})
	if (wanted === undefined) throw new Error(`no relay row for ${id}`)
	return wanted
}

/** A sim where device 1 has pushed one row and the owner has removed it, the re-sign in flight. */
function removing(): {
	readonly sim: Sim
	readonly owner: { readonly device: Device; readonly space: DeviceSpace }
	readonly sent: Outstanding
} {
	const sim = aSim(SEED)
	sim.net.faults = false
	const victim = withLog(sim, 1)
	const owner = withLog(sim, 0)
	startTick(sim)
	editLocal(victim.device, victim.space, sim.tick, "note", "n-1", [["body", "victim-1"]])
	startPush(sim, victim.device, victim.space, sim.tick)
	drain(sim, 1)
	expect(memberOf(sim, owner.device, ev(0, { op: "remove", target: 1 }))).toBe(true)
	return { sim, owner, sent: toResignPush(sim, owner.device) }
}

describe("the re-sign scan's lost and refused answers", () => {
	test("an append whose answer is lost still owes the re-sign, learned from the log", () => {
		const sim = aSim(SEED)
		sim.net.faults = false
		const victim = withLog(sim, 1)
		const owner = withLog(sim, 0)
		startTick(sim)
		editLocal(victim.device, victim.space, sim.tick, "note", "n-1", [["body", "victim-1"]])
		startPush(sim, victim.device, victim.space, sim.tick)
		drain(sim, 1)
		const relay = relayStore(sim.relay, 0)
		const beforeN = relay.meta()?.state?.n ?? 0
		expect(memberOf(sim, owner.device, ev(0, { op: "remove", target: 1 }))).toBe(true)
		// Step until the relay accepted the append, then lose answer + slot (a crash).
		for (let step = 0; step < 120 && (relay.meta()?.state?.n ?? 0) <= beforeN; step++) {
			startTick(sim)
		}
		const sent = owner.device.outstanding
		if (sent?.op !== "append") throw new Error("the append was not accepted with its answer lost")
		sim.net.queue = sim.net.queue.filter(
			(message) => !(message.dir === "down" && message.body.includes(`"id":"${sent.id}"`)),
		)
		crashOf(owner.device)
		sim.devices[0]?.sync(sim, 0, "pull")
		drain(sim, 0)
		const entry = owner.space.log.find((candidate) => candidate.kind === "remove")?.n
		const row = rowOf(sim, "n-1")
		expect(row.author).toBe("acc-0")
		expect(row.cause).toBe(entry)
		expect(sim.failures).toEqual([])
	})

	test("a push that is never answered restarts the scan and still re-signs the row", () => {
		const { sim, owner, sent } = removing()
		// The push is lost before it reaches the relay: its queued message goes, and the
		// in-flight slot with it, as a crash or a timeout leaves it.
		sim.net.queue = sim.net.queue.filter(
			(message) => !(message.dir === "up" && message.body.includes(`"id":"${sent.id}"`)),
		)
		owner.device.outstanding = undefined
		drain(sim, 0)
		const entry = owner.space.log.find((candidate) => candidate.kind === "remove")?.n
		const row = rowOf(sim, "n-1")
		expect(row.author).toBe("acc-0")
		expect(row.cause).toBe(entry)
		expect(sim.failures).toEqual([])
	})

	test("a stale-log refusal of the push restarts the scan after a log read", () => {
		const { sim, owner, sent } = removing()
		finishResignPush(sim, owner.device, owner.space, {
			id: sent.id,
			status: 422,
			body: { problem: "wrong-epoch" },
			generation: null,
		})
		const owed = owner.space.resign[0]
		expect(owed?.cursor).toBe(0)
		expect(owed?.waitingLog).toBe(true)
		expect(owner.space.needsLog).toBe(true)
		// A refusal the log does not explain throws, so grow the relay log before the read
		// runs: drop the queued push, free the in-flight slot, and append a rotate.
		sim.net.queue = sim.net.queue.filter(
			(message) => !(message.dir === "up" && message.body.includes(`"id":"${sent.id}"`)),
		)
		owner.device.outstanding = undefined
		expect(memberOf(sim, owner.device, ev(0, { op: "rotate" }))).toBe(true)
		drain(sim, 0)
		const entry = owner.space.log.find((candidate) => candidate.kind === "remove")?.n
		expect(rowOf(sim, "n-1").cause).toBe(entry)
		expect(sim.failures).toEqual([])
	})

	test("a candidate at an epoch the device does not hold is missing-key, not skipped silently", () => {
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
		owner.space.epochs.delete(1)
		drain(sim, 0)
		expect(sim.failures.map((failure) => failure.kind)).toContain("missing-key")
		expect(rowOf(sim, "n-1").author).toBe("acc-1")
	})

	test("a 403 to a scan pull reads the log and restarts the scan, owed re-sign kept", () => {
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
		const sent = owner.device.outstanding
		if (sent === undefined) throw new Error("the scan pull was not sent")
		finishResignPage(sim, owner.device, owner.space, {
			id: sent.id,
			status: 403,
			body: { problem: "not-a-member" },
			generation: null,
		})
		const owed = owner.space.resign[0]
		expect(owed?.cursor).toBe(0)
		expect(owed?.waitingLog).toBe(true)
		expect(owner.space.needsLog).toBe(true)
	})

	test("a 403 to the push drops the owed re-sign and reads the log", () => {
		const { sim, owner, sent } = removing()
		finishResignPush(sim, owner.device, owner.space, {
			id: sent.id,
			status: 403,
			body: { problem: "not-a-member" },
			generation: null,
		})
		expect(owner.space.resign).toEqual([])
		expect(owner.space.needsLog).toBe(true)
	})
})
