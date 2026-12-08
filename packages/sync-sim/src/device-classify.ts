import {
	type CauseClaim,
	type Clock,
	canonicalize,
	type Incoming,
	type JsonValue,
	type PulledChange,
	type RecordState,
} from "@trajectonomics/sync-core"
import type { Prepared } from "./device-admit"
import { headNOf } from "./device-log"
import type { Decoded, Device, DeviceSpace } from "./device-types"
import { causeMemo } from "./memo"
import type { Sim } from "./sim-types"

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
	const previous = space.authorOf.get(item.key)
	const local = space.records.get(item.key)
	const kind =
		local === undefined
			? "create"
			: !isDeleted(local) && isDeleted(item.incoming)
				? "delete"
				: "change"
	return {
		key: item.key,
		seq: item.change.seq,
		author: item.change.author,
		headN,
		incoming: item.incoming,
		kind,
		cause: verifiedCause(sim, space, item.change, headN, previous),
		noop: local !== undefined && unchanged(device, local, item.incoming),
	}
}

/** True when merging the incoming version leaves the local record exactly as it is. */
function unchanged(device: Device, local: RecordState, incoming: RecordState): boolean {
	const merged = device.merge(local, incoming).state
	return (
		canonicalize(merged.fields as unknown as JsonValue) ===
		canonicalize(local.fields as unknown as JsonValue)
	)
}

function verifiedCause(
	sim: Sim,
	space: DeviceSpace,
	change: PulledChange,
	headN: number,
	previous: { readonly author: string; readonly headN: number } | undefined,
): number | "restore" | undefined {
	if (change.cause === undefined) return undefined
	const claim: CauseClaim =
		change.cause === "restore"
			? {
					cause: "restore",
					pusher: change.author,
					previousAuthor: "",
					previousHeadN: -1,
					newHeadN: 0,
				}
			: {
					cause: change.cause,
					pusher: change.author,
					previousAuthor: previous?.author ?? "",
					previousHeadN: previous?.headN ?? -1,
					newHeadN: headN,
				}
	return causeMemo(sim.memo, claim, space.log) ? change.cause : undefined
}

const isDeleted = (state: RecordState): boolean => state.fields["deleted"]?.[0] === true
export const isSync = (state: RecordState): boolean => state.type.startsWith("sync.")

/**
 * A create never counts toward the hold, so a held author's new records still apply (ADR 0002,
 * decision 4). Nor does a version that changes nothing here.
 */
export function isHeld(item: Prepared, held: readonly string[]): boolean {
	return (
		item.kind !== "create" && !item.noop && !isSync(item.incoming) && held.includes(item.author)
	)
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
