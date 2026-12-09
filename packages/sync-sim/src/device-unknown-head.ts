import type { PulledChange } from "@trajectonomics/sync-core"
import { startLogRead } from "./device-logread"
import type { Device, DeviceSpace } from "./device-types"
import type { Sim } from "./sim-types"
import { hexOf } from "./wire"

/**
 * A page names a log head this log lacks: the device reads the log and pulls the same cursor again.
 * The log keeps growing while it runs, so a later entry may be the one the page names: only a whole
 * read that added nothing proves the relay stores a change at a head its own log lacks
 * (`checkRefusalExplained` records `unknown-head` then, and the head is dropped for good).
 */
export function unknownHead(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	change: PulledChange,
	tick: number,
): void {
	const head = hexOf(change.log_head)
	if (space.deadHead === head) return
	space.needsLog = true
	space.refusedAt = space.log.length
	space.refusedHead = head
	startLogRead(sim, device, space, tick)
}
