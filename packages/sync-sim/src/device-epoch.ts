import type { Device, DeviceSpace } from "./device-types"
import { logStateOf } from "./device-log"
import { roleIn } from "./roles"
import { accountOf, type Sim } from "./sim-types"

/** The keys of one epoch as a device uses them: the space id, the index key and that epoch's space key. */
export type EpochKeys = {
	readonly spaceId: Uint8Array
	readonly indexKey: Uint8Array
	readonly spaceKey: Uint8Array
}

/**
 * The keys of one epoch, for a device to use. A device gets an epoch's key only while its account is a
 * member at its log's head, and only for epochs up to that head: `history: all` gives every epoch so
 * far (ADR 0004). An evicted device gets no new keys. Every key a device uses is read here.
 */
export function keysFor(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	epoch: number,
): EpochKeys | undefined {
	const state = logStateOf(sim, space)
	if (state === undefined || roleIn(state, accountOf(sim, device).id) === undefined) return undefined
	if (!Number.isSafeInteger(epoch) || epoch < 1 || epoch > state.epoch) return undefined
	space.usedEpochs.add(epoch)
	space.memberEpoch = state.epoch
	const ring = sim.world.keyring
	return {
		spaceId: ring.spaceId(space.index),
		indexKey: ring.indexKey(space.index),
		spaceKey: ring.spaceKey(space.index, epoch),
	}
}
