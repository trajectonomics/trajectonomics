import { isWellFormed } from "./bytes"
import { SyncError } from "./errors"

/** The JSON subset ADR 0003 decision 4 allows in a signed or encrypted plaintext. */
export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject

export interface JsonObject {
	[key: string]: JsonValue
}

/**
 * The deepest a value may nest arrays and objects. The outermost container is level 1, and a container
 * at level 65 is refused, even an empty one, before anything inside it is read (ADR 0010, decision 2).
 */
export const MAX_JSON_DEPTH = 64

/**
 * RFC 8785 (JCS) canonical JSON for the subset above: strings, safe integers, booleans, null,
 * arrays and objects. A floating-point or unsafe number has no canonical form here, and neither
 * has a string with a lone surrogate or a sparse array, so each throws. A value nested deeper than
 * `MAX_JSON_DEPTH` throws as well, before the walk descends into it. Object keys are sorted by
 * UTF-16 code units, which is what RFC 8785 specifies and what the default string sort compares.
 *
 * Error messages never repeat the rejected value: a value here can be an amount.
 */
export function canonicalize(value: JsonValue): string {
	return canonicalAt(value, 0)
}

/** `enclosing` counts the arrays and objects that hold `value`, so a container here is at level `enclosing + 1`. */
function canonicalAt(value: JsonValue, enclosing: number): string {
	if (value === null) return "null"
	if (typeof value === "boolean") return value ? "true" : "false"
	if (typeof value === "string") return canonicalString(value)
	if (typeof value === "number") return canonicalNumber(value)
	if (Array.isArray(value)) return canonicalArray(value, enclosing)
	if (typeof value === "object" && isPlainObject(value)) return canonicalObject(value, enclosing)
	throw new SyncError("invalid-json-value", `unsupported JSON value of type ${typeof value}`)
}

/** The level of a container that `enclosing` arrays and objects hold. A level past `MAX_JSON_DEPTH` throws. */
function levelOf(enclosing: number): number {
	const level = enclosing + 1
	if (level > MAX_JSON_DEPTH) {
		throw new SyncError(
			"invalid-json-value",
			`a value nests deeper than ${MAX_JSON_DEPTH} levels, which JCS refuses`,
		)
	}
	return level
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

function canonicalArray(items: JsonValue[], enclosing: number): string {
	const level = levelOf(enclosing)
	const parts: string[] = []
	for (let index = 0; index < items.length; index++) {
		if (!(index in items)) {
			throw new SyncError("invalid-json-value", "a sparse array has no canonical form")
		}
		parts.push(canonicalAt(items[index] as JsonValue, level))
	}
	return `[${parts.join(",")}]`
}

function canonicalObject(value: JsonObject, enclosing: number): string {
	const level = levelOf(enclosing)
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
			return `${JSON.stringify(key)}:${canonicalAt(member, level)}`
		})
	return `{${members.join(",")}}`
}

function isPlainObject(value: object): value is JsonObject {
	const proto: unknown = Object.getPrototypeOf(value)
	return proto === Object.prototype || proto === null
}
