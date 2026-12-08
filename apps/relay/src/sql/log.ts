import {
	type Envelope,
	entryHash,
	type LogEntry,
	type LogState,
	toHex,
} from "@trajectonomics/sync-core"
import type { Hex, SpaceStore, StoredEnvelope } from "../core/index"
import type { SqlDb } from "./db"

type EnvelopeRow = {
	readonly n: number
	readonly recipient: string
	readonly epoch: number
	readonly sealed: Uint8Array
}

/** One space's log: its entries and their heads, its envelopes, and the state the log leaves. */
export function logStore(
	db: SqlDb,
	spaceId: Hex,
): Pick<
	SpaceStore,
	"logEntries" | "headN" | "envelopesOf" | "appendLog" | "dropEnvelopes" | "dropLog"
> {
	return {
		logEntries: (afterN, limit) =>
			db
				.all<{ entry: string }>(
					"SELECT entry FROM log WHERE space_id = ? AND n > ? ORDER BY n LIMIT ?",
					[spaceId, afterN, limit],
				)
				.map((row) => JSON.parse(row.entry) as LogEntry),
		headN: (head) =>
			db.get<{ n: number }>("SELECT n FROM log WHERE space_id = ? AND hash = ?", [spaceId, head])
				?.n,
		envelopesOf: (recipient, fromN, toN): StoredEnvelope[] =>
			db
				.all<EnvelopeRow>(
					`SELECT n, recipient, epoch, sealed FROM envelopes
					WHERE space_id = ? AND recipient = ? AND n BETWEEN ? AND ? ORDER BY n, epoch`,
					[spaceId, recipient, fromN, toN],
				)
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
	db: SqlDb,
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
