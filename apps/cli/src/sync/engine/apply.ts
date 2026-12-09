import { mergeRecords, type RecordState, receive } from "@trajectonomics/sync-core"
import { isSyncType, keyOf, sameFields } from "./keys"
import type { Working } from "./state"
import type { Candidate, Deps } from "./types"

/**
 * Merges an applied candidate into its record, or inserts it, and moves the clock past its fields.
 * During a restore sync a merge that leaves the local record different from the relay's marks the
 * record dirty, so this device pushes what the relay lacks.
 */
export function applyRecord(
	d: Working,
	ctx: Deps,
	{ seq, record, author, headN }: Candidate,
): void {
	const key = keyOf(record.type, record.id)
	const local = d.records.get(key)
	const next = local === undefined ? record : mergeRecords(local, record).state
	d.records.set(key, next)
	if (headN !== undefined) d.origins.set(key, { author, headN })
	if (d.restore !== undefined && !sameFields(next, record)) {
		d.dirty.set(key, { type: record.type, id: record.id })
	}
	moveClock(d, ctx, record)
	if (!isSyncType(record.type)) d.lastAppliedSeq = Math.max(d.lastAppliedSeq, seq)
}

/**
 * True when merging the candidate would leave its local record exactly as it is (ADR-0095 §8). Such
 * a change does not count toward the hold, so a device's own push coming back never holds itself.
 */
export function isUnchanged(d: Working, { record }: Candidate): boolean {
	const local = d.records.get(keyOf(record.type, record.id))
	return local !== undefined && sameFields(mergeRecords(local, record).state, local)
}

function moveClock(d: Working, ctx: Deps, record: RecordState): void {
	for (const [, clock] of Object.values(record.fields)) {
		const moved = receive(d.clock, clock, ctx.nowMs)
		if (moved.accepted) d.clock = moved.local
	}
}
