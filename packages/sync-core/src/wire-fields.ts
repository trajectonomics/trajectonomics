import { fromBase64url } from "./base64url"
import { lengthPrefixed } from "./bytes"
import { WIRE_LIMITS } from "./wire-limits"

/** Every reason a wire message is refused. `field` names the offending field or object. */
export type WireCode =
	| "not-an-object"
	| "missing-field"
	| "unknown-field"
	| "bad-field"
	| "bad-encoding"
	| "bad-length"
	| "bad-integer"
	| "bad-cause"
	| "too-many-changes"
	| "ciphertext-too-large"
	| "push-too-large"
	| "bad-limit"
	| "bad-entry"
	| "bad-envelope"
	| "envelopes-mismatch"

export type WireFailure = { readonly ok: false; readonly code: WireCode; readonly field: string }

/** A validator's answer: the decoded message, or the first problem found. */
export type WireResult<T> = { readonly ok: true; readonly value: T } | WireFailure

/** A value, or the failure that stopped it. A field parser returns this rather than throwing. */
export type Parsed<T> = T | WireFailure

export function fail(code: WireCode, field: string): WireFailure {
	return { ok: false, code, field }
}

export function isFailure<T>(value: Parsed<T>): value is WireFailure {
	return typeof value === "object" && value !== null && (value as { ok?: unknown }).ok === false
}

/** A JSON object with every required field, no field outside the required and optional lists. */
export function recordWith(
	value: unknown,
	required: readonly string[],
	optional: readonly string[],
	field: string,
): Parsed<Record<string, unknown>> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return fail("not-an-object", field)
	}
	const record = value as Record<string, unknown>
	if (!required.every((key) => key in record)) return fail("missing-field", field)
	if (Object.keys(record).some((key) => !required.includes(key) && !optional.includes(key))) {
		return fail("unknown-field", field)
	}
	return record
}

/** Decodes an unpadded base64url string. The length check runs first, so a huge string is refused cheaply. */
export function decodeBytes(
	value: unknown,
	field: string,
	maxChars: number = Number.POSITIVE_INFINITY,
): Parsed<Uint8Array> {
	if (typeof value !== "string") return fail("bad-field", field)
	if (value.length > maxChars) return fail("ciphertext-too-large", field)
	const bytes = fromBase64url(value)
	return bytes === undefined ? fail("bad-encoding", field) : bytes
}

/** Decodes exactly `length` bytes. */
export function bytesOf(value: unknown, length: number, field: string): Parsed<Uint8Array> {
	const bytes = decodeBytes(value, field)
	if (isFailure(bytes)) return bytes
	return bytes.length === length ? bytes : fail("bad-length", field)
}

/** A safe, non-negative integer. */
export function integerOf(value: unknown, field: string): Parsed<number> {
	if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value
	return fail("bad-integer", field)
}

/** Whether a string has a UTF-8 form short enough for a u16 length prefix (ADR 0003, decision 3). */
export function lengthPrefixable(text: string): boolean {
	try {
		lengthPrefixed(text)
		return true
	} catch {
		return false
	}
}

/** The largest base64url length a ciphertext of the limit can have. */
export const CIPHERTEXT_MAX_CHARS: number = Math.ceil((WIRE_LIMITS.ciphertextBytes * 4) / 3)
