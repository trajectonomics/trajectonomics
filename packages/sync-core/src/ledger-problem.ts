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

/** The types a field may hold. `object` is a plain object, not an array or null. */
export type FieldType = "string" | "boolean" | "object" | "string-list"

/** True when a present value has the type. An absent value is checked by the caller. */
export function fits(value: JsonValue, type: FieldType): boolean {
	if (type === "string") return typeof value === "string"
	if (type === "boolean") return typeof value === "boolean"
	if (type === "object") return typeof value === "object" && value !== null && !Array.isArray(value)
	return Array.isArray(value) && value.every((item) => typeof item === "string")
}

/** The outcome for a list of problems: `ok` when the list is empty. */
export function verdict(problems: Problem[]): Validation {
	return problems.length === 0 ? { ok: true } : { ok: false, problems }
}
