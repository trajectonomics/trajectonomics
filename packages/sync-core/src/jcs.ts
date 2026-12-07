import { isWellFormed } from "./bytes"
import { SyncError } from "./errors"

/** The JSON subset ADR 0003 decision 4 allows in a signed or encrypted plaintext. */
export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject

export interface JsonObject {
	[key: string]: JsonValue
}

/**
 * RFC 8785 (JCS) canonical JSON for the subset above: strings, safe integers, booleans, null,
 * arrays and objects. A floating-point or unsafe number has no canonical form here, and neither
 * has a string with a lone surrogate or a sparse array, so each throws. Object keys are sorted by
 * UTF-16 code units, which is what RFC 8785 specifies and what the default string sort compares.
 *
 * Error messages never repeat the rejected value: a value here can be an amount.
 */
export function canonicalize(value: JsonValue): string {
	if (value === null) return "null"
	if (typeof value === "boolean") return value ? "true" : "false"
	if (typeof value === "string") return canonicalString(value)
	if (typeof value === "number") return canonicalNumber(value)
	if (Array.isArray(value)) return canonicalArray(value)
	if (typeof value === "object" && isPlainObject(value)) return canonicalObject(value)
	throw new SyncError("invalid-json-value", `unsupported JSON value of type ${typeof value}`)
}

function canonicalString(text: string): string {
	if (!isWellFormed(text)) {
		throw new SyncError("invalid-json-value", "a string has a lone surrogate, which JCS refuses")
	}
	return JSON.stringify(text)
}

function canonicalNumber(value: number): string {
	if (!Number.isInteger(value)) {
		throw new SyncError("invalid-json-value", "JCS allows integers only")
	}
	if (!Number.isSafeInteger(value)) {
		throw new SyncError("invalid-json-value", "JCS allows safe integers only")
	}
	return String(value)
}

function canonicalArray(items: JsonValue[]): string {
	const parts: string[] = []
	for (let index = 0; index < items.length; index++) {
		if (!(index in items)) {
			throw new SyncError("invalid-json-value", "a sparse array has no canonical form")
		}
		parts.push(canonicalize(items[index] as JsonValue))
	}
	return `[${parts.join(",")}]`
}

function canonicalObject(value: JsonObject): string {
	const members = Object.keys(value)
		.sort()
		.map((key) => {
			const member = value[key]
			if (!isWellFormed(key)) {
				throw new SyncError("invalid-json-value", "an object key has a lone surrogate")
			}
			if (member === undefined) {
				throw new SyncError("invalid-json-value", "an object member is undefined")
			}
			return `${JSON.stringify(key)}:${canonicalize(member)}`
		})
	return `{${members.join(",")}}`
}

function isPlainObject(value: object): value is JsonObject {
	const proto: unknown = Object.getPrototypeOf(value)
	return proto === Object.prototype || proto === null
}
