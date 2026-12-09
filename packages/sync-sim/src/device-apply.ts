import type { LogState, PulledChange } from "@trajectonomics/sync-core"
import { admit } from "./device-admit"
import { decodeOne } from "./device-decode"
import { logStateOf } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import { roleIn, writes } from "./roles"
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
): void {
	const decoded = changes.flatMap((change) => decodeOne(sim, space, state, change) ?? [])
	admit(sim, device, space, decoded, firstPull, tick)
}

/**
 * Re-checks the clocks of the changes the clock check refused, once a day has passed for them
 * (ADR 0006). The author is re-checked against the current head, as the engines re-check a
 * quarantined change: one whose author no longer writes is dropped, not applied — it reaches the
 * device again, re-signed, through the re-sign or an ordinary pull.
 */
export function retryQuarantine(sim: Sim, device: Device, space: DeviceSpace, tick: number): void {
	if (space.quarantine.length === 0) return
	const state = logStateOf(sim, space)
	const pending = space.quarantine
	space.quarantine = []
	if (state === undefined) return
	const writable = pending.filter((item) => writes(roleIn(state, item.change.author)))
	admit(sim, device, space, writable, false, tick)
}
