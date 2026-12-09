import type { LogEntry, LogState } from "@trajectonomics/sync-core"
import { logStateOf } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import { replayMemo } from "./memo"
import { roleIn, writes } from "./roles"
import type { SpaceCopy } from "./seam"
import { addFailure, type Sim } from "./sim-types"

/**
 * The model's checks after a tick: no change it applied came from an author who did not write at
 * the head the change was applied at (the `headN` its author entry keeps). An author later removed
 * or demoted does not condemn changes applied while it wrote. The writer check replays the log
 * prefix itself, not the device's own verdict.
 */
export function checkTickOf(sim: Sim, device: Device): void {
	for (const space of device.spaces.values()) checkAuthors(sim, device.index, space)
}

function checkAuthors(sim: Sim, device: number, space: DeviceSpace): void {
	const state = logStateOf(sim, space)
	if (state === undefined) return
	for (const entry of space.authorOf.values()) {
		if (writes(roleIn(state, entry.author))) continue
		if (!writesAtHead(sim, space, entry.author, entry.headN)) {
			addFailure(
				sim,
				"unauthorized-apply",
				`device ${device} applied ${entry.author} in space ${space.index}`,
			)
		}
	}
}

/** Replayed prefix states by head number, kept per copy: a prefix never changes as the log grows. */
const prefixStates = new WeakMap<
	DeviceSpace,
	Map<number, { entry: LogEntry; state: LogState | undefined }>
>()

/** Whether an author wrote at the state the log replayed to at `headN`. */
function writesAtHead(sim: Sim, space: DeviceSpace, author: string, headN: number): boolean {
	const entry = space.log[headN]
	if (entry === undefined) return false
	let byHead = prefixStates.get(space)
	if (byHead === undefined) {
		byHead = new Map()
		prefixStates.set(space, byHead)
	}
	const cached = byHead.get(headN)
	if (cached !== undefined && cached.entry === entry) {
		return cached.state !== undefined && writes(roleIn(cached.state, author))
	}
	const result = replayMemo(sim.memo, space.log.slice(0, headN + 1), space.spaceId)
	const state = result.ok ? result.state : undefined
	byHead.set(headN, { entry, state })
	return state !== undefined && writes(roleIn(state, author))
}

/**
 * A device applied nothing from a held author without an approval, and every hold it detected has
 * a report (ADR 0002). Reports are counted over the device's life, so a copy evicted with its
 * reports in it does not un-report the holds it detected.
 */
export function checkHoldsOf(sim: Sim, device: Device): void {
	const reports = device.holdReports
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
	if (copy === undefined) return { records: [], dirty: 0, state: undefined, waiting: [] }
	return {
		records: [...copy.records.values()],
		dirty: copy.dirty.size,
		state: logStateOf(sim, copy),
		waiting: [...copy.waiting.entries()].map(([blind, change]) => ({ blind, seq: change.seq })),
	}
}
