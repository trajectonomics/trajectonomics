import type { Database } from "bun:sqlite"

/**
 * Version 7: `tx.deleted_at` tombstones a transaction a synced device deleted (cli ADR-0095 §7),
 * and the sync tables hold the state a pull and a push need beside the ledger's own rows, so one
 * SQLite transaction applies a pull and moves the cursor (cli ADR-0095 §3). The column is added in
 * place, so no existing row is rewritten: a transaction saved before this step is live (NULL). The
 * sync tables start empty, so a ledger that has never been synced holds no sync state.
 */
const SYNC_TABLES = `
CREATE TABLE sync_state (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	space_id TEXT NOT NULL,
	meta TEXT NOT NULL
) STRICT;
CREATE TABLE sync_record (
	type TEXT NOT NULL,
	id TEXT NOT NULL,
	fields TEXT NOT NULL,
	applied TEXT,
	dirty INTEGER NOT NULL DEFAULT 0 CHECK (dirty IN (0, 1)),
	review TEXT,
	PRIMARY KEY (type, id)
) STRICT;
CREATE TABLE sync_seq (
	blind_id TEXT PRIMARY KEY NOT NULL,
	seq INTEGER NOT NULL
) STRICT;
CREATE TABLE sync_pending (
	seq INTEGER PRIMARY KEY,
	kind TEXT NOT NULL CHECK (kind IN ('held', 'quarantined', 'waiting')),
	blind_id TEXT NOT NULL,
	author TEXT NOT NULL,
	body TEXT NOT NULL
) STRICT;
CREATE TABLE sync_log (
	n INTEGER PRIMARY KEY,
	entry TEXT NOT NULL,
	envelopes TEXT
) STRICT;
CREATE TABLE sync_envelope (
	epoch INTEGER PRIMARY KEY,
	sealed TEXT NOT NULL
) STRICT;
`

/** Version 7: the transaction tombstone and the sync tables (cli ADR-0095). */
export function schemaV7(db: Database): void {
	db.run("ALTER TABLE tx ADD COLUMN deleted_at TEXT")
	db.run(SYNC_TABLES)
}
