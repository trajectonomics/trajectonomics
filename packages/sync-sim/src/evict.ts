import { storeOf } from "./relay"
import { roleIn } from "./roles"
import type { SimDevice } from "./seam"
import type { Sim } from "./sim-types"

/**
 * A device drops its copy of a space it is no longer a member of: the copy goes away whole, and the
 * oracle loses every local-edit entry that device added for the space. Relay-acknowledged entries
 * stay, as do other devices' edits. Counted once per copy dropped. When the account is a member
 * at the relay's head again — re-added while the evicting log answer was in flight, so the join
 * saw the stale copy still held — the device takes an empty copy instead, as its next `GET /v1/me`
 * would leave it; its first sync then reads the whole log.
 */
export function evictedOf(sim: Sim, device: SimDevice, space: number): void {
	if (!device.has(space)) return
	device.evict(space)
	for (let index = sim.acked.length - 1; index >= 0; index--) {
		const acked = sim.acked[index]
		if (acked !== undefined && acked.local === true && acked.device === device.index) {
			if (acked.space === space) sim.acked.splice(index, 1)
		}
	}
	sim.evictions += 1
	const head = storeOf(sim.relay, space).meta()?.state
	const accountId = sim.world.accounts[device.account]?.id
	if (head !== undefined && accountId !== undefined && roleIn(head, accountId) !== undefined) {
		device.join(sim, space)
	}
}
