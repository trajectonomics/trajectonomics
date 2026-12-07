import { receive } from "../../src/clock"
import { shouldHold } from "../../src/hold"
import { validatePullResponse } from "../../src/index"
import { mergeRecords, type RecordState } from "../../src/merge"
import { checkOne } from "./scenario-check"
import { type Candidate, type Checked, type Device, keyOf } from "./scenario-state"
import type { Verdict } from "./scenario-types"

/** A pull: the page is checked, the held authors are found, then each change is held or applied in seq order. */
export function pull(device: Device, response: unknown): Verdict[] {
	const page = validatePullResponse(response)
	if (!page.ok) return [{ verdict: "refused", problem: page.code }]
	const { changes, cursor } = page.value
	const first = changes[0]
	if (cursor < device.highestSeq || (first !== undefined && first.seq <= device.highestSeq)) {
		return [{ verdict: "warned", problem: "rolled-back" }]
	}
	const checked = changes.map((change) => checkOne(device, change))
	const incoming = checked.flatMap((item) =>
		"candidate" in item ? [{ author: item.candidate.author, kind: item.candidate.kind }] : [],
	)
	const held = new Set(
		shouldHold({ heldRecordCount: device.records.size, incoming, firstPull: device.firstPull }),
	)
	const verdicts = checked.map((item) => settle(device, item, held))
	device.highestSeq = cursor
	device.firstPull = false
	return verdicts
}

function settle(device: Device, item: Checked, held: ReadonlySet<string>): Verdict {
	if ("refused" in item) return { verdict: "refused", seq: item.seq, problem: item.refused }
	const { candidate } = item
	if (held.has(candidate.author)) {
		device.held.push(candidate.seq)
		return { verdict: "held", seq: candidate.seq }
	}
	applyRecord(device, candidate)
	return { verdict: "applied", seq: candidate.seq }
}

/** Merges a candidate into the record it names, or inserts it, then moves the device clock past its fields. */
function applyRecord(device: Device, { record }: Candidate): void {
	const key = keyOf(record.type, record.id)
	const local: RecordState | undefined = device.records.get(key)
	device.records.set(key, local === undefined ? record : mergeRecords(local, record).state)
	for (const [, clock] of Object.values(record.fields)) {
		const moved = receive(device.clock, clock, device.start.nowMs)
		if (moved.accepted) device.clock = moved.local
	}
}
