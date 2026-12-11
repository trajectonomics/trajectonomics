import { receive } from "../../src/clock"
import { type Incoming, shouldHold } from "../../src/hold"
import { canWrite, checkCause, memberOf } from "../../src/index"
import { canonicalize, type JsonValue } from "../../src/jcs"
import { mergeRecords, type RecordState } from "../../src/merge"
import { type Candidate, type Device, keyOf } from "./scenario-state"
import type { Verdict } from "./scenario-types"

/** Settles the open sync at the page that ends it, then clears the first-pull exemption. */
export function settleSync(device: Device): Verdict[] {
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
 * `restore` only when `checkCause` passes it. A numeric cause is passed as that number only when the device holds the
 * record's last applied origin and `checkCause` passes the claim against it; otherwise it counts like no cause.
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

/**
 * The candidate as the hold reads it. Its cause is passed on only when `checkCause` passes it (rule 2): a `restore`
 * against the device's log, or a numeric cause against the record's last applied origin (its author and head `n`).
 */
function holdEntry(device: Device, candidate: Candidate): Incoming {
	const { author, kind, cause } = candidate
	if (cause === "restore") {
		const restore = checkCause(
			{ cause, pusher: author, previousAuthor: author, previousHeadN: 0, newHeadN: 0 },
			device.entries,
		)
		return restore ? { author, kind, cause: "restore" } : { author, kind }
	}
	if (typeof cause === "number" && validNumericCause(device, candidate)) {
		return { author, kind, cause }
	}
	return { author, kind }
}

/** True when a candidate carries a numeric cause that `checkCause` accepts against the record's last applied origin. */
function validNumericCause(device: Device, { author, cause, headN, record }: Candidate): boolean {
	if (typeof cause !== "number" || headN === undefined) return false
	const previous = device.origins.get(keyOf(record.type, record.id))
	if (previous === undefined) return false
	return checkCause(
		{
			cause,
			pusher: author,
			previousAuthor: previous.author,
			previousHeadN: previous.headN,
			newHeadN: headN,
		},
		device.entries,
	)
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

/**
 * Merges a candidate into the record it names, or inserts it, updates its origin when the merge changed the
 * record (or carried a verified numeric re-sign cause), then moves the device clock past its fields.
 */
export function applyRecord(device: Device, candidate: Candidate): void {
	const { record, author, headN } = candidate
	const key = keyOf(record.type, record.id)
	const local: RecordState | undefined = device.records.get(key)
	const next = local === undefined ? record : mergeRecords(local, record).state
	const changed = local === undefined || fieldsText(next.fields) !== fieldsText(local.fields)
	device.records.set(key, next)
	if (headN !== undefined && (changed || validNumericCause(device, candidate))) {
		device.origins.set(key, { author, headN })
	}
	for (const [, clock] of Object.values(record.fields)) {
		const moved = receive(device.clock, clock, device.nowMs)
		if (moved.accepted) device.clock = moved.local
	}
}

function fieldsText(fields: RecordState["fields"]): string {
	return canonicalize(fields as unknown as JsonValue)
}
