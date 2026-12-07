import { shouldHold } from "@trajectonomics/sync-core"
import { classify, heldCount, incomingOf, isHeld, isSync } from "./device-classify"
import { clockOne } from "./device-decode"
import { logStateOf } from "./device-log"
import type { Decoded, Device, DeviceSpace, HeldChange } from "./device-types"
import { roleIn, writes } from "./roles"
import type { Sim } from "./sim-types"

/** A change that passed every check, ready to apply or hold. */
export type Prepared = HeldChange & {
	readonly kind: "create" | "change" | "delete"
	readonly cause: number | "restore" | undefined
}

/** Applies or holds the decoded changes of a page, once their clocks pass. */
export function admit(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	decoded: readonly Decoded[],
	firstPull: boolean,
	tick: number,
): void {
	const prepared = decoded.flatMap((item) => {
		const clock = clockOne(device, space, item, tick)
		return clock === undefined ? [] : [classify(sim, device, space, item, clock)]
	})
	const counted = prepared.filter((item) => !isSync(item.incoming))
	const held = shouldHold({
		heldRecordCount: heldCount(space),
		incoming: counted.map(incomingOf),
		firstPull,
	})
	device.holdsDetected += held.length
	const groups = new Map<string, Prepared[]>()
	for (const item of prepared) {
		if (isHeld(item, held)) {
			groups.set(item.author, [...(groups.get(item.author) ?? []), item])
		} else {
			applyOne(sim, device, space, item)
		}
	}
	for (const [author, group] of groups) {
		space.held.push({ tick, author, changes: group })
		space.reports.push({ tick, space: space.index, author, count: group.length })
	}
}

/**
 * Applies a change: merges it into the record, and sets its base and its author. The apply-time verdict
 * records whether the author wrote at the device's head then. A change applied clears the waiting change
 * for its blind id (ADR 0004, decision 3).
 */
export function applyOne(sim: Sim, device: Device, space: DeviceSpace, item: HeldChange): void {
	const local = space.records.get(item.key)
	const next = local === undefined ? item.incoming : device.merge(local, item.incoming).state
	space.records.set(item.key, next)
	space.baseSeq.set(item.key, Math.max(space.baseSeq.get(item.key) ?? 0, item.seq))
	const state = logStateOf(sim, space)
	const writer = state !== undefined && writes(roleIn(state, item.author))
	space.authorOf.set(item.key, {
		author: item.author,
		headN: item.headN,
		appliedN: space.log.length - 1,
		writer,
	})
	space.waiting.delete(item.blind)
}
