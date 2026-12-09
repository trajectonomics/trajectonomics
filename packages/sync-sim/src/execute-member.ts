import type { EventOf } from "./events"
import type { Sim } from "./sim-types"
import { targetOf } from "./target"

/**
 * A membership event: the device appends the entry it names through the relay. A device that is
 * offline, busy, or holds no copy of the space ignores it (`targetOf`, then the seam's own guard).
 */
export function executeMember(sim: Sim, event: EventOf<"member">): void {
	const device = targetOf(sim, event.device, event.space)
	if (device === undefined) return
	if (event.op === "key-change" && event.target !== undefined && event.generation !== undefined) {
		sim.keyGenerations[event.target] = event.generation
	}
	device.member(sim, event)
}
