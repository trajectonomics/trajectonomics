/**
 * Reads one stored value at a time for the account export (ADR 0008 §4). A value the adapter
 * returns in a shape this file does not know becomes `null` (or an empty list or zero) rather than
 * an invented value, so a reader can always tell "never set" from "not exported".
 */

/** A stored text value, or null when it is not text. */
export function textOf(value: unknown): string | null {
	return typeof value === "string" ? value : null
}

/** A stored flag: the adapter returns a boolean, a raw row may hold SQLite's 0 or 1. */
export function booleanOf(value: unknown): boolean {
	return value === true || value === 1
}

/** A stored instant as an ISO 8601 string in UTC, or null when the value cannot be read. */
export function instantOf(value: unknown): string | null {
	const date =
		value instanceof Date
			? value
			: typeof value === "string" || typeof value === "number"
				? new Date(value)
				: null
	return date === null || Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** A stored string list: an array, or the JSON text a raw row holds. */
export function stringArrayOf(value: unknown): string[] {
	if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string")
	if (typeof value !== "string") return []
	try {
		const parsed: unknown = JSON.parse(value)
		return Array.isArray(parsed)
			? parsed.filter((item): item is string => typeof item === "string")
			: []
	} catch {
		return []
	}
}

/** A stored count, never negative and always a whole number. */
export function countOf(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0
}
