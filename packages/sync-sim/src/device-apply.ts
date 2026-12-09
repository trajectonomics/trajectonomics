import type { LogState, PulledChange, RecordState } from "@trajectonomics/sync-core"
import { admit } from "./device-admit"
import { decodeOne } from "./device-decode"
import { logStateOf } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import type { Sim } from "./sim-types"

export { applyOne, type Prepared } from "./device-admit"

/**
 * Takes one pull page through the device's checks, in order (ADR 0004, ADR 0006, ADR 0002): each change
 * must verify and its author must write at the device's head (else it waits); it must decrypt; and its
 * clocks must be within a day of the device (else it is quarantined). The changes the hold catches
 * (`shouldHold`) are held for the person, and the rest are applied. A sync.* record never counts.
 */
export function processPage(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	state: LogState,
	changes: readonly PulledChange[],
	firstPull: boolean,
	tick: number,
	collect?: Map<string, RecordState>,
): void {
	const decoded = changes.flatMap((change) => decodeOne(sim, space, state, change) ?? [])
	const collected = collect ?? (space.restore?.phase === "pull" ? space.restore.pulled : undefined)
	admit(sim, device, space, decoded, firstPull, tick, collected)
}

/** Re-checks the clocks of the changes the clock check refused, once a day has passed for them (ADR 0006). */
export function retryQuarantine(sim: Sim, device: Device, space: DeviceSpace, tick: number): void {
	if (space.quarantine.length === 0) return
	const pending = space.quarantine
	space.quarantine = []
	if (logStateOf(sim, space) !== undefined) admit(sim, device, space, pending, false, tick)
}
