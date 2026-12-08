import type { LogEntry } from "@trajectonomics/sync-core"
import { allEntries, type Storage } from "../core/index"
import type { SqlDb } from "../sql/db"
import { createSqlStorage } from "../sql/storage"
import { EPOCH, nextClock, writeState } from "./object-state"
import { queueRole } from "./outbox"

/** A restore marker as a guard holds it: the generation the restored data now has. */
export type RestoreMarker = { readonly generation: string }

/**
 * Finishes a space's restore inside the caller's transaction (relay ADR 0002, decision 10): the space takes the
 * marker's generation and the guard's epoch, the membership clock is raised, and the outbox carries the current
 * role of every member and `null` for every former member the log names. Nothing else changes.
 */
export function finishSpaceRestore(
	db: SqlDb,
	storage: Storage,
	spaceId: string,
	marker: RestoreMarker,
	epoch: number,
	now: number,
): void {
	const space = storage.space(spaceId)
	space.setGeneration(marker.generation)
	writeState(db, EPOCH, epoch)
	const clock = nextClock(db)
	const meta = space.meta()
	if (meta === undefined) return
	const current = new Map(meta.state.members.map((member) => [member.account_id, member.role]))
	for (const [accountId, role] of current) queueRole(db, accountId, role, clock, now)
	for (const accountId of accountsNamedIn(allEntries(space))) {
		if (!current.has(accountId)) queueRole(db, accountId, null, clock, now)
	}
}

/**
 * Finishes an account's restore inside the caller's transaction: the account takes the marker's generation, and it
 * holds its keys when it has a bundle (relay ADR 0002, decision 10). Its space list is left as it is.
 */
export function finishAccountRestore(db: SqlDb, accountId: string, marker: RestoreMarker): void {
	createSqlStorage(db).account(accountId).restored(marker.generation)
}

/** Every account a log names, as an author or as the `account_id` of an entry: the former members among them. */
export function accountsNamedIn(entries: readonly LogEntry[]): string[] {
	const names = new Set<string>()
	for (const entry of entries) {
		names.add(entry.author)
		const named = entry.body["account_id"]
		if (typeof named === "string") names.add(named)
	}
	return [...names]
}
