import { mergeRecords } from "@trajectonomics/sync-core"
import type { Device, DeviceSpace } from "./device-types"

/**
 * A clone (an Android backup restore, ADR 0008): a new device with a copy of another's state and its
 * device id. Its requests are numbered by its own index, so the two never answer each other. A backup
 * carries no restore in flight: the clone owes none and has nothing to report. An owed re-sign it
 * does carry, copied with its targets.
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
		restoredReports: [],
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
		epochs: new Set(space.epochs),
		waiting: new Map(space.waiting),
		quarantine: [...space.quarantine],
		restore: undefined,
		resign: space.resign.map((owed) => ({ ...owed, targets: [...owed.targets] })),
		held: [...space.held],
		reports: [...space.reports],
	}
}
