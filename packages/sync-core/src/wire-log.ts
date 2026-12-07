import { toHex } from "./bytes"
import type { LogEntry } from "./log-entry"
import { type Envelope, envelopesHash, envelopesValid, SEALED_BYTES } from "./log-envelopes"
import { entryShapeOk } from "./log-shape"
import { bytesOf } from "./wire-bytes"
import {
	epochOf,
	fail,
	isFailure,
	lengthPrefixable,
	type Parsed,
	recordWith,
	type WireResult,
} from "./wire-fields"
import { WIRE_LIMITS } from "./wire-limits"

/** A `POST /v1/spaces/{id}/log` body: one membership entry and the envelopes that travel with it. */
export type LogAppendRequest = {
	readonly entry: LogEntry
	readonly envelopes: readonly Envelope[]
}

/**
 * Checks a log append. The entry must have the shape of ADR 0004 decision 2. Its envelopes must be
 * well formed and distinct, and hash to its `envelopes_hash`; an entry with no `envelopes_hash` must
 * come with none.
 */
export function validateLogAppend(input: unknown): WireResult<LogAppendRequest> {
	const body = recordWith(input, ["entry", "envelopes"], [], "log")
	if (isFailure(body)) return body
	const entry = body["entry"]
	if (!entryShapeOk(entry)) return fail("bad-entry", "entry")
	const envelopes = envelopesOf(body["envelopes"])
	if (isFailure(envelopes)) return envelopes
	if (!envelopesValid(envelopes)) return fail("duplicate-envelope", "envelopes")
	const matches =
		entry.envelopes_hash === undefined
			? envelopes.length === 0
			: toHex(envelopesHash(envelopes)) === entry.envelopes_hash
	return matches
		? { ok: true, value: { entry, envelopes } }
		: fail("envelopes-mismatch", "envelopes")
}

function envelopesOf(value: unknown): Parsed<Envelope[]> {
	if (!Array.isArray(value)) return fail("bad-field", "envelopes")
	if (value.length > WIRE_LIMITS.envelopesPerAppend) return fail("too-many-envelopes", "envelopes")
	const out: Envelope[] = []
	for (const item of value) {
		const envelope = envelopeOf(item)
		if (isFailure(envelope)) return envelope
		out.push(envelope)
	}
	return out
}

function envelopeOf(item: unknown): Parsed<Envelope> {
	const record = recordWith(item, ["recipient", "epoch", "sealed"], [], "envelope")
	if (isFailure(record)) return record
	const recipient = record["recipient"]
	if (typeof recipient !== "string" || recipient.length === 0 || !lengthPrefixable(recipient)) {
		return fail("bad-envelope", "recipient")
	}
	const epoch = epochOf(record["epoch"], "epoch")
	if (isFailure(epoch)) return fail("bad-envelope", "epoch")
	const sealed = bytesOf(record["sealed"], SEALED_BYTES, "sealed")
	if (isFailure(sealed)) return sealed
	return { recipient, epoch, sealed }
}
