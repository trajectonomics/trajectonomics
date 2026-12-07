import type { JsonValue } from "./jcs"

/**
 * Why a ledger record is invalid. The codes are stable: an app shows them as "Needs review"
 * reasons, and the shared vectors pin them (ADR 0006, decision 6).
 */
export type ProblemCode =
	| "bad-date"
	| "bad-time"
	| "bad-field"
	| "bad-legs"
	| "bad-leg"
	| "unknown-currency"
	| "currency-mismatch"
	| "bad-amount"
	| "zero-leg"
	| "unbalanced"
	| "unknown-account"

/** One reason a record is invalid. `field` names a record field, and `leg` a leg's index. */
export type Problem = { readonly code: ProblemCode; readonly field?: string; readonly leg?: number }

/** A validation outcome: valid, or the problems found. Validation never throws on bad data. */
export type Validation =
	| { readonly ok: true }
	| { readonly ok: false; readonly problems: Problem[] }

/** The types a field may hold. `object` is a plain object; `string-map` is an object whose values are text. */
export type FieldType = "string" | "boolean" | "object" | "string-list" | "string-map"

/** True when a present value has the type. An absent or null value is checked by the caller. */
export function fits(value: JsonValue, type: FieldType): boolean {
	if (type === "string") return typeof value === "string"
	if (type === "boolean") return typeof value === "boolean"
	if (type === "string-list") {
		return Array.isArray(value) && value.every((item) => typeof item === "string")
	}
	if (!isPlainObject(value)) return false
	if (type === "object") return true
	return Object.values(value).every((item) => typeof item === "string")
}

/** The outcome for a list of problems: `ok` when the list is empty. */
export function verdict(problems: Problem[]): Validation {
	return problems.length === 0 ? { ok: true } : { ok: false, problems }
}

function isPlainObject(value: JsonValue): value is Record<string, JsonValue> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}
