import type { Database, SQLQueryBindings } from "bun:sqlite"
import {
	type Envelope,
	entryHash,
	type LogEntry,
	type LogState,
	toHex,
} from "@trajectonomics/sync-core"
import type { Hex, SpaceStore, StoredEnvelope } from "../core/index"

type EnvelopeRow = {
	readonly n: number
	readonly recipient: string
	readonly epoch: number
	readonly sealed: Uint8Array
}

/** One space's log: its entries and their heads, its envelopes, and the state the log leaves. */
export function logStore(
	db: Database,
	spaceId: Hex,
): Pick<
	SpaceStore,
	"logEntries" | "headN" | "envelopesOf" | "appendLog" | "dropEnvelopes" | "dropLog"
> {
	return {
		logEntries: (afterN, limit) =>
			db
				.query<{ entry: string }, SQLQueryBindings[]>(
					"SELECT entry FROM log WHERE space_id = ? AND n > ? ORDER BY n LIMIT ?",
				)
				.all(spaceId, afterN, limit)
				.map((row) => JSON.parse(row.entry) as LogEntry),
		headN: (head) =>
			db
				.query<{ n: number }, SQLQueryBindings[]>(
					"SELECT n FROM log WHERE space_id = ? AND hash = ?",
				)
				.get(spaceId, head)?.n,
		envelopesOf: (recipient, fromN, toN): StoredEnvelope[] =>
			db
				.query<EnvelopeRow, SQLQueryBindings[]>(
					`SELECT n, recipient, epoch, sealed FROM envelopes
					WHERE space_id = ? AND recipient = ? AND n BETWEEN ? AND ? ORDER BY n, epoch`,
				)
				.all(spaceId, recipient, fromN, toN)
				.map((row) => ({ ...row, sealed: new Uint8Array(row.sealed) })),
		appendLog(entry: LogEntry, envelopes: readonly Envelope[], state: LogState) {
			appendRows(db, spaceId, entry, envelopes)
			db.run("UPDATE spaces SET state = ? WHERE space_id = ?", [JSON.stringify(state), spaceId])
		},
		dropEnvelopes(recipient) {
			db.run("DELETE FROM envelopes WHERE space_id = ? AND recipient = ?", [spaceId, recipient])
		},
		dropLog() {
			db.run("DELETE FROM log WHERE space_id = ?", [spaceId])
			db.run("DELETE FROM envelopes WHERE space_id = ?", [spaceId])
			db.run("UPDATE tombstones SET notice = NULL WHERE space_id = ? AND kind = 'deleted'", [
				spaceId,
			])
		},
	}
}

/** Adds an entry with its head (the hash, unique per space) and its envelopes. */
export function appendRows(
	db: Database,
	spaceId: Hex,
	entry: LogEntry,
	envelopes: readonly Envelope[],
): void {
	db.run("INSERT INTO log (space_id, n, hash, entry) VALUES (?, ?, ?, ?)", [
		spaceId,
		entry.n,
		toHex(entryHash(entry)),
		JSON.stringify(entry),
	])
	for (const envelope of envelopes) {
		db.run("INSERT INTO envelopes (space_id, n, recipient, epoch, sealed) VALUES (?, ?, ?, ?, ?)", [
			spaceId,
			entry.n,
			envelope.recipient,
			envelope.epoch,
			envelope.sealed,
		])
	}
}
