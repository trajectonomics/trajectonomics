import { bytesToUtf8 } from "@noble/ciphers/utils.js"
import { equalBytes, utf8 } from "./bytes"
import { SyncError } from "./errors"
import type { JsonObject } from "./jcs"

/** The plaintext of a record, after decryption (ADR 0003, decision 4). */
export type RecordPlaintext = {
	v: 1
	type: string
	id: string
	fields: JsonObject
	device: string
}

/**
 * Parses a decrypted record. The bytes must be valid UTF-8 (a decoder that replaced bad bytes
 * would hide them) and the JSON must have exactly the record's shape.
 */
export function parseRecord(bytes: Uint8Array): RecordPlaintext {
	let value: unknown
	try {
		const text = bytesToUtf8(bytes)
		if (!equalBytes(utf8(text), bytes)) throw new SyntaxError("not UTF-8")
		value = JSON.parse(text)
	} catch {
		throw new SyncError("invalid-plaintext", "the record plaintext is not UTF-8 JSON")
	}
	if (!isRecordPlaintext(value)) {
		throw new SyncError("invalid-plaintext", "the record plaintext does not have the record shape")
	}
	return value
}

function isRecordPlaintext(value: unknown): value is RecordPlaintext {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false
	const candidate = value as Partial<Record<keyof RecordPlaintext, unknown>>
	return (
		candidate.v === 1 &&
		typeof candidate.type === "string" &&
		typeof candidate.id === "string" &&
		typeof candidate.fields === "object" &&
		candidate.fields !== null &&
		!Array.isArray(candidate.fields) &&
		typeof candidate.device === "string"
	)
}
