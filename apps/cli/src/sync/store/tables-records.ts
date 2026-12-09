import type { Database } from "bun:sqlite"
import { canonicalize, type JsonObject, type RecordState } from "@trajectonomics/sync-core"

// The records a space holds, in its `sync_record` rows (cli ADR-0095 §3). Each write is one statement per row, and the
// caller runs it inside the transaction that also applies the change it records.

/** A record as the store keeps it: its merged fields, the values it last agreed with, and its review codes. */
export type StoredRecord = RecordState & {
	applied: JsonObject | null
	dirty: boolean
	review: string[] | null
}

type RecordRow = {
	type: string
	id: string
	fields: string
	applied: string | null
	dirty: number
	review: string | null
}

/** Every record a space holds, in type then id order. */
export function readRecords(db: Database, spaceId: string): StoredRecord[] {
	return db
		.query<RecordRow, [string]>(
			"SELECT type, id, fields, applied, dirty, review FROM sync_record WHERE space_id = ?1 ORDER BY type, id",
		)
		.all(spaceId)
		.map((row) => ({
			type: row.type,
			id: row.id,
			fields: JSON.parse(row.fields) as StoredRecord["fields"],
			applied: row.applied === null ? null : (JSON.parse(row.applied) as JsonObject),
			dirty: row.dirty === 1,
			review: row.review === null ? null : (JSON.parse(row.review) as string[]),
		}))
}

/** Stores each record of a space, replacing the one with its type and id (cli ADR-0095 §3). */
export function writeRecords(
	db: Database,
	spaceId: string,
	records: readonly StoredRecord[],
): void {
	const statement = db.query(
		`INSERT INTO sync_record (space_id, type, id, fields, applied, dirty, review)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
		ON CONFLICT (space_id, type, id) DO UPDATE SET fields = excluded.fields, applied = excluded.applied,
		dirty = excluded.dirty, review = excluded.review`,
	)
	for (const record of records) {
		statement.run(
			spaceId,
			record.type,
			record.id,
			canonicalize(record.fields as unknown as JsonObject),
			record.applied === null ? null : canonicalize(record.applied),
			record.dirty ? 1 : 0,
			record.review === null ? null : canonicalize(record.review),
		)
	}
}

/** Removes one record's row from a space. */
export function deleteRecord(db: Database, spaceId: string, type: string, id: string): void {
	db.run("DELETE FROM sync_record WHERE space_id = ?1 AND type = ?2 AND id = ?3", [
		spaceId,
		type,
		id,
	])
}
