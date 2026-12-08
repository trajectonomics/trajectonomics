import type { Role } from "@trajectonomics/sync-core"
import type { AccountStore } from "../core/index"
import type { SqlDb } from "../sql/db"
import { isNewerStamp, type Stamp } from "./stamp"

export type MembershipOutcome = "applied" | "stale" | "ignored"

/**
 * Applies one membership delivery to an account's space list, only when its stamp is newer than the one held
 * (relay ADR 0002, decision 6). A `null` for a space the account neither lists nor holds a stamp for stores nothing.
 */
export function applyMembership(
	db: SqlDb,
	store: AccountStore,
	spaceId: string,
	role: Role | null,
	incoming: Stamp,
): MembershipOutcome {
	const stored = readStamp(db, spaceId)
	const listed = store.spaces().some((entry) => entry.space_id === spaceId)
	if (role === null && stored === undefined && !listed) return "ignored"
	if (!isNewerStamp(stored, incoming)) return "stale"
	store.setMembership(spaceId, role)
	writeStamp(db, spaceId, incoming)
	return "applied"
}

/** How many spaces the account owns, as its list shows them. A create is refused past the cap by this count. */
export function ownedCount(store: AccountStore): number {
	return store.spaces().filter((entry) => entry.role === "owner").length
}

function readStamp(db: SqlDb, spaceId: string): Stamp | undefined {
	const row = db.get<Stamp>("SELECT epoch, clock FROM membership_stamps WHERE space_id = ?", [
		spaceId,
	])
	return row === undefined ? undefined : { epoch: row.epoch, clock: row.clock }
}

function writeStamp(db: SqlDb, spaceId: string, stamp: Stamp): void {
	db.run(
		`INSERT INTO membership_stamps (space_id, epoch, clock) VALUES (?, ?, ?)
		 ON CONFLICT(space_id) DO UPDATE SET epoch = excluded.epoch, clock = excluded.clock`,
		[spaceId, stamp.epoch, stamp.clock],
	)
}
