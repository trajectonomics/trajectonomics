import type { Device, DeviceSpace } from "./device"
import type { Sim } from "./sim-types"

/** The device and its copy of a space, when the device is online and belongs to it. Otherwise a no-op. */
export function targetOf(
	sim: Sim,
	deviceIndex: number,
	spaceIndex: number,
): { readonly device: Device; readonly space: DeviceSpace } | undefined {
	const device = sim.devices[deviceIndex]
	const space = device?.spaces.get(spaceIndex)
	if (device === undefined || space === undefined || !device.online) return undefined
	return { device, space }
}
