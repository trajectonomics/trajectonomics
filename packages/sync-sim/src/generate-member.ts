import type { Member, Role } from "@trajectonomics/sync-core"
import { logStateOf } from "./device-log"
import type { Event, MemberOp } from "./events"
import { int, pick } from "./random"
import type { Sim } from "./sim-types"

const GRANTED: readonly Role[] = ["admin", "writer", "reader"]

type Choice = { readonly target?: number; readonly role?: Role; readonly generation?: number }

/**
 * A membership event for an owner's device, chosen from that device's own log: an add of a non-member, a
 * remove or a role change of a non-owner member, a rotate, or a key-change of a member's keys. Every choice
 * goes into the event, so the trace replays without the generator.
 */
export function chooseMember(sim: Sim, rng: () => number): Event | undefined {
	const space = int(rng, sim.world.spaces.length)
	const owner = sim.world.spaces[space]?.owner
	const ready = sim.devices.filter(
		(device) =>
			device.account === owner &&
			device.online &&
			device.outstanding === undefined &&
			device.spaces.has(space),
	)
	if (ready.length === 0) return undefined
	const device = pick(rng, ready)
	const copy = device.spaces.get(space)
	const state = copy === undefined ? undefined : logStateOf(sim, copy)
	if (state === undefined) return undefined
	const op = weightedOp(rng, outsidersOf(sim, state.members).length > 0)
	const choice = choiceOf(sim, rng, op, state.members)
	if (choice === undefined) return undefined
	return { tick: sim.tick, kind: "member", device: device.index, space, op, ...choice }
}

/**
 * The op, drawn by weight. An `add` needs a non-member, which a run seldom has (only a remove makes one), so
 * it weighs six times the others while there is one; with none it is not drawn, so the others get their share.
 */
function weightedOp(rng: () => number, outsiders: boolean): MemberOp {
	const weights: ReadonlyArray<readonly [MemberOp, number]> = [
		["add", outsiders ? 6 : 0],
		["remove", 1],
		["set-role", 1],
		["rotate", 1],
		["key-change", 1],
	]
	const total = weights.reduce((sum, [, weight]) => sum + weight, 0)
	let draw = rng() * total
	for (const [op, weight] of weights) {
		draw -= weight
		if (draw < 0) return op
	}
	return "key-change"
}

function outsidersOf(sim: Sim, members: readonly Member[]) {
	return sim.world.accounts.filter(
		(account) => !members.some((member) => member.account_id === account.id),
	)
}

function choiceOf(
	sim: Sim,
	rng: () => number,
	op: MemberOp,
	members: readonly Member[],
): Choice | undefined {
	const others = members.filter((member) => member.role !== "owner")
	switch (op) {
		case "add": {
			const outsiders = outsidersOf(sim, members)
			if (outsiders.length === 0) return undefined
			const target = pick(rng, outsiders).index
			return { target, role: pick(rng, GRANTED), generation: sim.generations[target] ?? 0 }
		}
		case "remove": {
			const target = indexOf(sim, others.map((member) => member.account_id), rng)
			return target === undefined ? undefined : { target }
		}
		case "set-role": {
			const member = others.length === 0 ? undefined : pick(rng, others)
			if (member === undefined) return undefined
			const role = pick(
				rng,
				GRANTED.filter((granted) => granted !== member.role),
			)
			return { target: indexOfId(sim, member.account_id), role }
		}
		case "rotate":
			return {}
		case "key-change": {
			const target = indexOf(sim, members.map((member) => member.account_id), rng)
			if (target === undefined) return undefined
			return { target, generation: (sim.generations[target] ?? 0) + 1 }
		}
	}
}

function indexOf(sim: Sim, ids: readonly string[], rng: () => number): number | undefined {
	if (ids.length === 0) return undefined
	return indexOfId(sim, pick(rng, ids))
}

function indexOfId(sim: Sim, id: string): number {
	return sim.world.accounts.find((account) => account.id === id)?.index ?? 0
}
