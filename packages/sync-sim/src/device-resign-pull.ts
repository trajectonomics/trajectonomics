import { PULL_LIMIT } from "./constants"
import { sendRequest } from "./device-request"
import type { OwedResign } from "./device-resign-types"
import type { Device, DeviceSpace } from "./device-types"
import type { Sim } from "./sim-types"

/** Sends the next scan pull: from the owed re-sign's own cursor, never the space's cursor. */
export function sendScanPull(sim: Sim, device: Device, space: DeviceSpace, owed: OwedResign): void {
	owed.phase = "pull"
	sendRequest(sim, device, space, sim.tick, {
		op: "resign",
		method: "POST",
		path: "pull",
		query: {},
		body: { cursor: owed.cursor, limit: PULL_LIMIT },
		keys: [],
		snapshot: new Map(),
	})
}
