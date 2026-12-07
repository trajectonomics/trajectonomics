import { tickChecks } from "./checks-tick"
import { DENY_CHANCE, DRAIN_LIMIT, SETTLE_ROUNDS, SETTLE_SHIFT_MS } from "./constants"
import type { Device, DeviceSpace } from "./device"
import { decide } from "./device-hold"
import { startPull } from "./device-pull"
import { startPush } from "./device-push"
import { driveResign } from "./device-resign"
import { roleAt } from "./device-role"
import { chance } from "./random"
import { writes } from "./roles"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"

/**
 * Settles a run (ADR 0008): every device online, the network without faults, then rounds of drain,
 * decide and time shift. A round ends when nothing is in flight, every writer has pushed, every pull
 * has come back clean since the last write, and no hold or quarantine is left. Deny is drawn only in
 * rounds 1 and 2. An evicted space is skipped, apart from one pull attempt per drain.
 */
export function settle(sim: Sim, rng: () => number): boolean {
	for (const device of sim.devices) {
		device.online = true
		device.restartAt = undefined
	}
	sim.net.faults = false
	let settled = false
	for (let round = 1; round <= SETTLE_ROUNDS && !settled; round++) {
		settled = settleRound(sim, rng, round)
	}
	sim.net.faults = true
	return settled
}

/** One round: drain, decide, drain, shift the clocks, drain. Returns whether the space is quiet afterwards. */
function settleRound(sim: Sim, rng: () => number, round: number): boolean {
	if (!drain(sim)) return false
	decideAll(sim, rng, round <= 2)
	if (!drain(sim)) return false
	for (const device of sim.devices) device.drift += SETTLE_SHIFT_MS
	return drain(sim) && quiet(sim)
}

/** Runs ticks until the network is quiet. Every drain runs at least one tick, so a clock shift is retried. */
function drain(sim: Sim): boolean {
	for (const device of sim.devices) {
		for (const space of device.spaces.values()) space.attempted = false
	}
	for (let step = 0; step < DRAIN_LIMIT; step++) {
		let pushing = sim.devices.some((device) => device.outstanding?.op === "push")
		for (const device of sim.devices) {
			if (actOn(sim, device, !pushing)) pushing = true
		}
		startTick(sim)
		tickChecks(sim)
		if (drained(sim)) return true
	}
	return false
}

/**
 * One request for a device. A re-sign in progress drives itself. Otherwise a pull until its last pull is
 * clean since the latest write, then a push of what is dirty. An evicted space makes one pull attempt per
 * drain. A space with a held pull or a quarantined clock waits for the person or the clock. While
 * settling, one device pushes at a time. Returns whether a push was sent.
 */
function actOn(sim: Sim, device: Device, mayPush: boolean): boolean {
	if (!device.online || device.outstanding !== undefined) return false
	if (device.resign !== undefined) {
		driveResign(sim, device, sim.tick)
		return false
	}
	for (const space of [...device.spaces.values()].sort((a, b) => a.index - b.index)) {
		if (space.evicted) {
			if (!space.attempted) {
				space.attempted = true
				startPull(sim, device, space, sim.tick)
				return false
			}
			continue
		}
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

function pushable(sim: Sim, device: Device, space: DeviceSpace): boolean {
	return !isBlocked(space) && space.dirty.size > 0 && isWriter(sim, device, space.index)
}

/** A space with a held pull or a quarantined clock waits for the person or the clock; it pushes nothing until then. */
function isBlocked(space: DeviceSpace): boolean {
	return space.held.length > 0 || space.quarantine.length > 0
}

function isWriter(sim: Sim, device: Device, index: number): boolean {
	const space = device.spaces.get(index)
	return space !== undefined && writes(roleAt(sim, device, space))
}

function drained(sim: Sim): boolean {
	if (sim.net.queue.length > 0) return false
	return sim.devices.every((device) => {
		if (device.outstanding !== undefined || device.resign !== undefined) return false
		return [...device.spaces.values()].every(
			(space) =>
				space.evicted ||
				(space.cleanEpoch === sim.epoch &&
					(isBlocked(space) || space.dirty.size === 0 || !isWriter(sim, device, space.index))),
		)
	})
}

/** Every held pull is decided: approved, or denied in rounds 1 and 2 when the draw says so. */
function decideAll(sim: Sim, rng: () => number, mayDeny: boolean): void {
	for (const device of sim.devices) {
		let decided = true
		while (decided) decided = decide(sim, device, !mayDeny || chance(rng, DENY_CHANCE), sim.tick)
	}
}

function quiet(sim: Sim): boolean {
	if (!drained(sim)) return false
	return sim.devices.every((device) =>
		[...device.spaces.values()].every(
			(space) => space.evicted || (space.held.length === 0 && space.quarantine.length === 0),
		),
	)
}
