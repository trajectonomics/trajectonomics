import { startLog } from "./device-member"
import { logStateOf } from "./device-log"
import { signerOf } from "./device-signer"
import type { EventOf } from "./events"
import { membershipEntry } from "./member-entry"
import type { Sim } from "./sim-types"

/**
 * A membership event: only a device of the space's owner account writes one, and only when it is online and
 * idle. The entry is built from that device's own log head, so a stale device's entry is refused and dropped.
 */
export function executeMember(sim: Sim, event: EventOf<"member">): void {
	const device = sim.devices[event.device]
	const space = device?.spaces.get(event.space)
	if (device === undefined || space === undefined || !device.online) return
	if (device.outstanding !== undefined || device.account !== sim.world.spaces[event.space]?.owner) {
		return
	}
	const state = logStateOf(sim, space)
	const signer = state === undefined ? undefined : signerOf(sim, device, state)
	if (state === undefined || signer === undefined) return
	if (event.op === "key-change" && event.target !== undefined) {
		const newest = sim.generations[event.target] ?? 0
		sim.generations[event.target] = Math.max(newest, event.generation ?? 0)
	}
	const built = membershipEntry(sim, device, space, state, signer, event)
	if (built !== undefined) startLog(sim, device, space, built, sim.tick)
}
