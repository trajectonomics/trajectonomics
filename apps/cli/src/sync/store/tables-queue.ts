import type { Database } from "bun:sqlite"
import { PERSONAL_ENTITY_ID } from "../../store/ids"

// The sync tables that hold a list: the relay's seqs, the held and waiting changes, the membership
// log and the sealed envelopes (cli ADR-0095 §3).

/** The relay's current `seq` for each blind id this device has seen. */
export function readSeqs(db: Database): Map<string, number> {
	const rows = db
		.query<{ blind_id: string; seq: number }, []>(
			"SELECT blind_id, seq FROM sync_seq ORDER BY blind_id",
		)
		.all()
	return new Map(rows.map((row) => [row.blind_id, row.seq]))
}

/** Sets the `seq` of each blind id given; the others keep theirs. */
export function writeSeqs(db: Database, seqs: ReadonlyMap<string, number>): void {
	const statement = db.query(
		`INSERT INTO sync_seq (blind_id, seq) VALUES (?1, ?2)
		ON CONFLICT (blind_id) DO UPDATE SET seq = excluded.seq`,
	)
	for (const [blindId, seq] of seqs) statement.run(blindId, seq)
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

export function readPending(db: Database): PendingChange[] {
	return db
		.query<PendingRow, []>(
			"SELECT seq, kind, blind_id, author, body FROM sync_pending ORDER BY seq",
		)
		.all()
		.map((row) => ({
			seq: row.seq,
			kind: row.kind,
			blindId: row.blind_id,
			author: row.author,
			body: row.body,
		}))
}

/** Replaces every held, quarantined and waiting change with `changes`. */
export function writePending(db: Database, changes: readonly PendingChange[]): void {
	db.run("DELETE FROM sync_pending")
	const statement = db.query(
		"INSERT INTO sync_pending (seq, kind, blind_id, author, body) VALUES (?1, ?2, ?3, ?4, ?5)",
	)
	for (const change of changes) {
		statement.run(change.seq, change.kind, change.blindId, change.author, change.body)
	}
}

/** One membership log entry this device holds, and the envelopes of the entries it wrote. */
export type LogRow = { n: number; entry: string; envelopes: string | null }

export function readLog(db: Database): LogRow[] {
	return db.query<LogRow, []>("SELECT n, entry, envelopes FROM sync_log ORDER BY n").all()
}

export function appendLog(db: Database, row: LogRow): void {
	db.run("INSERT INTO sync_log (n, entry, envelopes) VALUES (?1, ?2, ?3)", [
		row.n,
		row.entry,
		row.envelopes,
	])
}

/** This account's sealed envelope for each epoch, by epoch. */
export function readEnvelopes(db: Database): Map<number, string> {
	const rows = db
		.query<{ epoch: number; sealed: string }, []>(
			"SELECT epoch, sealed FROM sync_envelope ORDER BY epoch",
		)
		.all()
	return new Map(rows.map((row) => [row.epoch, row.sealed]))
}

export function writeEnvelope(db: Database, epoch: number, sealed: string): void {
	db.run(
		`INSERT INTO sync_envelope (epoch, sealed) VALUES (?1, ?2)
		ON CONFLICT (epoch) DO UPDATE SET sealed = excluded.sealed`,
		[epoch, sealed],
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
