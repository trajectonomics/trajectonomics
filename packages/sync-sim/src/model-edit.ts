import type { Clock, RecordState } from "@trajectonomics/sync-core"
import type { Device } from "./device"
import { editLocal } from "./device-edit"
import { stepResign } from "./device-resign"
import { stepRestore } from "./device-restore"
import { keyOf } from "./record-key"
import type { FieldEdits } from "./seam"
import type { Sim } from "./sim-types"

/** A local edit in one of the device's spaces, at the current tick. `undefined` when it holds no copy. */
export function editOf(
	sim: Sim,
	device: Device,
	space: number,
	type: string,
	id: string,
	fields: FieldEdits,
): Clock | undefined {
	const copy = device.spaces.get(space)
	return copy === undefined ? undefined : editLocal(device, copy, sim.tick, type, id, fields)
}

/** The device's own `sync.device` record for a space, as the `sync-device` event writes it. */
export function noteDeviceOf(sim: Sim, device: Device, space: number): void {
	const copy = device.spaces.get(space)
	if (copy === undefined) return
	if (copy.resign.length > 0) {
		stepResign(sim, device, copy)
		return
	}
	if (copy.restore !== undefined) {
		stepRestore(sim, device, copy)
		return
	}
	editLocal(device, copy, sim.tick, "sync.device", device.id, [["point", copy.cursor]])
}

/** The record a device holds for a type and id in a space. */
export function recordIn(
	device: Device,
	space: number,
	type: string,
	id: string,
): RecordState | undefined {
	return device.spaces.get(space)?.records.get(keyOf(type, id))
}
