import type { Database } from "bun:sqlite"
import { PERSONAL_ENTITY_ID } from "../../store/ids"

// The sync tables that hold a list, kept per space: the relay's seqs, the held and waiting changes, the membership log
// and the sealed envelopes (cli ADR-0095 §3).

/** The relay's current `seq` for each blind id this device has seen in a space. */
export function readSeqs(db: Database, spaceId: string): Map<string, number> {
	const rows = db
		.query<{ blind_id: string; seq: number }, [string]>(
			"SELECT blind_id, seq FROM sync_seq WHERE space_id = ?1 ORDER BY blind_id",
		)
		.all(spaceId)
	return new Map(rows.map((row) => [row.blind_id, row.seq]))
}

/** Sets the `seq` of each blind id given in a space; the others keep theirs. */
export function writeSeqs(db: Database, spaceId: string, seqs: ReadonlyMap<string, number>): void {
	const statement = db.query(
		`INSERT INTO sync_seq (space_id, blind_id, seq) VALUES (?1, ?2, ?3)
		ON CONFLICT (space_id, blind_id) DO UPDATE SET seq = excluded.seq`,
	)
	for (const [blindId, seq] of seqs) statement.run(spaceId, blindId, seq)
}

/** Forgets every relay `seq` a space holds, before its current ones are written again. */
export function clearSeqs(db: Database, spaceId: string): void {
	db.run("DELETE FROM sync_seq WHERE space_id = ?1", [spaceId])
}

export type PendingKind = "held" | "quarantined" | "waiting"

/** A change held, quarantined or waiting for a later decision (cli ADR-0095 §8). */
export type PendingChange = {
	seq: number
	kind: PendingKind
	blindId: string
	author: string
	body: string
}

type PendingRow = Omit<PendingChange, "blindId"> & { blind_id: string }

/** The held, quarantined and waiting changes of a space, by `seq`. */
export function readPending(db: Database, spaceId: string): PendingChange[] {
	return db
		.query<PendingRow, [string]>(
			"SELECT seq, kind, blind_id, author, body FROM sync_pending WHERE space_id = ?1 ORDER BY seq",
		)
		.all(spaceId)
		.map((row) => ({
			seq: row.seq,
			kind: row.kind,
			blindId: row.blind_id,
			author: row.author,
			body: row.body,
		}))
}

/** Replaces every held, quarantined and waiting change of a space with `changes`. */
export function writePending(
	db: Database,
	spaceId: string,
	changes: readonly PendingChange[],
): void {
	db.run("DELETE FROM sync_pending WHERE space_id = ?1", [spaceId])
	const statement = db.query(
		"INSERT INTO sync_pending (space_id, seq, kind, blind_id, author, body) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
	)
	for (const change of changes) {
		statement.run(spaceId, change.seq, change.kind, change.blindId, change.author, change.body)
	}
}

/** One membership log entry a space holds, and the envelopes of the entries this device wrote. */
export type LogRow = { n: number; entry: string; envelopes: string | null }

/** A space's membership log entries this device holds, in order. */
export function readLog(db: Database, spaceId: string): LogRow[] {
	return db
		.query<LogRow, [string]>(
			"SELECT n, entry, envelopes FROM sync_log WHERE space_id = ?1 ORDER BY n",
		)
		.all(spaceId)
}

export function appendLog(db: Database, spaceId: string, row: LogRow): void {
	db.run("INSERT INTO sync_log (space_id, n, entry, envelopes) VALUES (?1, ?2, ?3, ?4)", [
		spaceId,
		row.n,
		row.entry,
		row.envelopes,
	])
}

/** This account's sealed envelope for each epoch of a space, by epoch. */
export function readEnvelopes(db: Database, spaceId: string): Map<number, string> {
	const rows = db
		.query<{ epoch: number; sealed: string }, [string]>(
			"SELECT epoch, sealed FROM sync_envelope WHERE space_id = ?1 ORDER BY epoch",
		)
		.all(spaceId)
	return new Map(rows.map((row) => [row.epoch, row.sealed]))
}

export function writeEnvelope(db: Database, spaceId: string, epoch: number, sealed: string): void {
	db.run(
		`INSERT INTO sync_envelope (space_id, epoch, sealed) VALUES (?1, ?2, ?3)
		ON CONFLICT (space_id, epoch) DO UPDATE SET sealed = excluded.sealed`,
		[spaceId, epoch, sealed],
	)
}

/**
 * True when the ledger holds no row but the seeded personal entity: a ledger a first pull may fill
 * (cli ADR-0095 §3 and §6). Any tombstone counts as a row.
 */
export function ledgerIsEmpty(db: Database): boolean {
	const row = db
		.query<{ rows: number }, [string]>(
			`SELECT (SELECT count(*) FROM entity WHERE id <> ?1) + (SELECT count(*) FROM account)
			+ (SELECT count(*) FROM tx) + (SELECT count(*) FROM scenario) AS rows`,
		)
		.get(PERSONAL_ENTITY_ID)
	return row?.rows === 0
}
