import { createDevice, type Device } from "./device"
import { ModelSimDevice } from "./model-seam"
import type { SimDevice } from "./seam"
import type { Sim } from "./sim-types"
import type { Bug } from "./types"
import type { DeviceSpec, World } from "./world"

/** A device of the world, as the model builds it from its spec (ADR 0008). */
export function createModelDevice(world: World, spec: DeviceSpec, bug: Bug | undefined): SimDevice {
	return new ModelSimDevice(createDevice(world, spec, bug))
}

/** The model device behind a `SimDevice`, for a test that reads or sets its state. Throws for any other kind. */
export function modelOf(sim: Sim, index: number): Device {
	const device = sim.devices[index]
	if (device instanceof ModelSimDevice) return device.model
	throw new Error(`device ${index} is not a model device`)
}
