import type { Database } from "bun:sqlite"

/**
 * Version 9: the join requests this device has sent (cli ADR-0095 §3; root ADR 0010, decision 2). A device that asks
 * to join a space keeps the link's genesis hash and inviter until it accepts or gives up, so the accept can check the
 * space's log against them. The table is new, so no row moves: a ledger that never asked to join has none.
 */
export function schemaV9(db: Database): void {
	db.run(`CREATE TABLE sync_join (
		space_id TEXT PRIMARY KEY NOT NULL,
		invite_id TEXT NOT NULL,
		genesis TEXT NOT NULL,
		inviter TEXT NOT NULL,
		requested_at INTEGER NOT NULL
	) STRICT`)
}
