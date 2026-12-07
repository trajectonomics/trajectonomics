import { startRestore } from "./device-restore"
import { roleAt } from "./device-role"
import type { EventOf } from "./events"
import { administers } from "./roles"
import type { Sim } from "./sim-types"

/** A restore: an owner or admin device, online and idle, asks the relay for the history and restores to the tick. */
export function executeRestore(sim: Sim, event: EventOf<"restore">): void {
	const device = sim.devices[event.device]
	const space = device?.spaces.get(event.space)
	if (device === undefined || space === undefined || !device.online) return
	if (device.outstanding !== undefined || !administers(roleAt(sim, device, space))) return
	startRestore(sim, device, space, event.toTick, sim.tick)
}
