import { receive } from "../../src/clock"
import { type Incoming, shouldHold } from "../../src/hold"
import {
	canWrite,
	checkCause,
	memberOf,
	type PulledChange,
	validatePullResponse,
} from "../../src/index"
import { canonicalize, type JsonValue } from "../../src/jcs"
import { mergeRecords, type RecordState } from "../../src/merge"
import { checkOne, MAX_WAITING, waits } from "./scenario-check"
import { type Candidate, type Checked, type Device, keyOf } from "./scenario-state"
import { supersede } from "./scenario-supersede"
import type { Verdict } from "./scenario-types"

/**
 * A pull page. Its refusals get their verdicts now, a clock too far ahead is quarantined, a refusal that
 * may clear is kept waiting, and its candidates wait in the device's sync. The page that ends the sync
 * (`more: false`) holds whole authors over every candidate of the sync, then settles each candidate in
 * seq order, so a split mass change is held as one. A page never releases a quarantined change. Every
 * change the page carries supersedes each waiting or quarantined change with the same blind id and a
 * lower seq, refused or not, before the new change is booked (and gives no verdict for doing so).
 */
export function pull(device: Device, response: unknown): Verdict[] {
	const page = validatePullResponse(response)
	if (!page.ok) return [{ verdict: "refused", problem: page.code }]
	const { changes, cursor, more } = page.value
	const first = changes[0]
	if (cursor < device.highestSeq || (first !== undefined && first.seq <= device.highestSeq)) {
		return [{ verdict: "warned", problem: "rolled-back" }]
	}
	// The checks read nothing that booking changes (records move only at settle, after the page), so
	// they run first; booking then runs in page order, supersede before each change's own booking.
	const checked = changes.map((change) => ({ change, item: checkOne(device, change) }))
	const refusals: Verdict[] = []
	for (const { change, item } of checked) {
		supersede(device, change)
		refusals.push(...refusalOf(device, change, item))
		if ("candidate" in item) device.sync.push(item.candidate)
	}
	device.highestSeq = cursor
	if (more) return refusals
	return [...refusals, ...settleSync(device)].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
}

/** The verdict of a refused change, and what its refusal keeps: a quarantine, or a wait for a later check. */
function refusalOf(device: Device, change: PulledChange, item: Checked): Verdict[] {
	if (!("refused" in item)) return []
	if (item.quarantine !== undefined) device.quarantined.push(item.quarantine)
	const waitsNow = waits(device, change, item.refused) && device.waiting.length < MAX_WAITING
	if (waitsNow) device.waiting.push({ seq: change.seq, change })
	return [{ verdict: "refused", seq: item.seq, problem: item.refused }]
}

/** Settles the open sync at the page that ends it, then clears the first-pull exemption. */
function settleSync(device: Device): Verdict[] {
	const verdicts = settleCandidates(device, device.sync)
	device.sync.length = 0
	device.firstPull = false
	return verdicts
}

/**
 * Settles candidates as one sync. Rule 1: a candidate whose author holds no writing role at the device's
 * current log head is refused for good, as `not-a-writer`, because a log adopted mid-sync may have removed the
 * author since its change was checked. It is not held, not applied and not counted. The authors whose changes
 * in the sync are too many are then held, and each remaining candidate is applied or held in the order given.
 * A candidate that would leave its record as it is is left out of the count (ADR-0095 §8), so an echo of the
 * device's own writes never holds its author. A first pull holds nothing. Rule 2: a candidate counts as a
 * `restore` only when `checkCause` passes it, and a numeric cause is never passed, so it counts like no cause.
 * The caller decides whether the first-pull exemption is spent.
 */
export function settleCandidates(device: Device, list: readonly Candidate[]): Verdict[] {
	const incoming = list
		.filter((candidate) => writesNow(device, candidate.author))
		.filter((candidate) => !isUnchanged(device, candidate))
		.map((candidate) => holdEntry(device, candidate))
	const held = new Set(
		shouldHold({ heldRecordCount: device.records.size, incoming, firstPull: device.firstPull }),
	)
	return list.map((candidate) =>
		writesNow(device, candidate.author) ? settle(device, candidate, held) : refuse(candidate),
	)
}

/** True when the author holds a writing role at the device's current log head (rule 1). */
export function writesNow(device: Device, author: string): boolean {
	const role = memberOf(device.logState, author)?.role
	return role !== undefined && canWrite(role)
}

/** The candidate as the hold reads it. Its cause is passed on only as `"restore"`, and only when `checkCause` passes it (rule 2). */
function holdEntry(device: Device, { author, kind, cause }: Candidate): Incoming {
	const restore =
		cause === "restore" &&
		checkCause(
			{ cause, pusher: author, previousAuthor: author, previousHeadN: 0, newHeadN: 0 },
			device.entries,
		)
	return restore ? { author, kind, cause: "restore" } : { author, kind }
}

function refuse(candidate: Candidate): Verdict {
	return { verdict: "refused", seq: candidate.seq, problem: "not-a-writer" }
}

function settle(device: Device, candidate: Candidate, held: ReadonlySet<string>): Verdict {
	if (held.has(candidate.author)) {
		device.held.push(candidate)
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
export function applyRecord(device: Device, { record }: Candidate): void {
	const key = keyOf(record.type, record.id)
	const local: RecordState | undefined = device.records.get(key)
	device.records.set(key, local === undefined ? record : mergeRecords(local, record).state)
	for (const [, clock] of Object.values(record.fields)) {
		const moved = receive(device.clock, clock, device.nowMs)
		if (moved.accepted) device.clock = moved.local
	}
}
