import { utf8 } from "./bytes"
import { SyncError } from "./errors"
import { canonicalize, type JsonValue } from "./jcs"
import { checkedFields, type RecordState } from "./merge"
import { compareUtf8 } from "./order"
import { sha256 } from "./suite"

/**
 * The SHA-256 of the canonical JSON of a space's records that are not `sync.*` (ADR 0008, decision
 * 6). Devices of one account compare these hashes to find out whether they hold the same state. Each
 * record contributes `{type, id, fields}` with its fields as stored, `[value, clock]` pairs, sorted
 * by type then id in UTF-8 order. A list that is not an array of records with a text type and id,
 * a record whose fields are not valid pairs, and two records with one type and id each throw
 * `invalid-input`, never another error.
 */
export function stateHash(records: readonly RecordState[]): Uint8Array {
	if (!Array.isArray(records) || !records.every(isRecordShape)) {
		throw new SyncError("invalid-input", "a state is a list of records with a text type and id")
	}
	const kept = records.filter((record) => !record.type.startsWith("sync."))
	for (const record of kept) checkedFields(record)
	const sorted = [...kept].sort((a, b) => compareUtf8(a.type, b.type) || compareUtf8(a.id, b.id))
	for (let index = 1; index < sorted.length; index++) {
		const [before, after] = [sorted[index - 1], sorted[index]]
		if (before?.type === after?.type && before?.id === after?.id) {
			throw new SyncError("invalid-input", "two records share one type and id")
		}
	}
	const array = sorted.map(({ type, id, fields }) => ({ type, id, fields }))
	return sha256(utf8(canonicalize(array as unknown as JsonValue)))
}

function isRecordShape(record: unknown): record is RecordState {
	if (typeof record !== "object" || record === null || Array.isArray(record)) return false
	const { type, id } = record as { readonly type?: unknown; readonly id?: unknown }
	return typeof type === "string" && typeof id === "string"
}
