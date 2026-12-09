import type { LogState } from "@trajectonomics/sync-core"
import type { DeviceSpace } from "./device-types"

/**
 * The first epoch the device does not hold that authoring needs, as sync-core's `authorEntry`
 * refuses without the keys `heldFor` needs. Only an entry that seals needs keys: one that starts an
 * epoch needs the current epoch, an `add` with history all every epoch in `1..state.epoch`, and a
 * `key-change` (the sim's stand-in for a member rotating its own keys, which re-seals the current
 * epoch to the target) the current epoch. Any other entry (a grant, say) needs none, so a device
 * without the newest envelope still authors it.
 */
export function missingEpoch(
	space: DeviceSpace,
	state: LogState,
	startsEpoch: boolean,
	addsAll: boolean,
	sealsCurrent: boolean,
): number | undefined {
	if (!startsEpoch && !addsAll && !sealsCurrent) return undefined
	const first = addsAll ? 1 : state.epoch
	for (let epoch = first; epoch <= state.epoch; epoch++) {
		if (!space.epochs.has(epoch)) return epoch
	}
	return undefined
}
