import type { Hex, SpaceStore, StoredChange } from "../core/index"
import type { SqlDb } from "./db"
import { CHANGE_COLUMNS, causeText, type HistoryRow, historyOf } from "./rows"

/** One space's history: the replaced changes, read in order, and pruned past the history window. */
export function historyStore(db: SqlDb, spaceId: Hex): Pick<SpaceStore, "history" | "prune"> {
	return {
		history: (since, cursor, limit) =>
			db
				.all<HistoryRow>(
					`SELECT history_id, replaced_at, ${CHANGE_COLUMNS} FROM history
					WHERE space_id = ? AND replaced_at > ? AND history_id > ? ORDER BY history_id LIMIT ?`,
					[spaceId, since, cursor, limit],
				)
				.map(historyOf),
		prune({ historyBefore, rateBeforeMinute }) {
			const freed = db.get<{ bytes: number }>(
				"SELECT COALESCE(SUM(length(ciphertext)), 0) AS bytes FROM history WHERE space_id = ? AND replaced_at < ?",
				[spaceId, historyBefore],
			)
			db.run("DELETE FROM history WHERE space_id = ? AND replaced_at < ?", [spaceId, historyBefore])
			db.run("UPDATE spaces SET bytes = bytes - ? WHERE space_id = ?", [freed?.bytes ?? 0, spaceId])
			db.run("DELETE FROM rate WHERE space_id = ? AND minute < ?", [spaceId, rateBeforeMinute])
		},
	}
}

/** Moves a replaced change to history, stamped with the time it was replaced. */
export function moveToHistory(db: SqlDb, spaceId: Hex, old: StoredChange, now: number): void {
	db.run(
		`INSERT INTO history (space_id, blind_id, seq, epoch, author, log_head, ciphertext, signature, cause, received_at, replaced_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		[
			spaceId,
			old.blind_id,
			old.seq,
			old.epoch,
			old.author,
			old.log_head,
			old.ciphertext,
			old.signature,
			causeText(old.cause),
			old.received_at,
			now,
		],
	)
}
