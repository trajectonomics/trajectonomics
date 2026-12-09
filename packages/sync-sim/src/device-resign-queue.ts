import { refuseStaleLog } from "./device-logread"
import type { OwedResign } from "./device-resign-types"
import type { Device, DeviceSpace } from "./device-types"
import type { Sim } from "./sim-types"

/** Owes a re-sign in a space, unless the device already owes one for the same entry from the same source. */
export function oweResign(
	space: DeviceSpace,
	entry: number,
	targets: readonly string[],
	source: OwedResign["source"],
): void {
	const known = space.resign.some((owed) => owed.entry === entry && owed.source === source)
	if (!known) {
		space.resign.push({
			entry,
			targets,
			source,
			cursor: 0,
			more: false,
			phase: "pull",
			waitingLog: false,
		})
	}
}

/** The first re-sign the space owes, the one stepped. */
export function firstResign(space: DeviceSpace): OwedResign | undefined {
	return space.resign[0]
}

/** Drops the first owed re-sign: done, refused, or no longer owed. */
export function dropFirstResign(space: DeviceSpace): void {
	space.resign.shift()
}

/** Drops every owed re-sign from a key-change: they are owed only while the account writes. */
export function dropKeyResigns(space: DeviceSpace): void {
	space.resign = space.resign.filter((owed) => owed.source !== "key-change")
}

/**
 * A stale-log refusal in the scan: nothing was written, so the log is read, and the scan then
 * restarts from 0 instead of continuing from the cursor it had.
 */
export function restartResignAfterLog(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	owed: OwedResign,
): void {
	owed.cursor = 0
	owed.more = false
	owed.phase = "pull"
	owed.waitingLog = true
	refuseStaleLog(sim, device, space)
}
