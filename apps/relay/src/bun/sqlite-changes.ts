import type { Database, SQLQueryBindings } from "bun:sqlite"
import type { Hex, SpaceStore, StoredChange } from "../core/index"
import { moveToHistory } from "./sqlite-history"
import { CHANGE_COLUMNS, type ChangeRow, causeText, changeOf } from "./sqlite-rows"

/** One space's current changes, and its per-author rate buckets. */
export function changeStore(
	db: Database,
	spaceId: Hex,
): Pick<SpaceStore, "current" | "changesAfter" | "writeChanges" | "rateBuckets" | "addRate"> {
	return {
		current: (blindId) => currentOf(db, spaceId, blindId),
		changesAfter: (cursor, limit) =>
			db
				.query<ChangeRow, SQLQueryBindings[]>(
					`SELECT ${CHANGE_COLUMNS} FROM changes WHERE space_id = ? AND seq > ? ORDER BY seq LIMIT ?`,
				)
				.all(spaceId, cursor, limit)
				.map(changeOf),
		writeChanges(changes, now) {
			for (const change of changes) {
				const old = currentOf(db, spaceId, change.blind_id)
				if (old !== undefined) moveToHistory(db, spaceId, old, now)
				putCurrent(db, spaceId, change)
			}
			const last = changes.at(-1)
			if (last === undefined) return
			const added = changes.reduce((sum, change) => sum + change.ciphertext.length, 0)
			db.run("UPDATE spaces SET seq = ?, bytes = bytes + ? WHERE space_id = ?", [
				last.seq,
				added,
				spaceId,
			])
		},
		rateBuckets: (author, fromMinute) =>
			db
				.query<{ minute: number; count: number }, SQLQueryBindings[]>(
					"SELECT minute, count FROM rate WHERE space_id = ? AND author = ? AND minute >= ? ORDER BY minute",
				)
				.all(spaceId, author, fromMinute),
		addRate(author, minute, count) {
			db.run(
				`INSERT INTO rate (space_id, author, minute, count) VALUES (?, ?, ?, ?)
				ON CONFLICT (space_id, author, minute) DO UPDATE SET count = count + excluded.count`,
				[spaceId, author, minute, count],
			)
		},
	}
}

export function currentOf(db: Database, spaceId: Hex, blindId: string): StoredChange | undefined {
	const row = db
		.query<ChangeRow, SQLQueryBindings[]>(
			`SELECT ${CHANGE_COLUMNS} FROM changes WHERE space_id = ? AND blind_id = ?`,
		)
		.get(spaceId, blindId)
	return row === null ? undefined : changeOf(row)
}

function putCurrent(db: Database, spaceId: Hex, change: StoredChange): void {
	db.run(
		`INSERT INTO changes (space_id, blind_id, seq, epoch, author, log_head, ciphertext, signature, cause, received_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (space_id, blind_id) DO UPDATE SET seq = excluded.seq, epoch = excluded.epoch,
			author = excluded.author, log_head = excluded.log_head, ciphertext = excluded.ciphertext,
			signature = excluded.signature, cause = excluded.cause, received_at = excluded.received_at`,
		[
			spaceId,
			change.blind_id,
			change.seq,
			change.epoch,
			change.author,
			change.log_head,
			change.ciphertext,
			change.signature,
			causeText(change.cause),
			change.received_at,
		],
	)
}
