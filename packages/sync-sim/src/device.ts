import { formatClock, mergeRecords } from "@trajectonomics/sync-core"
import { tieBrokenMerge } from "./bugs"
import { BASE_MS, TICK_MS } from "./constants"
import type { Device, DeviceSpace } from "./device-types"
import type { Bug } from "./types"
import type { DeviceSpec, World } from "./world"

export {
	type Decoded,
	type Device,
	type DeviceSpace,
	type HeldChange,
	type HeldPull,
	keyOf,
	type Outstanding,
	type Report,
	type Resign,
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
		seen: new Map(),
		sealed: new Map(),
		cursor: 0,
		cleanEpoch: undefined,
		memberEpoch: 0,
		usedEpochs: new Set(),
		evicted: false,
		rejoined: false,
		attempted: false,
		resignDone: new Set(),
		waiting: new Map(),
		quarantine: [],
		held: [],
		reports: [],
	}
}

/**
 * A device of the world, with an empty copy of every space: its log is empty until it pulls, and a
 * space its account does not belong to stays empty, since the relay refuses that pull (ADR 0004).
 */
export function createDevice(world: World, spec: DeviceSpec, bug: Bug | undefined): Device {
	const spaces = new Map<number, DeviceSpace>()
	for (const space of world.spaces) spaces.set(space.index, emptySpace(space.index, space.spaceId))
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
		resign: undefined,
		sequence: 0,
		holdsDetected: 0,
		silentApplies: 0,
		quarantines: 0,
		merge: bug === "tie" && spec.index === 0 ? tieBrokenMerge : mergeRecords,
	}
}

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
		resign: undefined,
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
		seen: new Map(space.seen),
		sealed: new Map(space.sealed),
		usedEpochs: new Set(space.usedEpochs),
		resignDone: new Set(space.resignDone),
		waiting: new Map(space.waiting),
		quarantine: [...space.quarantine],
		held: [...space.held],
		reports: [...space.reports],
	}
}
