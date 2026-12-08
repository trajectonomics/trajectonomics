import { type Clock, type JsonValue, setField, tick } from "@trajectonomics/sync-core"
import { type Device, type DeviceSpace, keyOf, nowOf } from "./device"

/**
 * A local edit (ADR 0006): each field gets its own clock, ticked from the device's clock at its
 * wall time, and the record becomes dirty until a push acknowledges it. A record a device edits for a
 * push that was denied keeps the restore flag it was marked with.
 */
export function editLocal(
	device: Device,
	space: DeviceSpace,
	tickNow: number,
	type: string,
	id: string,
	edits: ReadonlyArray<readonly [string, JsonValue]>,
): Clock {
	const key = keyOf(type, id)
	let record = space.records.get(key) ?? { type, id, fields: {} }
	for (const [name, value] of edits) {
		const clock = tick(device.clock, nowOf(device, tickNow))
		device.clock = clock
		record = setField(record, name, value, clock)
	}
	space.records.set(key, record)
	space.dirty.set(key, space.dirty.get(key) ?? false)
	return device.clock
}
