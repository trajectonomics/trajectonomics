import { lengthPrefixed } from "./bytes"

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
	| "too-many-envelopes"
	| "ciphertext-too-large"
	| "ciphertext-too-short"
	| "push-too-large"
	| "out-of-order"
	| "bad-limit"
	| "bad-entry"
	| "bad-envelope"
	| "duplicate-envelope"
	| "envelopes-mismatch"
	| "too-many-invites"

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

/** A safe, non-negative integer. */
export function integerOf(value: unknown, field: string): Parsed<number> {
	if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value
	return fail("bad-integer", field)
}

/** A key epoch: an integer that fits a u32 (ADR 0003, decision 3). */
export function epochOf(value: unknown, field: string): Parsed<number> {
	const epoch = integerOf(value, field)
	if (isFailure(epoch)) return epoch
	return epoch <= 0xffffffff ? epoch : fail("bad-integer", field)
}

/** A change's cause: absent, `restore`, or a log entry number that fits a u32 (ADR 0002, decision 5). */
export function causeOf(value: unknown): Parsed<number | "restore" | undefined> {
	if (value === undefined || value === "restore") return value
	if (
		typeof value === "number" &&
		Number.isSafeInteger(value) &&
		value >= 0 &&
		value <= 0xffffffff
	) {
		return value
	}
	return fail("bad-cause", "cause")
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

/**
 * An account id: a non-empty string that has a length-prefixed form (ADR 0003, decision 3). The
 * format is otherwise open, since the log's own tests name accounts in plain words.
 */
export function isAccountId(value: unknown): value is string {
	return typeof value === "string" && value.length > 0 && lengthPrefixable(value)
}
