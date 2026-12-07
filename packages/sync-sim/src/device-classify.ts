import type {
	CauseClaim,
	Clock,
	Incoming,
	PulledChange,
	RecordState,
} from "@trajectonomics/sync-core"
import type { Prepared } from "./device-admit"
import { headNOf } from "./device-log"
import type { Decoded, Device, DeviceSpace, Seen } from "./device-types"
import { causeMemo } from "./memo"
import { tallyOf, type Sim } from "./sim-types"

/** The kind of change, and the cause it carries if the cause checks out (ADR 0002, decision 4). */
export function classify(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	item: Decoded,
	clock: Clock,
): Prepared {
	device.clock = clock
	const headN = headNOf(space, item.change.log_head)
	const previous = space.seen.get(item.blind)
	space.seen.set(item.blind, { author: item.change.author, headN })
	const local = space.records.get(item.key)
	const kind =
		local === undefined
			? "create"
			: !isDeleted(local) && isDeleted(item.incoming)
				? "delete"
				: "change"
	return {
		key: item.key,
		blind: item.blind,
		seq: item.change.seq,
		author: item.change.author,
		headN,
		incoming: item.incoming,
		kind,
		cause: verifiedCause(sim, space, item.change, headN, previous),
	}
}

/** A numeric cause is checked against the log and the previous change the device saw (ADR 0002, decision 4). */
function verifiedCause(
	sim: Sim,
	space: DeviceSpace,
	change: PulledChange,
	headN: number,
	previous: Seen | undefined,
): number | "restore" | undefined {
	if (change.cause === undefined) return undefined
	if (change.cause === "restore") {
		const claim: CauseClaim = {
			cause: "restore",
			pusher: change.author,
			previousAuthor: "",
			previousHeadN: -1,
			newHeadN: 0,
		}
		return causeMemo(sim.memo, claim, space.log) ? change.cause : undefined
	}
	const claim: CauseClaim = {
		cause: change.cause,
		pusher: change.author,
		previousAuthor: previous?.author ?? "",
		previousHeadN: previous?.headN ?? -1,
		newHeadN: headN,
	}
	const passed = causeMemo(sim.memo, claim, space.log)
	tallyOf(sim, passed ? "cause:true" : "cause:false")
	return passed ? change.cause : undefined
}

const isDeleted = (state: RecordState): boolean => state.fields["deleted"]?.[0] === true
export const isSync = (state: RecordState): boolean => state.type.startsWith("sync.")

/** A create never counts toward the hold, so a held author's new records still apply (ADR 0002, decision 4). */
export function isHeld(item: Prepared, held: readonly string[]): boolean {
	return item.kind !== "create" && !isSync(item.incoming) && held.includes(item.author)
}

export function heldCount(space: DeviceSpace): number {
	let count = 0
	for (const record of space.records.values()) if (!isSync(record)) count += 1
	return count
}

export function incomingOf(item: Prepared): Incoming {
	return item.cause === undefined
		? { author: item.author, kind: item.kind }
		: { author: item.author, kind: item.kind, cause: item.cause }
}
