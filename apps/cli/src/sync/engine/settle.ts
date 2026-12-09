import {
	canWrite,
	checkCause,
	type Incoming,
	memberOf,
	shouldHold,
} from "@trajectonomics/sync-core"
import { applyRecord, isUnchanged } from "./apply"
import { isSyncType, keyOf } from "./keys"
import type { Working } from "./state"
import type { Candidate, Deps, Verdict } from "./types"

/**
 * Settles candidates as one sync. A candidate whose author holds no writing role at the device's current log
 * head is refused for good as `not-a-writer`: a log adopted mid-sync may have removed the author since the change
 * was checked (rule 1). It is neither held nor applied, and it is not counted. The authors whose changes are too
 * many are then held, and each remaining candidate is applied or held in the order given. A candidate that would
 * leave its record as it is is left out of the count, and so is a `sync.*` record (root ADR 0002, decision 4), so
 * a device-comparison update beside a real change never holds its author. The space's held-record count still
 * includes its `sync.*` records, where OpenJot's leaves them out (#1593). A candidate's cause is passed on only when
 * `checkCause` passes it: a `restore` against the log, or a numeric cause against the record's last applied origin
 * (rule 2). A numeric cause with no such origin counts like no cause.
 */
export function settleList(d: Working, ctx: Deps, list: readonly Candidate[]): Verdict[] {
	const incoming = list
		.filter((candidate) => writesNow(d, candidate.author))
		.filter((candidate) => !isUnchanged(d, candidate))
		.filter((candidate) => !isSyncType(candidate.record.type))
		.map((candidate) => holdEntry(d, candidate))
	const held = new Set(
		shouldHold({ heldRecordCount: d.records.size, incoming, firstPull: d.firstPull }),
	)
	return list.map((candidate) =>
		writesNow(d, candidate.author) ? settleOne(d, ctx, candidate, held) : refuse(candidate),
	)
}

/** True when the author holds a writing role at the device's current log head (rule 1). */
export function writesNow(d: Working, author: string): boolean {
	const role = memberOf(d.logState, author)?.role
	return role !== undefined && canWrite(role)
}

/** The candidate as the hold reads it. Its cause is passed on only when `checkCause` passes it (rule 2). */
function holdEntry(d: Working, { author, kind, cause, headN, record }: Candidate): Incoming {
	if (cause === "restore") {
		const restore = checkCause(
			{ cause, pusher: author, previousAuthor: author, previousHeadN: 0, newHeadN: 0 },
			d.entries,
		)
		return restore ? { author, kind, cause: "restore" } : { author, kind }
	}
	if (typeof cause === "number" && headN !== undefined) {
		const previous = d.origins.get(keyOf(record.type, record.id))
		if (
			previous !== undefined &&
			checkCause(
				{
					cause,
					pusher: author,
					previousAuthor: previous.author,
					previousHeadN: previous.headN,
					newHeadN: headN,
				},
				d.entries,
			)
		) {
			return { author, kind, cause }
		}
	}
	return { author, kind }
}

function refuse({ seq }: Candidate): Verdict {
	return { verdict: "refused", seq, problem: "not-a-writer" }
}

/** Closes the sync that a `more: false` page ends: settles it, clears the first-pull exemption and ends a restore. */
export function finishSync(d: Working, ctx: Deps): Verdict[] {
	const verdicts = settleList(d, ctx, d.sync)
	d.sync = []
	d.firstPull = false
	markUnreturned(d)
	d.cleanSincePush = true
	return verdicts
}

function settleOne(
	d: Working,
	ctx: Deps,
	candidate: Candidate,
	held: ReadonlySet<string>,
): Verdict {
	if (held.has(candidate.author)) {
		d.held.push(candidate)
		return { verdict: "held", seq: candidate.seq }
	}
	applyRecord(d, ctx, candidate)
	return { verdict: "applied", seq: candidate.seq }
}

/** A restore ends by marking dirty every record the relay did not return, so this device pushes it again. */
function markUnreturned(d: Working): void {
	if (d.restore === undefined) return
	for (const [key, record] of d.records) {
		if (!d.restore.has(key)) d.dirty.set(key, { type: record.type, id: record.id })
	}
	d.restore = undefined
}
