import type { Database } from "bun:sqlite"
import { listJoins } from "../store/joins"
import { readDevice, readSpace } from "../store/tables"
import { readRecords } from "../store/tables-records"
import { isGone } from "./record-values"

/**
 * The ledger's own space, the one whose records map to the ledger's rows (ADR-0010, decision 7), or null before sync
 * is turned on. `sync_device` names it, once for the device.
 */
export function ledgerSpaceOf(db: Database): string | null {
	return readDevice(db)?.ledgerSpace ?? null
}

/** The personal space: the one kind `personal` sync state this device holds (ADR-0095 §2), or null before sync is on. */
export function personalSpaceOf(db: Database): string | null {
	return (
		db
			.query<{ space_id: string }, []>(
				"SELECT space_id FROM sync_state WHERE kind = 'personal' ORDER BY space_id LIMIT 1",
			)
			.get()?.space_id ?? null
	)
}

/** The spaces the personal space's `sync.joined` records name, which this account confirmed (ADR-0010, decision 6). */
export function joinedSpaceIds(db: Database): string[] {
	const personal = personalSpaceOf(db)
	if (personal === null) return []
	return readRecords(db, personal)
		.filter((record) => record.type === "sync.joined" && !isGone(record))
		.map((record) => record.id)
}

/** Every space the device knows of from its records: the joined ones and the ones it asked to join (ADR-0010, decision 6). */
export function namedSpaceIds(db: Database): string[] {
	const ids = new Set([...joinedSpaceIds(db), ...listJoins(db).map((join) => join.spaceId)])
	return [...ids].sort()
}

/**
 * The spaces a sync run works through, one after another (cli ADR-0095 §3; ADR-0010, decision 6): the personal space
 * first, then every space its `sync.joined` records name and every space this device asked to join. A named space
 * joins the list once this device holds its state, which it takes only after its log checks out (`startPendingSpaces`).
 */
export function spacesToSync(db: Database): string[] {
	const personal = personalSpaceOf(db)
	if (personal === null) return []
	const others = namedSpaceIds(db).filter((id) => id !== personal)
	return [personal, ...others].filter((id) => readSpace(db, id) !== null)
}
