import { receive } from "@trajectonomics/sync-core"
import { applyRecord } from "./apply"
import { type Checked, checkChange } from "./check"
import { kindOf } from "./fields"
import { keyOf } from "./keys"
import { settleList, writesNow } from "./settle"
import type { Working } from "./state"
import type { Candidate, Deps, QuarantinedChange, Verdict, WaitingChange } from "./types"

/** What a recheck takes from the waiting changes: candidates to settle with the released ones, and refusals for good. */
type Settling = { readonly candidates: Candidate[]; readonly refused: Verdict[] }

/**
 * Re-checks what waited on a log, an envelope or a key (ADR-0095 §8), then settles what now passes as
 * one sync (hold, then apply). A waiting change gets the full check again: a pass is a candidate, a
 * refusal for good leaves with its verdict, and one still waiting stays. A quarantined change is
 * released once its clocks are accepted. Only this input releases a change.
 */
export function recheck(d: Working, ctx: Deps): Verdict[] {
	const released = releaseQuarantined(d, ctx)
	const waited = recheckWaiting(d, ctx)
	released.push(...waited.candidates)
	for (const candidate of released) {
		d.restore?.add(keyOf(candidate.record.type, candidate.record.id))
	}
	const settled = settleList(
		d,
		ctx,
		released.sort((a, b) => a.seq - b.seq),
	)
	return [...waited.refused, ...settled].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
}

/**
 * Applies every held change in seq order, then clears the hold. Each held change is checked again against
 * the log the device holds now (rule 1, also at approve): one whose author no longer writes is refused as
 * `not-a-writer` and leaves the hold unapplied. The hold ends empty either way.
 */
export function approve(d: Working, ctx: Deps): Verdict[] {
	const list = [...d.held].sort((a, b) => a.seq - b.seq)
	d.held = []
	return list.map((candidate): Verdict => {
		if (!writesNow(d, candidate.author)) {
			return { verdict: "refused", seq: candidate.seq, problem: "not-a-writer" }
		}
		applyRecord(d, ctx, candidate)
		return { verdict: "applied", seq: candidate.seq }
	})
}

/** Takes out of the quarantine each change whose clocks the clock accepts now, and returns them as candidates. */
function releaseQuarantined(d: Working, ctx: Deps): Candidate[] {
	const released: Candidate[] = []
	const kept: QuarantinedChange[] = []
	for (const item of d.quarantined) {
		if (acceptsAll(d, ctx, item)) released.push(candidateOf(d, item))
		else kept.push(item)
	}
	d.quarantined = kept
	return released
}

/**
 * Checks each waiting change again. One that passes is a candidate, one whose clock is now too far
 * ahead is quarantined, one refused for good leaves with its verdict, and the rest stay waiting.
 */
function recheckWaiting(d: Working, ctx: Deps): Settling {
	const settling: Settling = { candidates: [], refused: [] }
	const waiting: WaitingChange[] = []
	for (const item of d.waiting) {
		const checked = checkChange(d, ctx, item.change)
		if (checked.waiting !== undefined) waiting.push(item)
		else bookRechecked(d, item.seq, checked, settling)
	}
	d.waiting = waiting
	return settling
}

/** Books a waiting change that no longer waits: a candidate to settle, a quarantine, or a refusal for good. */
function bookRechecked(d: Working, seq: number, checked: Checked, settling: Settling): void {
	if (checked.key !== undefined) d.restore?.add(checked.key)
	if (checked.candidate !== undefined) settling.candidates.push(checked.candidate)
	else if (checked.quarantine !== undefined) d.quarantined.push(checked.quarantine)
	else if (checked.refused !== undefined) {
		settling.refused.push({ verdict: "refused", seq, problem: checked.refused })
	}
}

function acceptsAll(d: Working, ctx: Deps, { record }: QuarantinedChange): boolean {
	return Object.values(record.fields).every(
		([, clock]) => receive(d.clock, clock, ctx.nowMs).accepted,
	)
}

function candidateOf(
	d: Working,
	{ seq, author, record, cause, headN }: QuarantinedChange,
): Candidate {
	const kind = kindOf(d.records.get(keyOf(record.type, record.id)), record.fields)
	return {
		seq,
		author,
		kind,
		record,
		...(cause === undefined ? {} : { cause }),
		...(headN === undefined ? {} : { headN }),
	}
}
