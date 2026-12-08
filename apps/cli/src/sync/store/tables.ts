import type { Database } from "bun:sqlite"
import { canonicalize, type JsonObject, type RecordState } from "@trajectonomics/sync-core"

// Typed access to the sync tables of schema step 7 (cli ADR-0095 §3). Each write is one statement
// per row, and the caller runs it inside the transaction that also applies the change it records.

/**
 * The cursor, the clocks and the snapshot fields that have no table of their own (cli ADR-0095 §3): the
 * single row of `sync_state`. `logState`, `sync` and `restore` hold the sync engine's own types as JSON;
 * the driver casts them back, so the Store never imports the engine.
 */
export type SyncMeta = {
	/** The save this state is: each write counts up from the rev it loaded, so a write from an older rev is stale (ADR-0095 §5). */
	rev: number
	generation: string | null
	highestSeq: number
	log: { n: number; head: string }
	firstPull: boolean
	clock: string
	bundleVersion: number | null
	lastAppliedSeq: number
	cleanSincePush: boolean
	comparison: JsonObject | null
	gone: JsonObject | null
	me: string
	deviceId: string | null
	knownHeads: string[]
	logState: JsonObject
	sync: JsonObject[]
	restore: string[] | null
}

export type SyncState = { spaceId: string; meta: SyncMeta }

/** A record as the store keeps it: its merged fields, the values it last agreed with, and its review codes. */
export type StoredRecord = RecordState & {
	applied: JsonObject | null
	dirty: boolean
	review: string[] | null
}

/** Whether this ledger has been turned on for sync: its `sync_state` row exists. */
export function syncEnabled(db: Database): boolean {
	return db.query("SELECT 1 FROM sync_state WHERE id = 1").get() !== null
}

export function readState(db: Database): SyncState | null {
	const row = db
		.query<{ space_id: string; meta: string }, []>(
			"SELECT space_id, meta FROM sync_state WHERE id = 1",
		)
		.get()
	if (row === null) return null
	const meta = JSON.parse(row.meta) as Omit<SyncMeta, "rev"> & { readonly rev?: number }
	return { spaceId: row.space_id, meta: { ...meta, rev: meta.rev ?? 0 } }
}

/** The rev of the stored sync state, or 0 when none is stored: a write checks it inside its transaction. */
export function storedRev(db: Database): number {
	return readState(db)?.meta.rev ?? 0
}

export function writeState(db: Database, state: SyncState): void {
	db.run(
		`INSERT INTO sync_state (id, space_id, meta) VALUES (1, ?1, ?2)
		ON CONFLICT (id) DO UPDATE SET space_id = excluded.space_id, meta = excluded.meta`,
		[state.spaceId, canonicalize(state.meta as unknown as JsonObject)],
	)
}

type RecordRow = {
	type: string
	id: string
	fields: string
	applied: string | null
	dirty: number
	review: string | null
}

/** Every record the store holds, in type then id order. */
export function readRecords(db: Database): StoredRecord[] {
	return db
		.query<RecordRow, []>(
			"SELECT type, id, fields, applied, dirty, review FROM sync_record ORDER BY type, id",
		)
		.all()
		.map((row) => ({
			type: row.type,
			id: row.id,
			fields: JSON.parse(row.fields) as StoredRecord["fields"],
			applied: row.applied === null ? null : (JSON.parse(row.applied) as JsonObject),
			dirty: row.dirty === 1,
			review: row.review === null ? null : (JSON.parse(row.review) as string[]),
		}))
}

/** Stores each record, replacing the one with its type and id (cli ADR-0095 §3). */
export function writeRecords(db: Database, records: readonly StoredRecord[]): void {
	const statement = db.query(
		`INSERT INTO sync_record (type, id, fields, applied, dirty, review)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6)
		ON CONFLICT (type, id) DO UPDATE SET fields = excluded.fields, applied = excluded.applied,
		dirty = excluded.dirty, review = excluded.review`,
	)
	for (const record of records) {
		statement.run(
			record.type,
			record.id,
			canonicalize(record.fields as unknown as JsonObject),
			record.applied === null ? null : canonicalize(record.applied),
			record.dirty ? 1 : 0,
			record.review === null ? null : canonicalize(record.review),
		)
	}
}
