import { shouldHold } from "@trajectonomics/sync-core"
import { applyRecord, isUnchanged } from "./apply"
import type { Working } from "./state"
import type { Candidate, Deps, Verdict } from "./types"

/**
 * Settles candidates as one sync: holds the authors whose changes are too many, then applies or holds
 * each in the order given. A candidate that would leave its record as it is is left out of the count.
 */
export function settleList(d: Working, ctx: Deps, list: readonly Candidate[]): Verdict[] {
	const incoming = list
		.filter((candidate) => !isUnchanged(d, candidate))
		.map(({ author, kind }) => ({ author, kind }))
	const held = new Set(
		shouldHold({ heldRecordCount: d.records.size, incoming, firstPull: d.firstPull }),
	)
	return list.map((candidate) => settleOne(d, ctx, candidate, held))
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
