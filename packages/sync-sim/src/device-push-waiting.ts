import { blindId, type LogState, toHex } from "@trajectonomics/sync-core"
import { keysFor, logStateOf } from "./device-log"
import type { DeviceSpace } from "./device-types"
import type { Sim } from "./sim-types"

/**
 * Whether a dirty record is blocked by a waiting change for its blind id. The blind id names the
 * record by type and id under the space's index key, as a pulled change names it.
 */
export function blockedByWaiting(
	sim: Sim,
	space: DeviceSpace,
	state: LogState,
	key: string,
): boolean {
	const record = space.records.get(key)
	const keys = keysFor(sim, space, state.epoch)
	if (record === undefined || keys === undefined) return false
	return space.waiting.has(toHex(blindId(keys.indexKey, record.type, record.id)))
}

/** Whether any dirty record of a space can be pushed: not blocked by a waiting change. */
export function pushableDirty(sim: Sim, space: DeviceSpace): boolean {
	if (space.dirty.size === 0) return false
	const state = logStateOf(sim, space)
	if (state === undefined) return true
	return [...space.dirty.keys()].some((key) => !blockedByWaiting(sim, space, state, key))
}
