import type { LogState, Member, Role } from "@trajectonomics/sync-core"
import type { Event, MemberOp } from "./events"
import { pick } from "./random"
import { roleIn } from "./roles"
import type { SimDevice } from "./seam"
import { accountOf, type Sim } from "./sim-types"

const GRANTED: readonly Role[] = ["admin", "writer", "reader"]

type Candidate = {
	readonly device: SimDevice
	readonly space: number
	readonly state: LogState
}

/**
 * A membership event: an owner's device, online, idle, owing no restore and no re-sign, holding
 * the space with a replayable log, appends one entry. The op is chosen from that device's own log
 * state: an `add` of a non-member (weighted sixfold while one exists, never drawn without one),
 * a `set-role` of a non-owner member to a different granted role (reader included), a `rotate`,
 * a `remove` of a non-owner member, or a `key-change` of any member at its next generation.
 */
export function chooseMember(sim: Sim, rng: () => number): Event | undefined {
	const candidates = sim.devices.flatMap((device) =>
		device.online && !device.busy()
			? device.spaces().flatMap((space) => candidateOf(sim, device, space))
			: [],
	)
	if (candidates.length === 0) return undefined
	const { device, space, state } = pick(rng, candidates)
	const nonOwner = state.members.filter((member) => member.role !== "owner")
	const outsiders = sim.world.accounts.filter((account) => roleIn(state, account.id) === undefined)
	const op = weightedOp(rng, outsiders.length > 0, state.members.length > 0, nonOwner.length > 0)
	if (op === undefined) return undefined
	return eventOf(sim, rng, device, space, state, op, outsiders, nonOwner)
}

function candidateOf(sim: Sim, device: SimDevice, space: number): Candidate[] {
	if (device.owesRestore(space) || device.owesResign(space)) return []
	const state = device.view(sim, space).state
	return state !== undefined && state.owner === accountOf(sim, device).id
		? [{ device, space, state }]
		: []
}

/** The roles a member may move to: any granted role that differs, reader from admin or writer included. */
function allowedRoles(current: Role): Role[] {
	return GRANTED.filter((granted) => granted !== current)
}

/**
 * The op, drawn by weight out of at least 1: an `add` (6, only while an outsider exists), a
 * `set-role` (0.2, while a non-owner member exists), a `rotate` (0.1), a `remove` (0.2, only
 * while a non-owner member exists) and a `key-change` (0.2, while any member exists). The rest
 * of the draw is no op, so a space with nothing but a rotate to draw does not rotate on every
 * member event.
 */
function weightedOp(
	rng: () => number,
	outsiders: boolean,
	hasMember: boolean,
	hasNonOwner: boolean,
): MemberOp | undefined {
	const weights: ReadonlyArray<readonly [MemberOp, number]> = [
		["add", outsiders ? 6 : 0],
		["set-role", hasNonOwner ? 0.2 : 0],
		["rotate", 0.1],
		["remove", hasNonOwner ? 0.2 : 0],
		["key-change", hasMember ? 0.2 : 0],
	]
	const total = weights.reduce((sum, [, weight]) => sum + weight, 0)
	let draw = rng() * Math.max(total, 1)
	for (const [op, weight] of weights) {
		draw -= weight
		if (draw < 0) return op
	}
	return undefined
}

function eventOf(
	sim: Sim,
	rng: () => number,
	device: SimDevice,
	space: number,
	state: LogState,
	op: MemberOp,
	outsiders: readonly { readonly index: number }[],
	nonOwner: readonly Member[],
): Event {
	const base = { tick: sim.tick, kind: "member" as const, device: device.index, space, op }
	if (op === "add") {
		const target = pick(rng, outsiders)
		return { ...base, target: target.index, role: pick(rng, GRANTED) }
	}
	if (op === "rotate") return base
	if (op === "key-change") {
		const member = pick(rng, state.members)
		const target = sim.world.accounts.find((account) => account.id === member.account_id)
		const index = target?.index ?? 0
		return { ...base, target: index, generation: (sim.keyGenerations[index] ?? 0) + 1 }
	}
	const member = pick(rng, nonOwner)
	const target = sim.world.accounts.find((account) => account.id === member.account_id)
	if (op === "remove") return { ...base, target: target?.index ?? 0 }
	return {
		...base,
		target: target?.index ?? 0,
		role: pick(rng, allowedRoles(member.role)),
	}
}
