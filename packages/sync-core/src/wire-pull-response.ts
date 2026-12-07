import { LOG_HEAD_BYTES } from "./change"
import { BLIND_ID_BYTES } from "./record"
import { ED25519_SIGNATURE_BYTES } from "./suite"
import { bytesOf, ciphertextOf } from "./wire-bytes"
import {
	causeOf,
	epochOf,
	fail,
	integerOf,
	isFailure,
	lengthPrefixable,
	type Parsed,
	recordWith,
	type WireResult,
} from "./wire-fields"
import { WIRE_LIMITS } from "./wire-limits"

const CHANGE_FIELDS = ["seq", "blind_id", "epoch", "author", "log_head", "ciphertext", "signature"]

/** One change on a pull page: the relay's `seq`, then the change as a push sent it (ADR 0002, decision 5). */
export type PulledChange = {
	readonly seq: number
	readonly blind_id: Uint8Array
	readonly epoch: number
	readonly author: string
	readonly log_head: Uint8Array
	readonly ciphertext: Uint8Array
	readonly signature: Uint8Array
	readonly cause?: number | "restore"
}

export type PullResponse = {
	readonly changes: readonly PulledChange[]
	readonly cursor: number
	readonly more: boolean
}

/**
 * Checks a `POST /v1/spaces/{id}/pull` response: at most a page of changes in ascending `seq`, each
 * field in the form a push uses, and a cursor at or past the last `seq`. Signatures are for the devices.
 */
export function validatePullResponse(input: unknown): WireResult<PullResponse> {
	const body = recordWith(input, ["changes", "cursor", "more"], [], "pull-response")
	if (isFailure(body)) return body
	const changes = changesOf(body["changes"])
	if (isFailure(changes)) return changes
	const cursor = integerOf(body["cursor"], "cursor")
	if (isFailure(cursor)) return cursor
	if (cursor < lastSeq(changes)) return fail("bad-integer", "cursor")
	const more = body["more"]
	if (typeof more !== "boolean") return fail("bad-field", "more")
	return { ok: true, value: { changes, cursor, more } }
}

function changesOf(list: unknown): Parsed<PulledChange[]> {
	if (!Array.isArray(list)) return fail("bad-field", "changes")
	if (list.length > WIRE_LIMITS.pullPage) return fail("too-many-changes", "changes")
	const changes: PulledChange[] = []
	for (const item of list) {
		const change = changeOf(item)
		if (isFailure(change)) return change
		if (change.seq <= lastSeq(changes)) return fail("out-of-order", "changes")
		changes.push(change)
	}
	return changes
}

/** The author as text with a non-empty, UTF-8 form, or `undefined` for anything else. */
function accountOf(value: unknown): string | undefined {
	return typeof value === "string" && value.length > 0 && lengthPrefixable(value)
		? value
		: undefined
}

function lastSeq(changes: readonly PulledChange[]): number {
	return changes[changes.length - 1]?.seq ?? 0
}

function changeOf(item: unknown): Parsed<PulledChange> {
	const record = recordWith(item, CHANGE_FIELDS, ["cause"], "change")
	if (isFailure(record)) return record
	const seq = integerOf(record["seq"], "seq")
	if (isFailure(seq)) return seq
	const blindId = bytesOf(record["blind_id"], BLIND_ID_BYTES, "blind_id")
	if (isFailure(blindId)) return blindId
	const epoch = epochOf(record["epoch"], "epoch")
	if (isFailure(epoch)) return epoch
	const author = accountOf(record["author"])
	if (author === undefined) return fail("bad-field", "author")
	const logHead = bytesOf(record["log_head"], LOG_HEAD_BYTES, "log_head")
	if (isFailure(logHead)) return logHead
	const ciphertext = ciphertextOf(record["ciphertext"], "ciphertext")
	if (isFailure(ciphertext)) return ciphertext
	const signature = bytesOf(record["signature"], ED25519_SIGNATURE_BYTES, "signature")
	if (isFailure(signature)) return signature
	const cause = causeOf(record["cause"])
	if (isFailure(cause)) return cause
	return {
		seq,
		blind_id: blindId,
		epoch,
		author,
		log_head: logHead,
		ciphertext,
		signature,
		...(cause === undefined ? {} : { cause }),
	}
}
