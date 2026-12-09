import type { Database } from "bun:sqlite"
import { readDevice, readSpace, writeDevice, writeSpace } from "../store/tables"

/** The sync tables keyed by space, whose rows for a departed space go with it (cli ADR-0095 §11). */
const SPACE_TABLES: readonly string[] = [
	"sync_state",
	"sync_record",
	"sync_seq",
	"sync_pending",
	"sync_log",
	"sync_envelope",
	"sync_join",
]

/**
 * Moves the ledger home (ADR-0010, decision 7; cli ADR-0095 §11), in one transaction: every non-`sync.*` record of
 * `from` replaces the copy `to` holds, with its fields, applied values and review codes, marked dirty so the next push
 * sends it to the personal space; `sync.*` records never move. The personal cursor starts over and its pending changes
 * go with it, and `sync_device` names `to` as the ledger's space last.
 */
export function moveLedgerHome(db: Database, from: string, to: string): void {
	db.transaction(() => {
		db.run(
			`INSERT INTO sync_record (space_id, type, id, fields, applied, dirty, review)
			SELECT ?1, type, id, fields, applied, 1, review FROM sync_record
			WHERE space_id = ?2 AND type NOT LIKE 'sync.%'
			ON CONFLICT (space_id, type, id) DO UPDATE SET fields = excluded.fields,
				applied = excluded.applied, dirty = 1, review = excluded.review`,
			[to, from],
		)
		db.run("DELETE FROM sync_pending WHERE space_id = ?1", [to])
		const target = readSpace(db, to)
		if (target === null) throw new Error("moveLedgerHome: the new ledger space holds no sync state")
		writeSpace(db, { ...target, meta: { ...target.meta, highestSeq: 0, firstPull: true } })
		const device = readDevice(db)
		if (device === null) throw new Error("moveLedgerHome: sync is not turned on for this ledger")
		writeDevice(db, { ...device, ledgerSpace: to })
	})()
}

/** Drops every row of one space from the sync tables, in one transaction (cli ADR-0095 §11). */
export function dropSpaceRows(db: Database, spaceId: string): void {
	db.transaction(() => {
		for (const table of SPACE_TABLES) {
			db.run(`DELETE FROM ${table} WHERE space_id = ?1`, [spaceId])
		}
	})()
}
