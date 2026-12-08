import { receive } from "../../src/clock"
import { shouldHold } from "../../src/hold"
import { validatePullResponse } from "../../src/index"
import { canonicalize, type JsonValue } from "../../src/jcs"
import { mergeRecords, type RecordState } from "../../src/merge"
import { checkOne } from "./scenario-check"
import { type Candidate, type Checked, type Device, keyOf } from "./scenario-state"
import type { Verdict } from "./scenario-types"

/**
 * A pull page. Its refusals get their verdicts now, and its candidates wait in the device's sync. The
 * page that ends the sync (`more: false`) holds whole authors over every candidate of the sync, then
 * settles each candidate in seq order, so a split mass change is held as one.
 */
export function pull(device: Device, response: unknown): Verdict[] {
	const page = validatePullResponse(response)
	if (!page.ok) return [{ verdict: "refused", problem: page.code }]
	const { changes, cursor, more } = page.value
	const first = changes[0]
	if (cursor < device.highestSeq || (first !== undefined && first.seq <= device.highestSeq)) {
		return [{ verdict: "warned", problem: "rolled-back" }]
	}
	const checked = changes.map((change) => checkOne(device, change))
	const refusals = checked.flatMap((item) => refusalOf(device, item))
	device.sync.push(...checked.flatMap((item) => ("candidate" in item ? [item.candidate] : [])))
	device.highestSeq = cursor
	if (more) return refusals
	return [...refusals, ...settleSync(device)].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
}

function refusalOf(device: Device, item: Checked): Verdict[] {
	if (!("refused" in item)) return []
	if (item.refused === "clock-ahead") device.quarantined.push(item.seq)
	return [{ verdict: "refused", seq: item.seq, problem: item.refused }]
}

/**
 * Holds the authors whose changes in the whole sync are too many, then settles every candidate of it. A
 * candidate that would leave its record as it is is left out of the count (ADR-0095 §8), so an echo of
 * the device's own writes never holds its author.
 */
function settleSync(device: Device): Verdict[] {
	const incoming = device.sync
		.filter((candidate) => !isUnchanged(device, candidate))
		.map(({ author, kind }) => ({ author, kind }))
	const held = new Set(
		shouldHold({ heldRecordCount: device.records.size, incoming, firstPull: device.firstPull }),
	)
	const verdicts = device.sync.map((candidate) => settle(device, candidate, held))
	device.sync.length = 0
	device.firstPull = false
	return verdicts
}

function settle(device: Device, candidate: Candidate, held: ReadonlySet<string>): Verdict {
	if (held.has(candidate.author)) {
		device.held.push(candidate.seq)
		return { verdict: "held", seq: candidate.seq }
	}
	applyRecord(device, candidate)
	return { verdict: "applied", seq: candidate.seq }
}

/** True when merging the candidate leaves its local record with the same fields at the same clocks, as canonical JSON. */
function isUnchanged(device: Device, { record }: Candidate): boolean {
	const local = device.records.get(keyOf(record.type, record.id))
	if (local === undefined) return false
	const merged = mergeRecords(local, record).state
	const text = (fields: RecordState["fields"]): string =>
		canonicalize(fields as unknown as JsonValue)
	return text(merged.fields) === text(local.fields)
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
