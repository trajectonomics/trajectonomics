import { bytesToUtf8 } from "@noble/ciphers/utils.js"
import { equalBytes, utf8 } from "./bytes"
import { SyncError } from "./errors"
import { canonicalize, type JsonObject, type JsonValue } from "./jcs"

/** The plaintext of a record, after decryption (ADR 0003, decision 4). */
export type RecordPlaintext = {
	v: 1
	type: string
	id: string
	fields: JsonObject
	device: string
}

const MEMBERS = ["device", "fields", "id", "type", "v"]

/**
 * Parses a decrypted record. Decryption accepts exactly what encryption writes: the bytes must be
 * UTF-8, the JSON must have exactly the five members of a record, and re-canonicalising it must
 * give back the same bytes. That last check refuses a float (`1.0`, `1e2`), a number outside the
 * safe integers, a lone-surrogate escape, extra whitespace and unsorted keys.
 */
export function parseRecord(bytes: Uint8Array): RecordPlaintext {
	const text = decodeUtf8(bytes)
	let value: unknown
	try {
		value = JSON.parse(text)
	} catch {
		throw invalidPlaintext("the record plaintext is not JSON")
	}
	if (!isRecordShape(value)) {
		throw invalidPlaintext("the record plaintext does not have the record's five members")
	}
	if (canonicalOrUndefined(value) !== text) {
		throw invalidPlaintext("the record plaintext is not canonical JSON of integers")
	}
	return value
}

function decodeUtf8(bytes: Uint8Array): string {
	const text = bytesToUtf8(bytes)
	if (!equalBytes(utf8(text), bytes)) throw invalidPlaintext("the record plaintext is not UTF-8")
	return text
}

function canonicalOrUndefined(value: RecordPlaintext): string | undefined {
	try {
		return canonicalize(value as unknown as JsonValue)
	} catch {
		return undefined
	}
}

function isRecordShape(value: unknown): value is RecordPlaintext {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false
	const keys = Object.keys(value).sort()
	if (keys.length !== MEMBERS.length || keys.some((key, index) => key !== MEMBERS[index])) {
		return false
	}
	const candidate = value as Record<string, unknown>
	const fields = candidate["fields"]
	return (
		candidate["v"] === 1 &&
		typeof candidate["type"] === "string" &&
		typeof candidate["id"] === "string" &&
		typeof candidate["device"] === "string" &&
		typeof fields === "object" &&
		fields !== null &&
		!Array.isArray(fields)
	)
}

function invalidPlaintext(message: string): SyncError {
	return new SyncError("invalid-plaintext", message)
}
