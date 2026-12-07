import { canonicalize, type JsonObject } from "./jcs"
import { hexOfLength, type LogEntry } from "./log-entry"
import { KINDS } from "./log-rules"

const REQUIRED = ["space_id", "n", "prev_hash", "author", "kind", "body", "epoch", "signature"]
const OPTIONAL = ["key_commit", "envelopes_hash"]
const MAX_EPOCH = 0xffffffff

/**
 * True when a value is a membership entry with exactly the fields of ADR 0004 decision 2, each of
 * the right type and length, and whose JCS has a canonical form. It never throws, so a relay's
 * hostile entry is one more rejection.
 */
export function entryShapeOk(value: unknown): value is LogEntry {
	if (!isRecord(value) || !fieldsOk(value)) return false
	return isCanonical(value)
}

function fieldsOk(entry: Record<string, unknown>): boolean {
	const fields = Object.keys(entry)
	const known = fields.every((key) => REQUIRED.includes(key) || OPTIONAL.includes(key))
	return known && REQUIRED.every((key) => key in entry) && valuesOk(entry)
}

function valuesOk(entry: Record<string, unknown>): boolean {
	const author = entry["author"]
	return (
		hexOfLength(entry["space_id"], 16) !== undefined &&
		isNatural(entry["n"]) &&
		hexOfLength(entry["prev_hash"], 32) !== undefined &&
		typeof author === "string" &&
		author.length > 0 &&
		(KINDS as readonly unknown[]).includes(entry["kind"]) &&
		isRecord(entry["body"]) &&
		isEpoch(entry["epoch"]) &&
		optionalHex(entry["key_commit"]) &&
		optionalHex(entry["envelopes_hash"]) &&
		hexOfLength(entry["signature"], 64) !== undefined
	)
}

function isCanonical(entry: Record<string, unknown>): boolean {
	const unsigned = Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "signature"))
	try {
		canonicalize(unsigned as JsonObject)
		return true
	} catch {
		return false
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isNatural(value: unknown): boolean {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}

function isEpoch(value: unknown): boolean {
	return isNatural(value) && (value as number) <= MAX_EPOCH
}

function optionalHex(value: unknown): boolean {
	return value === undefined || hexOfLength(value, 32) !== undefined
}
