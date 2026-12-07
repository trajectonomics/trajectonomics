import type { Role } from "@trajectonomics/sync-core"
import { logStateOf } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import { roleIn } from "./roles"
import { accountOf, type Sim } from "./sim-types"

/** The role a device's account holds in a space, at the device's own log head (ADR 0004, decision 1). */
export function roleAt(sim: Sim, device: Device, space: DeviceSpace): Role | undefined {
	const state = logStateOf(sim, space)
	return state === undefined ? undefined : roleIn(state, accountOf(sim, device).id)
}
