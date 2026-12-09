import { describe, expect, test } from "bun:test"
import type { Envelope } from "@trajectonomics/sync-core"
import { finishAppend, memberOf } from "./device-member"
import type { Device, DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import { aSim, grantEpochs, logOf, modelOf } from "./fixture"
import { type BuiltEntry, buildMemberEntry } from "./member-entry"
import { callRelay } from "./relay-calls"
import type { Sim } from "./sim-types"
import { b64 } from "./wire"

/** An owner's device with its genesis log and the epochs its envelopes hold, ready to build from its head. */
function ownerAt(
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

function built(sim: Sim, device: Device, space: DeviceSpace, event: EventOf<"member">): BuiltEntry {
	const made = buildMemberEntry(sim, device, space, event)
	if (made === undefined) throw new Error("the entry builder refused the draft")
	return made
}

/** Appends a built entry through the real relay core, and mirrors the accept into the builder's log. */
function appended(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	made: BuiltEntry,
	author: number,
): void {
	const reply = callRelay(sim, {
		space: space.index,
		author,
		method: "POST",
		op: "log",
		body: { entry: made.entry, envelopes: made.envelopes.map(wire) },
	})
	expect(reply.status).toBe(200)
	finishAppend(
		sim,
		device,
		space,
		{
			id: "test.append",
			op: "append",
			space: space.index,
			sent: sim.tick,
			keys: [],
			snapshot: new Map(),
			epoch: sim.epoch,
			entry: made.entry,
			envelopes: made.envelopes,
		},
		reply,
	)
}

function wire(envelope: Envelope): Record<string, unknown> {
	return { recipient: envelope.recipient, epoch: envelope.epoch, sealed: b64(envelope.sealed) }
}

const member = (device: number, space: number, extra: object): EventOf<"member"> =>
	({ tick: 0, kind: "member", device, space, ...extra }) as EventOf<"member">

describe("the membership entry builder", () => {
	test("a rotate starts epoch 2, carries an envelope at it for every member, and the relay accepts it", () => {
		const sim = aSim(3)
		const { device, space } = ownerAt(sim, 0, 0)
		const made = built(sim, device, space, member(0, 0, { op: "rotate" }))
		const members = sim.world.spaces[0]?.members.map((entry) => entry.account) ?? []
		expect(made.entry.kind).toBe("rotate")
		expect(made.entry.epoch).toBe(2)
		expect(made.entry.key_commit).toBeDefined()
		expect(made.envelopes.map((e) => e.epoch)).toEqual(members.map(() => 2))
		expect(made.envelopes.map((e) => e.recipient).sort()).toEqual(
			members
				.flatMap((a) => {
					const id = sim.world.accounts[a]?.id
					return id === undefined ? [] : [id]
				})
				.sort(),
		)
		appended(sim, device, space, made, 0)
	})

	test("an add with history all carries one envelope per held epoch for the new member, and the relay accepts it", () => {
		const sim = aSim(4)
		const { device, space } = ownerAt(sim, 1, 1)
		appended(sim, device, space, built(sim, device, space, member(1, 1, { op: "rotate" })), 1)
		const target = sim.world.accounts[0]
		if (target === undefined) throw new Error("no account 0")
		const made = built(sim, device, space, member(1, 1, { op: "add", target: 0, role: "writer" }))
		expect(made.entry.epoch).toBe(2)
		expect(made.envelopes.map((e) => [e.recipient, e.epoch])).toEqual([
			[target.id, 1],
			[target.id, 2],
		])
		appended(sim, device, space, made, 1)
	})

	test("a device lacking the current epoch does not author: missing-key, no request, member false", () => {
		const sim = aSim(3)
		const { device, space } = ownerAt(sim, 0, 0)
		space.epochs.delete(1)
		expect(memberOf(sim, device, member(0, 0, { op: "rotate" }))).toBe(false)
		expect(device.outstanding).toBeUndefined()
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["missing-key"])
		expect(sim.failures[0]?.detail).toContain("epoch 1")
	})

	test("a key-change lacking the current epoch does not author, and raises no generation", () => {
		const sim = aSim(3)
		const { device, space } = ownerAt(sim, 0, 0)
		space.epochs.delete(1)
		const event = member(0, 0, { op: "key-change", target: 1, generation: 1 })
		expect(memberOf(sim, device, event)).toBe(false)
		expect(device.outstanding).toBeUndefined()
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["missing-key"])
		expect(sim.keyGenerations[1] ?? 0).toBe(0)
	})

	test("an add with history all lacking a past epoch does not author, likewise", () => {
		const sim = aSim(4)
		const { device, space } = ownerAt(sim, 1, 1)
		appended(sim, device, space, built(sim, device, space, member(1, 1, { op: "rotate" })), 1)
		space.epochs.delete(1)
		const event = member(1, 1, { op: "add", target: 0, role: "writer" })
		expect(memberOf(sim, device, event)).toBe(false)
		expect(device.outstanding).toBeUndefined()
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["missing-key"])
		expect(sim.failures[0]?.detail).toContain("epoch 1")
	})

	test("a set-role from admin to writer starts an epoch, and the relay accepts it", () => {
		const sim = aSim(3)
		const { device, space } = ownerAt(sim, 0, 0)
		const made = built(
			sim,
			device,
			space,
			member(0, 0, { op: "set-role", target: 1, role: "writer" }),
		)
		expect(made.entry.epoch).toBe(2)
		expect(made.entry.key_commit).toBeDefined()
		expect(made.entry.envelopes_hash).toBeDefined()
		expect(made.envelopes.every((e) => e.epoch === 2)).toBe(true)
		expect(made.envelopes).toHaveLength(3)
		appended(sim, device, space, made, 0)
	})

	test("a set-role from writer to admin starts no epoch and carries no envelopes, and the relay accepts it", () => {
		const sim = aSim(3)
		const { device, space } = ownerAt(sim, 0, 0)
		const made = built(
			sim,
			device,
			space,
			member(0, 0, { op: "set-role", target: 2, role: "admin" }),
		)
		expect(made.entry.epoch).toBe(1)
		expect(made.entry.key_commit).toBeUndefined()
		expect(made.entry.envelopes_hash).toBeUndefined()
		expect(made.envelopes).toEqual([])
		appended(sim, device, space, made, 0)
	})

	test("a grant seals nothing, so a device without the current epoch still authors it", () => {
		const sim = aSim(3)
		const { device, space } = ownerAt(sim, 0, 0)
		space.epochs.delete(1)
		const event = member(0, 0, { op: "set-role", target: 2, role: "admin" })
		const made = built(sim, device, space, event)
		expect(made.entry.epoch).toBe(1)
		expect(sim.failures).toEqual([])
		appended(sim, device, space, made, 0)
	})
})
