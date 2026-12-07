import type { Database, SQLQueryBindings } from "bun:sqlite"
import type { Envelope, LogEntry } from "@trajectonomics/sync-core"
import type { Hex, SpaceMeta, SpaceStore, Tombstone } from "../core/index"
import { changeStore } from "./sqlite-changes"
import { historyStore } from "./sqlite-history"
import { appendRows, logStore } from "./sqlite-log"
import { metaOf, noticeText, type SpaceRow, type TombstoneRow, tombstoneOf } from "./sqlite-rows"

/** One space's rows: its meta and tombstone, its log, its changes and history, and its rate buckets. */
export function spaceStore(db: Database, spaceId: Hex): SpaceStore {
	return {
		...metaStore(db, spaceId),
		...logStore(db, spaceId),
		...changeStore(db, spaceId),
		...historyStore(db, spaceId),
	}
}

function metaStore(
	db: Database,
	spaceId: Hex,
): Pick<SpaceStore, "meta" | "tombstone" | "create" | "setGeneration" | "deleteSpace"> {
	return {
		meta: (): SpaceMeta | undefined => {
			const row = db
				.query<SpaceRow, SQLQueryBindings[]>("SELECT * FROM spaces WHERE space_id = ?")
				.get(spaceId)
			return row === null ? undefined : metaOf(row)
		},
		tombstone: (): Tombstone | undefined => {
			const row = db
				.query<TombstoneRow, SQLQueryBindings[]>(
					"SELECT kind, at, notice FROM tombstones WHERE space_id = ?",
				)
				.get(spaceId)
			return row === null ? undefined : tombstoneOf(row)
		},
		create(meta: SpaceMeta, genesis: LogEntry, envelopes: readonly Envelope[]) {
			db.run(
				"INSERT INTO spaces (space_id, generation, seq, bytes, state, created_at) VALUES (?, ?, ?, ?, ?, ?)",
				[
					meta.space_id,
					meta.generation,
					meta.seq,
					meta.bytes,
					JSON.stringify(meta.state),
					meta.created_at,
				],
			)
			appendRows(db, spaceId, genesis, envelopes)
		},
		setGeneration(generation: Hex) {
			db.run("UPDATE spaces SET generation = ? WHERE space_id = ?", [generation, spaceId])
		},
		deleteSpace(tombstone: Tombstone) {
			db.run(
				`INSERT INTO tombstones (space_id, kind, at, notice) VALUES (?, ?, ?, ?)
				ON CONFLICT (space_id) DO UPDATE SET kind = excluded.kind, at = excluded.at, notice = excluded.notice`,
				[spaceId, tombstone.kind, tombstone.at, noticeText(tombstone)],
			)
			for (const table of ["changes", "history", "envelopes", "rate"]) {
				db.run(`DELETE FROM ${table} WHERE space_id = ?`, [spaceId])
			}
			db.run("UPDATE spaces SET bytes = 0 WHERE space_id = ?", [spaceId])
		},
	}
}
