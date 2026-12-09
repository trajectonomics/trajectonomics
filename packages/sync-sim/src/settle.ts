import { tickChecks } from "./checks-tick"
import { DRAIN_LIMIT, SETTLE_ROUNDS, SETTLE_SHIFT_MS } from "./constants"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"

/**
 * Settles a run (ADR 0008): every device online, the network without faults, then rounds of drain,
 * decide and time shift. A round ends when nothing is in flight, every writer has pushed, every pull
 * has come back clean since the last push, and no hold or quarantine is left. Deny is drawn only in
 * rounds 1 and 2. What a device does in each step is the device's own (`model-settle.ts`).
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
	for (const device of sim.devices) {
		device.drift += SETTLE_SHIFT_MS
		device.shifted(sim)
	}
	return drain(sim) && quiet(sim)
}

/** Runs ticks until the network is quiet. Every drain runs at least one tick, so a clock shift is retried. */
function drain(sim: Sim): boolean {
	for (let step = 0; step < DRAIN_LIMIT; step++) {
		let pushing = sim.devices.some((device) => device.pushing())
		for (const device of sim.devices) {
			if (device.settleAct(sim, !pushing)) pushing = true
		}
		startTick(sim)
		tickChecks(sim)
		if (drained(sim)) return true
	}
	return false
}

function drained(sim: Sim): boolean {
	if (sim.net.queue.length > 0) return false
	return sim.devices.every((device) => device.drained(sim))
}

/** Every held pull is decided: approved, or denied in rounds 1 and 2 when the draw says so. */
function decideAll(sim: Sim, rng: () => number, mayDeny: boolean): void {
	for (const device of sim.devices) device.settleDecide(sim, rng, mayDeny)
}

function quiet(sim: Sim): boolean {
	if (!drained(sim)) return false
	return sim.devices.every((device) => device.quiet())
}
