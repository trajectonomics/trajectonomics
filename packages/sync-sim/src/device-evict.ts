import type { Device } from "./device-types"

/**
 * Drops a device's copy of one space: its records, log, epochs, anything owed there (a restore or a
 * re-sign), and any request in flight for it. True when the device held a copy.
 */
/** Whether a device owes a re-sign in a space. */
export function owesResignIn(device: Device, space: number): boolean {
	return (device.spaces.get(space)?.resign.length ?? 0) > 0
}

export function dropCopyOf(device: Device, space: number): boolean {
	if (!device.spaces.delete(space)) return false
	if (device.outstanding?.space === space) device.outstanding = undefined
	return true
}
