import { mergeRecords } from "@trajectonomics/sync-core"
import type { Device, DeviceSpace } from "./device-types"

/**
 * A clone (an Android backup restore, ADR 0008): a new device with a copy of another's state and its
 * device id. Its requests are numbered by its own index, so the two never answer each other.
 */
export function cloneDevice(source: Device, index: number): Device {
	const spaces = new Map<number, DeviceSpace>()
	for (const [key, space] of source.spaces) spaces.set(key, copySpace(space))
	return {
		...source,
		index,
		online: true,
		restartAt: undefined,
		outstanding: undefined,
		restoredReports: [...source.restoredReports],
		spaces,
		sequence: 0,
		merge: mergeRecords,
	}
}

function copySpace(space: DeviceSpace): DeviceSpace {
	return {
		...space,
		log: [...space.log],
		heads: [...space.heads],
		records: new Map(space.records),
		baseSeq: new Map(space.baseSeq),
		dirty: new Map(space.dirty),
		authorOf: new Map(space.authorOf),
		sealed: new Map(space.sealed),
		waiting: new Map(space.waiting),
		quarantine: [...space.quarantine],
		restore:
			space.restore === undefined
				? undefined
				: {
						...space.restore,
						rows: [...space.restore.rows],
						pulled: new Map(space.restore.pulled),
					},
		held: [...space.held],
		reports: [...space.reports],
	}
}
