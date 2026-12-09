import type { Database } from "bun:sqlite"
import { type ResignOwed, readSpace, writeSpace } from "./tables"

/**
 * The re-signs a space owes (cli ADR-0095 §10): a local list in the space's `sync_state` meta, written before the
 * membership entry that owes them is posted, and dropped when the re-sign is done or the post never landed. Each
 * change is its own transaction over that one row, and none counts up the row's `rev`, so an engine save made from
 * an older rev still carries the list (see `spaceMetaOf`).
 */

/** The re-signs owed on a space, in entry order; none when the space is absent or its row predates the list. */
export function readResignOwed(db: Database, spaceId: string): ResignOwed[] {
	const owed = readSpace(db, spaceId)?.meta.resign ?? []
	return [...owed].sort((a, b) => a.n - b.n)
}

/** Records a re-sign owed for entry `item.n`, unless that entry already owes one. */
export function addResignOwed(db: Database, spaceId: string, item: ResignOwed): void {
	update(db, spaceId, (owed) =>
		owed.some((held) => held.n === item.n) ? owed : [...owed, item].sort((a, b) => a.n - b.n),
	)
}

/** Forgets the re-sign owed for entry `n`: its re-sign is done, or its post never landed. */
export function dropResignOwed(db: Database, spaceId: string, n: number): void {
	update(db, spaceId, (owed) => owed.filter((held) => held.n !== n))
}

function update(
	db: Database,
	spaceId: string,
	next: (owed: readonly ResignOwed[]) => readonly ResignOwed[],
): void {
	db.transaction(() => {
		const row = readSpace(db, spaceId)
		if (row === null) return
		const owed = next(row.meta.resign ?? [])
		writeSpace(db, { spaceId, kind: row.kind, meta: { ...row.meta, resign: [...owed] } })
	})()
}
