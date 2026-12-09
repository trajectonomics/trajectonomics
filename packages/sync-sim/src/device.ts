import { formatClock, mergeRecords } from "@trajectonomics/sync-core"
import { tieBrokenMerge } from "./bugs"
import { BASE_MS, TICK_MS } from "./constants"
import type { Device, DeviceSpace } from "./device-types"

export { cloneDevice } from "./device-clone"
export type { HistoryRow, OwedRestore, RestoredReport } from "./device-restore-types"

import type { Bug } from "./types"
import type { DeviceSpec, World } from "./world"
import { startingRole } from "./world"

export type { Decoded } from "./device-decode"
export type { Report } from "./device-hold"
export {
	type Device,
	type DeviceSpace,
	type HeldChange,
	type HeldPull,
	keyOf,
	type Outstanding,
	type Sealed,
} from "./device-types"

/** The device's wall clock at a tick: the shared tick plus its own drift (ADR 0006). */
export function nowOf(device: Device, tick: number): number {
	return BASE_MS + tick * TICK_MS + device.drift
}

export function emptySpace(index: number, spaceId: string): DeviceSpace {
	return {
		index,
		spaceId,
		log: [],
		heads: [],
		replayed: undefined,
		remembered: undefined,
		records: new Map(),
		baseSeq: new Map(),
		dirty: new Map(),
		authorOf: new Map(),
		sealed: new Map(),
		cursor: 0,
		cleanEpoch: undefined,
		needsLog: false,
		refusedHead: undefined,
		deadHead: undefined,
		generation: undefined,
		epochs: new Set(),
		refusedAt: undefined,
		waiting: new Map(),
		quarantine: [],
		restore: undefined,
		resign: [],
		held: [],
		reports: [],
	}
}

/** A device of the world, with an empty copy of every space its account belongs to. */
export function createDevice(world: World, spec: DeviceSpec, bug: Bug | undefined): Device {
	const spaces = new Map<number, DeviceSpace>()
	for (const space of world.spaces) {
		if (startingRole(space, spec.account) !== undefined) {
			spaces.set(space.index, emptySpace(space.index, space.spaceId))
		}
	}
	return {
		index: spec.index,
		id: spec.id,
		account: spec.account,
		drift: 0,
		online: true,
		restartAt: undefined,
		clock: formatClock({ ms: 0, counter: 0, device: spec.id }),
		spaces,
		outstanding: undefined,
		restoredReports: [],
		sequence: 0,
		holdsDetected: 0,
		holdReports: 0,
		silentApplies: 0,
		quarantines: 0,
		merge: bug === "tie" && spec.index === 0 ? tieBrokenMerge : mergeRecords,
	}
}
