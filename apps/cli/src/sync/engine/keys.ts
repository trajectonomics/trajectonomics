import {
	canonicalize,
	compareUtf8,
	entryHash,
	type JsonValue,
	type LogEntry,
	type RecordState,
	SyncError,
	toHex,
} from "@trajectonomics/sync-core"

/** The map key of a record: its type and id as JSON, so no pair of names can collide. */
export const keyOf = (type: string, id: string): string => JSON.stringify([type, id])

/** A log entry's head: the hex of the hash of the entry. */
export const headOf = (entry: LogEntry): string => toHex(entryHash(entry))

/** `sync.*` records are the sync state itself: they never count toward the hold or the state hash. */
export const isSyncType = (type: string): boolean => type.startsWith("sync.")

/** The canonical JSON of a record's fields, clocks included. Two records with the same text are the same record. */
export const fieldsText = (record: RecordState): string =>
	canonicalize(record.fields as unknown as JsonValue)

/** True when two records hold the same fields at the same clocks. */
export const sameFields = (a: RecordState, b: RecordState): boolean =>
	fieldsText(a) === fieldsText(b)

/** A decrypt or verify failure's code. Anything the sync code did not name is `invalid-input`. */
export const codeOf = (error: unknown): string =>
	error instanceof SyncError ? error.code : "invalid-input"

/** Sorts records by type, then id, in UTF-8 order, so every device lists them the same way. */
export function sortRecords(records: Iterable<RecordState>): RecordState[] {
	return [...records].sort((a, b) => compareUtf8(a.type, b.type) || compareUtf8(a.id, b.id))
}

/** Sorts numbers ascending without changing the list. */
export const ascending = (values: readonly number[]): number[] => [...values].sort((a, b) => a - b)
