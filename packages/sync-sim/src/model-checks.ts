import { logStateOf } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import { roleIn, writes } from "./roles"
import type { SpaceCopy } from "./seam"
import { addFailure, type Sim } from "./sim-types"

/**
 * The model's checks after a tick: no change it applied came from an author who does not write at the
 * head of its replayed log. The writer check reads the device's replayed state, not its own verdict.
 */
export function checkTickOf(sim: Sim, device: Device): void {
	for (const space of device.spaces.values()) checkAuthors(sim, device.index, space)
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

/** A device applied nothing from a held author without an approval, and every hold it detected has a report (ADR 0002). */
export function checkHoldsOf(sim: Sim, device: Device): void {
	const reports = [...device.spaces.values()].reduce((sum, space) => sum + space.reports.length, 0)
	if (device.silentApplies > 0 || reports !== device.holdsDetected) {
		addFailure(
			sim,
			"hold-not-reported",
			`device ${device.index}: ${reports} reports for ${device.holdsDetected} holds`,
		)
	}
}

/** A device's copy of a space as the final checks read it: its records, its dirty count and its replayed state. */
export function viewOf(sim: Sim, device: Device, space: number): SpaceCopy {
	const copy = device.spaces.get(space)
	if (copy === undefined) return { records: [], dirty: 0, state: undefined }
	return {
		records: [...copy.records.values()],
		dirty: copy.dirty.size,
		state: logStateOf(sim, copy),
	}
}
