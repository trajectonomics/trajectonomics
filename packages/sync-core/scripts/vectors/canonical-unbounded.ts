import { isWellFormed } from "../../src/bytes"
import { type JsonObject, type JsonValue, SyncError } from "../../src/index"

/**
 * The JCS text of a value, written as `canonicalize` writes it in src/jcs.ts, with no depth limit.
 * The vector tooling hashes every case with it: a case's outputs can nest 64 levels (json.json), and
 * the depth limit is the clients' rule, which src/jcs.ts keeps (ADR 0011, decision 2). It is for the
 * tooling only, and no client path imports it.
 */
export function canonicalUnbounded(value: JsonValue): string {
	if (value === null) return "null"
	if (typeof value === "boolean") return value ? "true" : "false"
	if (typeof value === "string") return canonicalText(value)
	if (typeof value === "number") return canonicalInteger(value)
	if (Array.isArray(value)) return canonicalItems(value)
	if (typeof value === "object" && isPlainObject(value)) return canonicalMembers(value)
	throw invalid("unsupported JSON value")
}

function canonicalText(text: string): string {
	if (!isWellFormed(text)) throw invalid("a string has a lone surrogate, which JCS refuses")
	return JSON.stringify(text)
}

function canonicalInteger(value: number): string {
	if (!Number.isSafeInteger(value)) throw invalid("JCS allows safe integers only")
	return String(value)
}

function canonicalItems(items: JsonValue[]): string {
	const parts: string[] = []
	for (let index = 0; index < items.length; index++) {
		if (!(index in items)) throw invalid("a sparse array has no canonical form")
		parts.push(canonicalUnbounded(items[index] as JsonValue))
	}
	return `[${parts.join(",")}]`
}

function canonicalMembers(value: JsonObject): string {
	const members = Object.keys(value)
		.sort()
		.map((key) => canonicalMember(key, value))
	return `{${members.join(",")}}`
}

function canonicalMember(key: string, value: JsonObject): string {
	const member = value[key]
	if (!isWellFormed(key)) throw invalid("an object key has a lone surrogate")
	if (member === undefined) throw invalid("an object member is undefined")
	return `${JSON.stringify(key)}:${canonicalUnbounded(member)}`
}

function isPlainObject(value: object): value is JsonObject {
	const proto: unknown = Object.getPrototypeOf(value)
	return proto === Object.prototype || proto === null
}

function invalid(message: string): SyncError {
	return new SyncError("invalid-json-value", message)
}
