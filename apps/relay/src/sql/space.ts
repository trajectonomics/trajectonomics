import type { Envelope, LogEntry } from "@trajectonomics/sync-core"
import type { Hex, SpaceMeta, SpaceStore, Tombstone } from "../core/index"
import { changeStore } from "./changes"
import type { SqlDb } from "./db"
import { historyStore } from "./history"
import { inviteStore } from "./invites"
import { appendRows, logStore } from "./log"
import { metaOf, noticeText, type SpaceRow, type TombstoneRow, tombstoneOf } from "./rows"

/** One space's rows: its meta and tombstone, its log, its changes and history, its rate buckets, and its invites. */
export function spaceStore(db: SqlDb, spaceId: Hex): SpaceStore {
	return {
		...metaStore(db, spaceId),
		...logStore(db, spaceId),
		...changeStore(db, spaceId),
		...historyStore(db, spaceId),
		...inviteStore(db, spaceId),
	}
}

function metaStore(
	db: SqlDb,
	spaceId: Hex,
): Pick<SpaceStore, "meta" | "tombstone" | "create" | "setGeneration" | "deleteSpace"> {
	return {
		meta: (): SpaceMeta | undefined => {
			const row = db.get<SpaceRow>("SELECT * FROM spaces WHERE space_id = ?", [spaceId])
			return row === undefined ? undefined : metaOf(row)
		},
		tombstone: (): Tombstone | undefined => {
			const row = db.get<TombstoneRow>(
				"SELECT kind, at, notice FROM tombstones WHERE space_id = ?",
				[spaceId],
			)
			return row === undefined ? undefined : tombstoneOf(row)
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
			for (const table of ["changes", "history", "envelopes", "rate", "invites"]) {
				db.run(`DELETE FROM ${table} WHERE space_id = ?`, [spaceId])
			}
			db.run("UPDATE spaces SET bytes = 0 WHERE space_id = ?", [spaceId])
		},
	}
}
