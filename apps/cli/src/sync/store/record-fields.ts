import { type JsonValue, parseClock, type RecordState, SyncError } from "@trajectonomics/sync-core"
import { malformed, Refusal } from "./refusal"

/**
 * The result of a read that may refuse a malformed field, or `fallback` when it does. Used where
 * ordering or planning looks at a record before its own attempt refuses it.
 */
export function orDefault<T>(read: () => T, fallback: T): T {
	try {
		return read()
	} catch (error) {
		if (error instanceof Refusal) return fallback
		throw error
	}
}

/** `YYYY-MM-DDTHH:MM:SS.sssZ`, the only timestamp text a row holds (cli ADR-0017). */
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** The value of a field, or undefined when the record has no such field. */
export function fieldValue(record: RecordState, name: string): JsonValue | undefined {
	return Object.hasOwn(record.fields, name) ? record.fields[name]?.[0] : undefined
}

/** The clock of a field, or undefined when the record has no such field. */
export function fieldClock(record: RecordState, name: string): string | undefined {
	return Object.hasOwn(record.fields, name) ? record.fields[name]?.[1] : undefined
}

/** A clock's milliseconds. A clock the format does not read makes the record malformed. */
export function msOf(clock: string): number {
	try {
		return parseClock(clock).ms
	} catch (error) {
		if (!(error instanceof SyncError)) throw error
		return malformed()
	}
}

/** A clock's time as `YYYY-MM-DDTHH:MM:SS.sssZ` (cli ADR-0095 §4). */
export function timeOfClock(clock: string): string {
	return new Date(msOf(clock)).toISOString()
}

/** A required text field. */
export function requiredText(record: RecordState, name: string): string {
	const value = fieldValue(record, name)
	return typeof value === "string" ? value : malformed()
}

/** An optional text field: absent and null are the same value, null. */
export function optionalText(record: RecordState, name: string): string | null {
	const value = fieldValue(record, name)
	if (value === undefined || value === null) return null
	return typeof value === "string" ? value : malformed()
}

/** A flag field: absent is false. */
export function flagField(record: RecordState, name: string): boolean {
	const value = fieldValue(record, name)
	if (value === undefined) return false
	return typeof value === "boolean" ? value : malformed()
}

/** An `openretire.*` timestamp the record states, when it is in the row's format; else null. */
export function stampField(record: RecordState, name: string): string | null {
	const value = fieldValue(record, name)
	return typeof value === "string" && ISO.test(value) ? value : null
}

/**
 * The timestamp of a flag: its `openretire.*` stamp while the flag is true, or the time of the
 * flag's own clock when the stamp is missing, and NULL while the flag is false (cli ADR-0095 §4).
 */
export function flagStamp(record: RecordState, flag: string, stamp: string): string | null {
	if (!flagField(record, flag)) return null
	const clock = fieldClock(record, flag)
	return stampField(record, stamp) ?? (clock === undefined ? malformed() : timeOfClock(clock))
}

/** The `openretire.version` of a record when it is a safe integer of at least 1, else 1. */
export function versionField(record: RecordState): number {
	const value = fieldValue(record, "openretire.version")
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 ? value : 1
}

/**
 * A row's three bookkeeping columns from its record (cli ADR-0095 §4): `created_at` is the stamp
 * or the earliest clock's time, `updated_at` the stamp or the latest clock's time, and `version`
 * the stamp or 1. A record with no field at all is malformed.
 */
export function bookkeepingOf(record: RecordState): {
	createdAt: string
	updatedAt: string
	version: number
} {
	const times = Object.values(record.fields).map(([, clock]) => msOf(clock))
	if (times.length === 0) malformed()
	return {
		createdAt:
			stampField(record, "openretire.created_at") ?? new Date(Math.min(...times)).toISOString(),
		updatedAt:
			stampField(record, "openretire.updated_at") ?? new Date(Math.max(...times)).toISOString(),
		version: versionField(record),
	}
}
