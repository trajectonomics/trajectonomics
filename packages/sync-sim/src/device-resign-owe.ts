import { type LogEntry, type LogState, resignTargets } from "@trajectonomics/sync-core"
import { oweResign } from "./device-resign-queue"
import type { DeviceSpace } from "./device-types"
import { replayMemo } from "./memo"
import type { Sim } from "./sim-types"

/**
 * What an accepted `remove`, or a `set-role` that takes writing away, obliges its author to
 * re-sign: the targets sync-core's `resignTargets` names from the state before the entry. A
 * `rotate` owes nothing here: it re-signs only leavers, and the sim never draws `leave`, so its
 * pending-rotation set is always empty.
 */
export function oweForAppend(space: DeviceSpace, entry: LogEntry, stateBefore: LogState): void {
	if (entry.kind !== "remove" && entry.kind !== "set-role") return
	const targets = resignTargets(stateBefore, entry)
	if (targets.length > 0) oweResign(space, entry.n, targets, "remove")
}

/**
 * The same duty for this account's own `remove`/writing-away `set-role` entries learned from a
 * log read, because the append's answer never arrived and `finishAppend` never ran: the state
 * before each entry is replayed from the device's log prefix. `oweResign` dedupes against the
 * append's own owe when the answer did arrive.
 */
export function oweOwnEntries(
	sim: Sim,
	space: DeviceSpace,
	mine: string,
	entries: readonly LogEntry[],
): void {
	for (const entry of entries) {
		if (entry.author !== mine) continue
		if (entry.kind !== "remove" && entry.kind !== "set-role") continue
		const index = space.log.findIndex((candidate) => candidate.n === entry.n)
		if (index < 0) continue
		const before = replayMemo(sim.memo, space.log.slice(0, index), space.spaceId)
		if (before.ok) oweForAppend(space, entry, before.state)
	}
}
