import type { Database } from "bun:sqlite"
import { canonicalize, type JsonObject } from "@trajectonomics/sync-core"

// Typed access to the sync state (cli ADR-0095 §3, schema steps 7 and 8). The fields of the device live once, in
// `sync_device`. Each space has one `sync_state` row. The records and the per-space lists are in their own modules.

/** The kinds of space a device syncs (ADR-0010, decisions 6 to 8). */
export type SpaceKind = "personal" | "household" | "summary"

/**
 * The fields of the sync state that belong to the device, once for every space (cli ADR-0095 §3). `logState`, `sync` and
 * `restore` are per space and hold the sync engine's own types as JSON; the driver casts them back, so the Store never
 * imports the engine.
 */
export type DeviceMeta = {
	/** The device's newest clock: each space's engine starts from it, and a write keeps the greatest it has seen. */
	clock: string
	me: string
	deviceId: string | null
	/** The newest key bundle version the device has verified. */
	bundleVersion: number | null
	/** The space whose records map to the ledger's rows (ADR-0010, decision 7). */
	ledgerSpace: string
}

/** The fields of the sync state that belong to one space: its cursor, its log, its comparison and its restore. */
export type SpaceMeta = {
	/** The save this state is: each write counts up from the rev it loaded, so a write from an older rev is stale (ADR-0095 §5). */
	rev: number
	generation: string | null
	highestSeq: number
	log: { n: number; head: string }
	firstPull: boolean
	/** True once the owner's deletion notice has ended the space. Absent in a row saved before it existed. */
	deleted?: boolean
	/** True once a pull or push has told the person the owner deleted this space. Absent in an older row: false then. */
	deletedTold: boolean
	lastAppliedSeq: number
	cleanSincePush: boolean
	comparison: JsonObject | null
	gone: JsonObject | null
	knownHeads: string[]
	logState: JsonObject
	sync: JsonObject[]
	restore: string[] | null
	/** The origin of each record's last applied change, keyed by its record key. Absent in a row saved before it existed. */
	origins?: Readonly<Record<string, { readonly author: string; readonly headN: number }>>
	/** The re-signs owed on this space, written before their entry is posted (cli ADR-0095 §10). Absent in a row saved before it existed. */
	resign?: readonly ResignOwed[]
}

/** A re-sign this device owes for one log entry: its number, and the relay `seq` cutoff it vouches up to. */
export type ResignOwed = { readonly n: number; readonly cutoff: number }

/** One space's `sync_state` row. */
export type SpaceState = { spaceId: string; kind: SpaceKind; meta: SpaceMeta }

/** Whether this ledger has been turned on for sync: its `sync_device` row exists. */
export function syncEnabled(db: Database): boolean {
	return db.query("SELECT 1 FROM sync_device WHERE id = 1").get() !== null
}

/** The device's fields, or null when sync is not turned on for this ledger. */
export function readDevice(db: Database): DeviceMeta | null {
	const row = db.query<{ meta: string }, []>("SELECT meta FROM sync_device WHERE id = 1").get()
	return row === null ? null : (JSON.parse(row.meta) as DeviceMeta)
}

export function writeDevice(db: Database, meta: DeviceMeta): void {
	db.run(
		`INSERT INTO sync_device (id, meta) VALUES (1, ?1)
		ON CONFLICT (id) DO UPDATE SET meta = excluded.meta`,
		[canonicalize(meta as unknown as JsonObject)],
	)
}

/** The ids of every space this device holds a sync state for, in id order. */
export function listSpaces(db: Database): string[] {
	return db
		.query<{ space_id: string }, []>("SELECT space_id FROM sync_state ORDER BY space_id")
		.all()
		.map((row) => row.space_id)
}

/** One space's sync state, or null when the device holds none for it. */
export function readSpace(db: Database, spaceId: string): SpaceState | null {
	const row = db
		.query<{ kind: SpaceKind; meta: string }, [string]>(
			"SELECT kind, meta FROM sync_state WHERE space_id = ?1",
		)
		.get(spaceId)
	if (row === null) return null
	const meta = JSON.parse(row.meta) as Omit<SpaceMeta, "rev" | "deletedTold"> & {
		readonly rev?: number
		readonly deletedTold?: boolean
	}
	return {
		spaceId,
		kind: row.kind,
		meta: { ...meta, rev: meta.rev ?? 0, deletedTold: meta.deletedTold ?? false },
	}
}

/** The rev of a space's stored sync state, or 0 when none is stored: a write checks it inside its transaction. */
export function storedRev(db: Database, spaceId: string): number {
	return readSpace(db, spaceId)?.meta.rev ?? 0
}

/** The spaces whose owner's deletion no pull or push has told the person about yet, in id order. */
export function untoldDeletedSpaces(db: Database): string[] {
	return listSpaces(db).filter((spaceId) => {
		const meta = readSpace(db, spaceId)?.meta
		return meta?.deleted === true && meta.deletedTold !== true
	})
}

/**
 * Marks the given spaces as told about their owner's deletion. It runs inside the caller's write transaction, and
 * a later persist keeps the flag from the row it re-reads there, so no rev counts up for this alone.
 */
export function markDeletedTold(db: Database, spaceIds: readonly string[]): void {
	for (const spaceId of spaceIds) {
		const row = readSpace(db, spaceId)
		if (row !== null) writeSpace(db, { ...row, meta: { ...row.meta, deletedTold: true } })
	}
}

export function writeSpace(db: Database, state: SpaceState): void {
	db.run(
		`INSERT INTO sync_state (space_id, kind, meta) VALUES (?1, ?2, ?3)
		ON CONFLICT (space_id) DO UPDATE SET kind = excluded.kind, meta = excluded.meta`,
		[state.spaceId, state.kind, canonicalize(state.meta as unknown as JsonObject)],
	)
}
