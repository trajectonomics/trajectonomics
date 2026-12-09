import type { SimDevice } from "./seam"
import type { Sim } from "./sim-types"

/** The device when it is online and holds a copy of the space. Otherwise undefined, and the event is a no-op. */
export function targetOf(sim: Sim, deviceIndex: number, spaceIndex: number): SimDevice | undefined {
	const device = sim.devices[deviceIndex]
	if (device === undefined || !device.online || !device.has(spaceIndex)) return undefined
	return device
}
