import type { Storage } from "../core/index"
import type { SqlDb } from "../sql/db"
import { nextClock } from "./object-state"
import { queueRole } from "./outbox"

/**
 * Deletes a lapsed space inside the caller's transaction (relay ADR 0002, decision 8): its data and its log go, and every
 * member is taken off the list through the outbox. Returns `false` when there is no space, or it is deleted already.
 */
export function deleteLapsed(db: SqlDb, storage: Storage, spaceId: string, now: number): boolean {
	const store = storage.space(spaceId)
	const meta = store.meta()
	if (meta === undefined || store.tombstone() !== undefined) return false
	store.deleteSpace({ kind: "lapsed", at: now })
	store.dropLog()
	for (const member of meta.state.members) {
		queueRole(db, member.account_id, null, nextClock(db), now)
	}
	return true
}
