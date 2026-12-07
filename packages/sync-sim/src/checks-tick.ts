import { logStateOf } from "./device-log"
import type { DeviceSpace } from "./device-types"
import { roleIn, writes } from "./roles"
import { addFailure, type Sim } from "./sim-types"

/**
 * The invariants checked after every tick (ADR 0008): every device's log replays, no device applied a
 * change from an author who does not write at its head, and nothing the relay stores holds the run's
 * marker. The writer check reads the device's replayed state, not the device's own verdict.
 */
export function tickChecks(sim: Sim): void {
	const leak = sim.relay.leaks[0]
	if (leak !== undefined) addFailure(sim, "marker-at-relay", leak)
	for (const device of sim.devices) {
		for (const space of device.spaces.values()) checkAuthors(sim, device.index, space)
	}
}

function checkAuthors(sim: Sim, device: number, space: DeviceSpace): void {
	const state = logStateOf(sim, space)
	if (state === undefined) return
	for (const entry of space.authorOf.values()) {
		if (!writes(roleIn(state, entry.author))) {
			addFailure(
				sim,
				"unauthorized-apply",
				`device ${device} applied ${entry.author} in space ${space.index}`,
			)
		}
	}
}
