import { logStateOf } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import { roleIn, writes } from "./roles"
import { accountOf, addFailure, type Sim } from "./sim-types"

/**
 * The invariants checked after every tick (ADR 0008): every device's log replays, no device applied a
 * change from an author who did not write at its head, no device holds an epoch key from after its account
 * left (ADR 0004), and nothing the relay stores holds the run's marker.
 */
export function tickChecks(sim: Sim): void {
	const leak = sim.relay.leaks[0]
	if (leak !== undefined) addFailure(sim, "marker-at-relay", leak)
	for (const device of sim.devices) {
		for (const space of device.spaces.values()) {
			checkAuthors(sim, device.index, space)
			checkKeys(sim, device, space)
		}
	}
}

/**
 * An applied change's author writes at the device's head: read from the replayed state for a change applied
 * at the head now, and from the verdict recorded when it was applied for an older one (ADR 0002).
 */
function checkAuthors(sim: Sim, device: number, space: DeviceSpace): void {
	const state = logStateOf(sim, space)
	if (state === undefined) return
	for (const entry of space.authorOf.values()) {
		const atHead = entry.appliedN === space.log.length - 1
		const allowed = atHead ? writes(roleIn(state, entry.author)) : entry.writer
		if (!allowed) {
			addFailure(
				sim,
				"unauthorized-apply",
				`device ${device} applied ${entry.author} in space ${space.index}`,
			)
		}
	}
}

/**
 * A device holds no epoch key past the epoch its account last held one: while a member, every key is up to
 * the head's epoch; once removed, nothing from an epoch that started after the account left (ADR 0004).
 */
function checkKeys(sim: Sim, device: Device, space: DeviceSpace): void {
	const state = logStateOf(sim, space)
	if (state === undefined) return
	const member = roleIn(state, accountOf(sim, device).id) !== undefined
	const limit = member ? state.epoch : space.memberEpoch
	const late = [...space.usedEpochs].find((epoch) => epoch > limit)
	if (late !== undefined) {
		addFailure(
			sim,
			"epoch-key-held",
			`device ${device.index} space ${space.index} holds epoch ${late} past ${limit}`,
		)
	}
}
