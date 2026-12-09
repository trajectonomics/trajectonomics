import type { Database } from "bun:sqlite"

/**
 * Version 8: the sync tables are keyed by space (cli ADR-0095 §3; ADR-0010, decision 7). The device-wide
 * fields of the sync state move to `sync_device`, which also names the ledger's own space, and each
 * per-space table gains a `space_id` that leads its primary key. `sync_state` keeps one row per space.
 *
 * The step rebuilds every sync table and copies each row into it. A ledger that turned sync on has one
 * `sync_state` row, and its rows take that row's space id, which becomes the ledger's space as a `personal`
 * space. A ledger that never turned sync on has empty sync tables, so the step only creates the new ones.
 * The migration runner runs the step inside its own transaction.
 */

/** The version 7 sync tables this step rebuilds. `sync_state` is first, so its row names the space the rest copy to. */
const TABLES: readonly string[] = [
	"sync_state",
	"sync_record",
	"sync_seq",
	"sync_pending",
	"sync_log",
	"sync_envelope",
]

/** The version 8 layout: `sync_device` for the device, then one row per space in `sync_state`, and the per-space tables keyed by space. */
const SYNC_TABLES = `
CREATE TABLE sync_device (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	meta TEXT NOT NULL
) STRICT;
CREATE TABLE sync_state (
	space_id TEXT PRIMARY KEY NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('personal', 'household', 'summary')),
	meta TEXT NOT NULL
) STRICT;
CREATE TABLE sync_record (
	space_id TEXT NOT NULL,
	type TEXT NOT NULL,
	id TEXT NOT NULL,
	fields TEXT NOT NULL,
	applied TEXT,
	dirty INTEGER NOT NULL DEFAULT 0 CHECK (dirty IN (0, 1)),
	review TEXT,
	PRIMARY KEY (space_id, type, id)
) STRICT;
CREATE TABLE sync_seq (
	space_id TEXT NOT NULL,
	blind_id TEXT NOT NULL,
	seq INTEGER NOT NULL,
	PRIMARY KEY (space_id, blind_id)
) STRICT;
CREATE TABLE sync_pending (
	space_id TEXT NOT NULL,
	seq INTEGER NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('held', 'quarantined', 'waiting')),
	blind_id TEXT NOT NULL,
	author TEXT NOT NULL,
	body TEXT NOT NULL,
	PRIMARY KEY (space_id, seq)
) STRICT;
CREATE TABLE sync_log (
	space_id TEXT NOT NULL,
	n INTEGER NOT NULL,
	entry TEXT NOT NULL,
	envelopes TEXT,
	PRIMARY KEY (space_id, n)
) STRICT;
CREATE TABLE sync_envelope (
	space_id TEXT NOT NULL,
	epoch INTEGER NOT NULL,
	sealed TEXT NOT NULL,
	PRIMARY KEY (space_id, epoch)
) STRICT;
`

/** The version 7 `sync_state` meta fields that are the device's, not a space's (cli ADR-0095 §3). */
const DEVICE_FIELDS: readonly string[] = ["bundleVersion", "clock", "deviceId", "me"]

/** The version 7 `sync_state` meta fields that belong to the space, copied into its `sync_state` row. */
const SPACE_FIELDS: readonly string[] = [
	"cleanSincePush",
	"comparison",
	"firstPull",
	"generation",
	"gone",
	"highestSeq",
	"knownHeads",
	"lastAppliedSeq",
	"log",
	"logState",
	"restore",
	"rev",
	"sync",
]

/** Version 8: the sync tables keyed by space, with every row of a sync-on ledger carried over (cli ADR-0095 §3). */
export function schemaV8(db: Database): void {
	const state = db
		.query<{ space_id: string; meta: string }, []>(
			"SELECT space_id, meta FROM sync_state WHERE id = 1",
		)
		.get()
	// Only a sync write adds these rows, and it adds them with the state row in one transaction. Rows with no
	// state row have no space to belong to, so the step refuses them rather than guess one.
	if (state === null && holdsRows(db, TABLES.slice(1))) {
		throw new Error("sync rows without a sync state row: no space to key them by")
	}
	for (const table of TABLES) db.run(`ALTER TABLE ${table} RENAME TO ${table}_v7`)
	db.run(SYNC_TABLES)
	if (state !== null) copyRows(db, state)
	for (const table of TABLES) db.run(`DROP TABLE ${table}_v7`)
}

/** Whether any of `tables` holds a row. */
function holdsRows(db: Database, tables: readonly string[]): boolean {
	return tables.some(
		(table) => db.query<{ n: number }, []>(`SELECT 1 AS n FROM ${table} LIMIT 1`).get() !== null,
	)
}

/** Copies every version 7 sync row into its version 8 table, under the space of the ledger's one `sync_state` row. */
function copyRows(db: Database, state: { space_id: string; meta: string }): void {
	const meta = JSON.parse(state.meta) as Record<string, unknown>
	const space = state.space_id
	db.run("INSERT INTO sync_device (id, meta) VALUES (1, ?1)", [
		sortedJson({ ...pick(meta, DEVICE_FIELDS), ledgerSpace: space }),
	])
	db.run("INSERT INTO sync_state (space_id, kind, meta) VALUES (?1, 'personal', ?2)", [
		space,
		sortedJson(pick(meta, SPACE_FIELDS)),
	])
	db.run(
		`INSERT INTO sync_record (space_id, type, id, fields, applied, dirty, review)
		SELECT ?1, type, id, fields, applied, dirty, review FROM sync_record_v7 ORDER BY rowid`,
		[space],
	)
	db.run(
		"INSERT INTO sync_seq (space_id, blind_id, seq) SELECT ?1, blind_id, seq FROM sync_seq_v7 ORDER BY rowid",
		[space],
	)
	db.run(
		`INSERT INTO sync_pending (space_id, seq, kind, blind_id, author, body)
		SELECT ?1, seq, kind, blind_id, author, body FROM sync_pending_v7 ORDER BY rowid`,
		[space],
	)
	db.run(
		"INSERT INTO sync_log (space_id, n, entry, envelopes) SELECT ?1, n, entry, envelopes FROM sync_log_v7 ORDER BY rowid",
		[space],
	)
	db.run(
		"INSERT INTO sync_envelope (space_id, epoch, sealed) SELECT ?1, epoch, sealed FROM sync_envelope_v7 ORDER BY rowid",
		[space],
	)
}

/** The fields of `meta` named in `keys` that it holds. */
function pick(meta: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
	return Object.fromEntries(keys.filter((key) => key in meta).map((key) => [key, meta[key]]))
}

/** The object as JSON with its keys in code-unit order, so the stored text reads as the sync state always has (JCS at the top level). */
function sortedJson(value: Record<string, unknown>): string {
	const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
	return JSON.stringify(Object.fromEntries(entries))
}
