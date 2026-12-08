import type { Database } from "bun:sqlite"

/** The six sync tables of schema step 7 (ADR-0095 §3). */
const SYNC_TABLES: readonly string[] = [
	"sync_state",
	"sync_record",
	"sync_seq",
	"sync_pending",
	"sync_log",
	"sync_envelope",
]

/** Every row of every sync table, in rowid order: a run that writes no sync state leaves these equal. */
export function syncRowsOf(db: Database): Record<string, unknown[]> {
	return Object.fromEntries(
		SYNC_TABLES.map((table) => [table, db.query(`SELECT * FROM ${table} ORDER BY rowid`).all()]),
	)
}
