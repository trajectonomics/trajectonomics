/**
 * The field rules of the emergency email wire format (ADR 0012, decision 7): each predicate says
 * whether one JSON value is a valid field. Pure; `emergency-email-request.ts` combines them.
 */

/** The waiting period a trusted contact may choose, in whole days (ADR 0005). */
export const MIN_WAIT_DAYS = 1
export const MAX_WAIT_DAYS = 30

/** The longest kit name the email shows, counted in code points (ADR 0012). */
export const MAX_KIT_NAME_CODE_POINTS = 64

/** The largest timestamp a `Date` holds, so every rendered date is a valid ISO string. */
const MAX_TIMESTAMP_MS = 8.64e15

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function isId(value: unknown): value is string {
	return typeof value === "string" && value.trim() !== ""
}

export function isTimestamp(value: unknown): value is number {
	return (
		typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_TIMESTAMP_MS
	)
}

export function isWaitDays(value: unknown): value is number {
	return (
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= MIN_WAIT_DAYS &&
		value <= MAX_WAIT_DAYS
	)
}

export function isKitName(value: unknown): value is string {
	return (
		typeof value === "string" &&
		value.trim() !== "" &&
		Array.from(value).length <= MAX_KIT_NAME_CODE_POINTS
	)
}

/** True when the object names no field outside `allowed`. */
export function onlyFields(record: Record<string, unknown>, allowed: readonly string[]): boolean {
	return Object.keys(record).every((key) => allowed.includes(key))
}
