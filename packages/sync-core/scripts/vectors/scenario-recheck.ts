import { receive } from "../../src/clock"
import type { RecordState } from "../../src/merge"
import { checkOne, kindOf, waits } from "./scenario-check"
import { settleCandidates } from "./scenario-settle"
import {
	type Candidate,
	type Device,
	keyOf,
	type Quarantined,
	type Waiting,
} from "./scenario-state"
import type { Verdict } from "./scenario-types"

/**
 * The recheck step, the only step that releases a quarantined change or checks a waiting one again (ADR-0095
 * §8). A quarantined change is released once the device accepts every one of its clocks now. A waiting change
 * gets the full check again: a pass is a candidate, a refusal that may still clear stays waiting with no
 * verdict, a clock now too far ahead is quarantined with no verdict, and any other refusal leaves with its
 * verdict. The candidates are settled as one sync in seq order, and the first-pull exemption is not spent.
 */
export function recheck(device: Device): Verdict[] {
	const released = releaseQuarantined(device)
	const waited = recheckWaiting(device)
	const candidates = [...released, ...waited.candidates].sort((a, b) => a.seq - b.seq)
	const settled = settleCandidates(device, candidates)
	return [...waited.refused, ...settled].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
}

/** Takes out of the quarantine each change whose clocks the device accepts now, and returns it as a candidate. */
function releaseQuarantined(device: Device): Candidate[] {
	const released: Candidate[] = []
	const kept: Quarantined[] = []
	for (const item of device.quarantined) {
		if (acceptsAll(device, item.record)) released.push(candidateOf(device, item))
		else kept.push(item)
	}
	device.quarantined.splice(0, device.quarantined.length, ...kept)
	return released
}

function acceptsAll(device: Device, record: RecordState): boolean {
	return Object.values(record.fields).every(
		([, clock]) => receive(device.clock, clock, device.nowMs).accepted,
	)
}

/** The kind is worked out again from the record the device holds now, not from the one it held at the quarantine. */
function candidateOf(
	device: Device,
	{ seq, author, record, cause, headN }: Quarantined,
): Candidate {
	const kind = kindOf(device.records.get(keyOf(record.type, record.id)), record.fields)
	return { seq, author, kind, record, cause, headN }
}

/**
 * Checks each waiting change again. One that passes is a candidate, one that now refuses for good leaves with
 * its verdict, one whose clock is now too far ahead is quarantined, and the rest stay waiting.
 */
function recheckWaiting(device: Device): { candidates: Candidate[]; refused: Verdict[] } {
	const candidates: Candidate[] = []
	const refused: Verdict[] = []
	const still: Waiting[] = []
	for (const item of device.waiting) {
		const checked = checkOne(device, item.change)
		if ("candidate" in checked) candidates.push(checked.candidate)
		else if (checked.quarantine !== undefined) device.quarantined.push(checked.quarantine)
		else if (waits(device, item.change, checked.refused)) still.push(item)
		else refused.push({ verdict: "refused", seq: item.seq, problem: checked.refused })
	}
	device.waiting.splice(0, device.waiting.length, ...still)
	return { candidates, refused }
}
