import type { Database } from "bun:sqlite"
import { readDevice } from "../store/tables"

/**
 * The ledger's own space, the one whose records map to the ledger's rows (ADR-0010, decision 7), or null before sync
 * is turned on. `sync_device` names it, once for the device.
 */
export function ledgerSpaceOf(db: Database): string | null {
	return readDevice(db)?.ledgerSpace ?? null
}

/**
 * The spaces a sync run works through, one after another (cli ADR-0095 §3). This PR syncs the ledger's own space and no
 * other: a household or summary space is a later PR's, so the list holds one id.
 */
export function spacesToSync(db: Database): string[] {
	const ledger = ledgerSpaceOf(db)
	return ledger === null ? [] : [ledger]
}
