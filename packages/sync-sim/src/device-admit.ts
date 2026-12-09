import { type RecordState, shouldHold } from "@trajectonomics/sync-core"
import { classify, heldCount, incomingOf, isHeld, isSync } from "./device-classify"
import { clockOne } from "./device-decode"
import type { Decoded, Device, DeviceSpace, HeldChange } from "./device-types"
import type { Sim } from "./sim-types"
import { b64 } from "./wire"

/** A change that passed every check, ready to apply or hold. */
export type Prepared = HeldChange & {
	readonly kind: "create" | "change" | "delete"
	readonly cause: number | "restore" | undefined
	/** The merge leaves the local record as it is (the device's own push coming back, say): never held. */
	readonly noop: boolean
}

/** Applies or holds the decoded changes of a page, once their clocks pass. */
export function admit(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	decoded: readonly Decoded[],
	firstPull: boolean,
	tick: number,
	collect?: Map<string, RecordState>,
): void {
	// A restore pull collects each decoded version by blind id, for the re-stamp to take.
	if (collect !== undefined) {
		for (const item of decoded) collect.set(b64(item.change.blind_id), item.incoming)
	}
	const prepared = decoded.flatMap((item) => {
		const clock = clockOne(device, space, item, tick)
		return clock === undefined ? [] : [classify(sim, device, space, item, clock)]
	})
	const counted = prepared.filter((item) => !isSync(item.incoming) && !item.noop)
	const held = shouldHold({
		heldRecordCount: heldCount(space),
		incoming: counted.map(incomingOf),
		firstPull,
	})
	device.holdsDetected += held.length
	const page: Page = {
		before: new Map(prepared.map((item) => [item.key, space.records.get(item.key)])),
		touched: new Set(),
	}
	const groups = new Map<string, Prepared[]>()
	for (const item of prepared) {
		if (isHeld(item, held)) {
			groups.set(item.author, [...(groups.get(item.author) ?? []), item])
		} else {
			applyOne(device, space, item)
			page.touched.add(item.key)
		}
	}
	countSilent(device, space, [...groups.values()].flat(), page)
	for (const [author, group] of groups) {
		space.held.push({ tick, author, changes: group })
		space.reports.push({ tick, space: space.index, author, count: group.length })
	}
}

/**
 * Every change `applyOne` has merged into a record. The checker reads it, not the device's hold
 * bookkeeping, so a path that applies a held change and still reports it is caught.
 */
const appliedChanges = new WeakSet<HeldChange>()

/** Each record of a page before it is applied, and the keys a change that was not held applied to. */
export type Page = {
	readonly before: ReadonlyMap<string, unknown>
	readonly touched: Set<string>
}

/**
 * The checker's own count of held changes that reached a record anyway (ADR 0002 decision 4: a held
 * pull is never applied silently): a held change `applyOne` merged, or a held record whose object
 * changed in its page when no change that was not held touched it. Approving a hold applies its
 * changes later, through `decide`.
 */
export function countSilent(
	device: Device,
	space: DeviceSpace,
	held: readonly HeldChange[],
	page: Page,
): void {
	for (const item of held) {
		const moved =
			!page.touched.has(item.key) && space.records.get(item.key) !== page.before.get(item.key)
		if (appliedChanges.has(item) || moved) device.silentApplies += 1
	}
}

/** Applies a change: merges it into the record, and sets its base and its author. */
export function applyOne(device: Device, space: DeviceSpace, item: HeldChange): void {
	const local = space.records.get(item.key)
	const next = local === undefined ? item.incoming : device.merge(local, item.incoming).state
	space.records.set(item.key, next)
	space.baseSeq.set(item.key, Math.max(space.baseSeq.get(item.key) ?? 0, item.seq))
	space.authorOf.set(item.key, { author: item.author, headN: item.headN })
	appliedChanges.add(item)
}
