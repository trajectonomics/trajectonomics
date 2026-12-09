import { toHex } from "@trajectonomics/sync-core"
import { storeOf } from "./relay"
import { addFailure, type Sim } from "./sim-types"
import { unb64 } from "./wire"

/**
 * Once settled, no device holds a waiting change whose `seq` is still the relay's current `seq`
 * for that blind id: the re-sign for the entry that stranded it must have superseded it, leaving
 * the waiting change behind a newer one. A waiting change the relay has since replaced is fine.
 */
export function checkWaitingLeft(sim: Sim, space: number): void {
	const current = new Map<string, number>()
	for (const change of storeOf(sim.relay, space).changesAfter(0, Number.MAX_SAFE_INTEGER)) {
		current.set(toHex(unb64(change.blind_id)), change.seq)
	}
	for (const device of sim.devices) {
		if (!device.has(space)) continue
		for (const waiting of device.view(sim, space).waiting) {
			if (current.get(waiting.blind) === waiting.seq) {
				addFailure(
					sim,
					"waiting-left",
					`device ${device.index} space ${space} blind ${waiting.blind} seq ${waiting.seq}`,
				)
				return
			}
		}
	}
}
