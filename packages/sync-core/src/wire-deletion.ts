import { LOG_HEAD_BYTES } from "./change"
import type { DeletionNotice } from "./deletion"
import { hexOfLength } from "./log-entry"
import { SPACE_ID_BYTES } from "./record"
import { ED25519_SIGNATURE_BYTES } from "./suite"
import { fail, isFailure, type Parsed, recordWith, type WireResult } from "./wire-fields"

/** Checks a `DELETE /v1/spaces/{id}` body, `{notice}`: the notice's three fields are lowercase hex of their lengths. */
export function validateDeletion(input: unknown): WireResult<{ readonly notice: DeletionNotice }> {
	const body = recordWith(input, ["notice"], [], "deletion")
	if (isFailure(body)) return body
	const notice = noticeOf(body["notice"])
	if (isFailure(notice)) return notice
	return { ok: true, value: { notice } }
}

function noticeOf(value: unknown): Parsed<DeletionNotice> {
	const record = recordWith(value, ["space_id", "log_head", "signature"], [], "notice")
	if (isFailure(record)) return record
	const spaceId = hexField(record["space_id"], SPACE_ID_BYTES, "space_id")
	if (isFailure(spaceId)) return spaceId
	const logHead = hexField(record["log_head"], LOG_HEAD_BYTES, "log_head")
	if (isFailure(logHead)) return logHead
	const signature = hexField(record["signature"], ED25519_SIGNATURE_BYTES, "signature")
	if (isFailure(signature)) return signature
	return { space_id: spaceId, log_head: logHead, signature }
}

function hexField(value: unknown, length: number, field: string): Parsed<string> {
	if (typeof value !== "string") return fail("bad-field", field)
	if (value.length !== length * 2) return fail("bad-length", field)
	return hexOfLength(value, length) === undefined ? fail("bad-encoding", field) : value
}
