import { checkCause, mergeRecords, type RecordState, receive } from "@trajectonomics/sync-core"
import { isSyncType, keyOf, sameFields } from "./keys"
import type { Working } from "./state"
import type { Candidate, Deps } from "./types"

/**
 * Merges an applied candidate into its record, or inserts it, updates its origin when the merge changed
 * the record (or carried a verified numeric re-sign cause), and moves the clock past its fields.
 * During a restore sync a merge that leaves the local record different from the relay's marks the
 * record dirty, so this device pushes what the relay lacks.
 */
export function applyRecord(d: Working, ctx: Deps, candidate: Candidate): void {
	const { seq, record, author, headN } = candidate
	const key = keyOf(record.type, record.id)
	const local = d.records.get(key)
	const next = local === undefined ? record : mergeRecords(local, record).state
	const changed = local === undefined || !sameFields(next, local)
	d.records.set(key, next)
	if (headN !== undefined && (changed || validNumericCause(d, candidate))) {
		d.origins.set(key, { author, headN })
	}
	if (d.restore !== undefined && !sameFields(next, record)) {
		d.dirty.set(key, { type: record.type, id: record.id })
	}
	moveClock(d, ctx, record)
	if (!isSyncType(record.type)) d.lastAppliedSeq = Math.max(d.lastAppliedSeq, seq)
}

/** True when a candidate carries a numeric cause that `checkCause` accepts against the record's last applied origin. */
export function validNumericCause(
	d: Working,
	{ author, cause, headN, record }: Candidate,
): boolean {
	if (typeof cause !== "number" || headN === undefined) return false
	const previous = d.origins.get(keyOf(record.type, record.id))
	if (previous === undefined) return false
	return checkCause(
		{
			cause,
			pusher: author,
			previousAuthor: previous.author,
			previousHeadN: previous.headN,
			newHeadN: headN,
		},
		d.entries,
	)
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
