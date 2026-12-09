import { DENY_CHANCE } from "./constants"
import type { Device, DeviceSpace } from "./device"
import { decide } from "./device-hold"
import { logStateOf } from "./device-log"
import { startPull } from "./device-pull"
import { startPush } from "./device-push"
import { stepRestore } from "./device-restore"
import { chance } from "./random"
import { roleIn, writes } from "./roles"
import { accountOf, type Sim } from "./sim-types"

/**
 * One request for a device: a pull until its last pull is clean since the latest push, then a push of
 * what is dirty. A space with a held pull or a quarantined clock waits for the person or the clock and
 * pushes nothing until then. While settling, one device pushes at a time, so a push is not stale from
 * another device's push, which would only repeat its signatures. Returns whether a push was sent.
 */
export function actOn(sim: Sim, device: Device, mayPush: boolean): boolean {
	if (!device.online || device.outstanding !== undefined) return false
	const ordered = [...device.spaces.values()].sort((a, b) => a.index - b.index)
	if (steppedRestore(sim, device, ordered)) return false
	for (const space of ordered) {
		if (space.cleanEpoch !== sim.epoch) {
			startPull(sim, device, space, sim.tick)
			return false
		}
		if (mayPush && pushable(sim, device, space)) {
			startPush(sim, device, space, sim.tick)
			return true
		}
	}
	return false
}

/** Steps the first owed restore, before anything else. True when one was owed (stepped or waiting). */
function steppedRestore(sim: Sim, device: Device, ordered: readonly DeviceSpace[]): boolean {
	for (const space of ordered) {
		if (space.restore !== undefined) {
			stepRestore(sim, device, space)
			return true
		}
	}
	return false
}

function pushable(sim: Sim, device: Device, space: DeviceSpace): boolean {
	return !isBlocked(space) && space.dirty.size > 0 && isWriter(sim, device, space.index)
}

/** A space with a held pull or a quarantined clock waits for the person or the clock; it pushes nothing until then. */
function isBlocked(space: DeviceSpace): boolean {
	return space.held.length > 0 || space.quarantine.length > 0
}

function isWriter(sim: Sim, device: Device, index: number): boolean {
	const space = device.spaces.get(index)
	const state = space === undefined ? undefined : logStateOf(sim, space)
	return state !== undefined && writes(roleIn(state, accountOf(sim, device).id))
}

/** The device's part of the drained check: nothing in flight, and every writer's dirty records pushed. */
export function drainedOf(sim: Sim, device: Device): boolean {
	if (device.outstanding !== undefined) return false
	return [...device.spaces.values()].every(
		(space) =>
			(space.restore === undefined || waitsOnClock(space)) &&
			space.cleanEpoch === sim.epoch &&
			(isBlocked(space) || space.dirty.size === 0 || !isWriter(sim, device, space.index)),
	)
}

/**
 * An owed restore whose re-stamp waits for a quarantined clock: like a blocked push, it waits for the
 * settle's clock shift, so it does not hold up the drain that comes before the shift.
 */
function waitsOnClock(space: DeviceSpace): boolean {
	return space.restore?.phase === "restamp" && space.quarantine.length > 0
}

/** The device's part of the quiet check: no held pull, no quarantined clock and no owed restore left. */
export function quietOf(device: Device): boolean {
	return [...device.spaces.values()].every(
		(space) =>
			space.held.length === 0 && space.quarantine.length === 0 && space.restore === undefined,
	)
}

/**
 * Decides the device's held pulls until none is left. Deny is drawn only when `mayDeny` is set, and the
 * draw comes before each decision, so the loop may draw once more than it decides: that is the model's
 * settle stream, and it stays as it is.
 */
export function settleDecideOf(
	sim: Sim,
	device: Device,
	rng: () => number,
	mayDeny: boolean,
): void {
	let decided = true
	while (decided) decided = decide(sim, device, !mayDeny || chance(rng, DENY_CHANCE), sim.tick)
}
