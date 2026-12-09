import { expectedVersions } from "./checks-restore"
import type { EventOf } from "./events"
import type { Sim } from "./sim-types"
import { targetOf } from "./target"

/**
 * An owner restore event: the device takes the restore and steps it, and the run records it with the
 * expected versions the checker computes now from the relay's store, independently of the device.
 * A device that cannot take it (no copy of the space, or a restore already owed there) records nothing.
 */
export function executeRestore(sim: Sim, event: EventOf<"restore">): void {
	const device = targetOf(sim, event.device, event.space)
	if (device === undefined || device.account !== sim.world.spaces[event.space]?.owner) return
	if (!device.restore(sim, event.space, event.toTick)) return
	sim.restores.push({
		device: event.device,
		space: event.space,
		toTick: event.toTick,
		atTick: sim.tick,
		expected: expectedVersions(sim, event.space, event.toTick),
		matched: false,
	})
}
