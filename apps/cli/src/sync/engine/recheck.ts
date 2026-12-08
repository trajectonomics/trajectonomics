import { receive } from "@trajectonomics/sync-core"
import { applyRecord } from "./apply"
import { kindOf } from "./fields"
import { keyOf } from "./keys"
import { settleList } from "./settle"
import type { Working } from "./state"
import type { Candidate, Deps, QuarantinedChange, Verdict } from "./types"

/**
 * Releases each quarantined change whose clocks the clock accepts now, and settles the released ones
 * as one sync (hold, then apply). The rest stay quarantined. Only this input releases a change.
 */
export function recheck(d: Working, ctx: Deps): Verdict[] {
	const released: Candidate[] = []
	const kept: QuarantinedChange[] = []
	for (const item of d.quarantined) {
		if (acceptsAll(d, ctx, item)) released.push(candidateOf(d, item))
		else kept.push(item)
	}
	d.quarantined = kept
	for (const candidate of released)
		d.restore?.add(keyOf(candidate.record.type, candidate.record.id))
	return settleList(
		d,
		ctx,
		released.sort((a, b) => a.seq - b.seq),
	)
}

/** Applies every held change in seq order, then clears the hold. */
export function approve(d: Working, ctx: Deps): Verdict[] {
	const list = [...d.held].sort((a, b) => a.seq - b.seq)
	d.held = []
	return list.map((candidate): Verdict => {
		applyRecord(d, ctx, candidate)
		return { verdict: "applied", seq: candidate.seq }
	})
}

function acceptsAll(d: Working, ctx: Deps, { record }: QuarantinedChange): boolean {
	return Object.values(record.fields).every(
		([, clock]) => receive(d.clock, clock, ctx.nowMs).accepted,
	)
}

function candidateOf(d: Working, { seq, author, record }: QuarantinedChange): Candidate {
	const kind = kindOf(d.records.get(keyOf(record.type, record.id)), record.fields)
	return { seq, author, kind, record }
}
