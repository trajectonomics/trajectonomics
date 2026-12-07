import { SyncError } from "./errors"

/** The JSON subset ADR 0003 decision 4 allows in a signed or encrypted plaintext. */
export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject

export interface JsonObject {
	[key: string]: JsonValue
}

/**
 * RFC 8785 (JCS) canonical JSON for the subset above: strings, safe integers, booleans, null,
 * arrays and objects. A floating-point or unsafe number has no canonical form here, so it throws.
 * Object keys are sorted by UTF-16 code units, which is what RFC 8785 specifies and what the
 * default string sort compares.
 */
export function canonicalize(value: JsonValue): string {
	if (value === null) return "null"
	if (typeof value === "boolean") return value ? "true" : "false"
	if (typeof value === "string") return JSON.stringify(value)
	if (typeof value === "number") return canonicalNumber(value)
	if (Array.isArray(value)) return `[${value.map((item) => canonicalize(item)).join(",")}]`
	if (typeof value === "object" && isPlainObject(value)) return canonicalObject(value)
	throw new SyncError("invalid-json-value", `unsupported JSON value of type ${typeof value}`)
}

function canonicalNumber(value: number): string {
	if (!Number.isInteger(value)) {
		throw new SyncError("invalid-json-value", `JCS allows integers only, got ${String(value)}`)
	}
	if (!Number.isSafeInteger(value)) {
		throw new SyncError("invalid-json-value", `JCS allows safe integers only, got ${String(value)}`)
	}
	return String(value)
}

function canonicalObject(value: JsonObject): string {
	const members = Object.keys(value)
		.sort()
		.map((key) => {
			const member = value[key]
			if (member === undefined) {
				throw new SyncError("invalid-json-value", `member "${key}" is undefined`)
			}
			return `${JSON.stringify(key)}:${canonicalize(member)}`
		})
	return `{${members.join(",")}}`
}

function isPlainObject(value: object): value is JsonObject {
	const proto: unknown = Object.getPrototypeOf(value)
	return proto === Object.prototype || proto === null
}
