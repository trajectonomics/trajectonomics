import { BLIND_ID_BYTES } from "./record"
import { ED25519_SIGNATURE_BYTES } from "./suite"
import {
	bytesOf,
	CIPHERTEXT_MAX_CHARS,
	decodeBytes,
	fail,
	integerOf,
	isFailure,
	type Parsed,
	recordWith,
	type WireResult,
} from "./wire-fields"
import { WIRE_LIMITS } from "./wire-limits"

const CHANGE_FIELDS = ["blind_id", "base_seq", "epoch", "ciphertext", "signature"]

/** One change in a push, as the device holds it (ADR 0002, decision 5). */
export type PushChange = {
	readonly blind_id: Uint8Array
	readonly base_seq: number
	readonly epoch: number
	readonly ciphertext: Uint8Array
	readonly signature: Uint8Array
	readonly cause?: number | "restore"
}

export type PushRequest = { readonly changes: readonly PushChange[] }

/** A push the relay accepted: one `seq` for each change, in order. */
export type PushAccepted = { readonly seqs: readonly number[] }

/** A push the relay refused with `409`: the blind ids whose `base_seq` is stale. */
export type PushStale = { readonly stale: readonly string[] }

/**
 * Checks a `POST /v1/spaces/{id}/push` body, with binary fields in unpadded base64url. It does not
 * verify signatures, which the relay and the devices do. It returns the first problem found.
 */
export function validatePush(input: unknown): WireResult<PushRequest> {
	const body = recordWith(input, ["changes"], [], "push")
	if (isFailure(body)) return body
	const list = body["changes"]
	if (!Array.isArray(list)) return fail("bad-field", "changes")
	if (list.length > WIRE_LIMITS.pushChanges) return fail("too-many-changes", "changes")
	const changes: PushChange[] = []
	let total = 0
	for (const item of list) {
		const change = changeOf(item)
		if (isFailure(change)) return change
		total += change.ciphertext.length
		if (total > WIRE_LIMITS.pushBytes) return fail("push-too-large", "changes")
		changes.push(change)
	}
	return { ok: true, value: { changes } }
}

function changeOf(item: unknown): Parsed<PushChange> {
	const record = recordWith(item, CHANGE_FIELDS, ["cause"], "change")
	if (isFailure(record)) return record
	const blindId = bytesOf(record["blind_id"], BLIND_ID_BYTES, "blind_id")
	if (isFailure(blindId)) return blindId
	const baseSeq = integerOf(record["base_seq"], "base_seq")
	if (isFailure(baseSeq)) return baseSeq
	const epoch = integerOf(record["epoch"], "epoch")
	if (isFailure(epoch)) return epoch
	const ciphertext = decodeBytes(record["ciphertext"], "ciphertext", CIPHERTEXT_MAX_CHARS)
	if (isFailure(ciphertext)) return ciphertext
	const signature = bytesOf(record["signature"], ED25519_SIGNATURE_BYTES, "signature")
	if (isFailure(signature)) return signature
	const cause = causeOf(record["cause"])
	if (isFailure(cause)) return cause
	return {
		blind_id: blindId,
		base_seq: baseSeq,
		epoch,
		ciphertext,
		signature,
		...(cause === undefined ? {} : { cause }),
	}
}

function causeOf(value: unknown): Parsed<number | "restore" | undefined> {
	if (value === undefined || value === "restore") return value
	if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value
	return fail("bad-cause", "cause")
}
