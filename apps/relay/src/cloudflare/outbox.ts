import type { SqlDb } from "../sql/db"

/** One pending membership delivery: an account's newest role in a space, and the clock it was made at. */
export type OutboxRow = {
	readonly account_id: string
	readonly role: string | null
	readonly clock: number
	readonly attempts: number
	readonly next_at: number
}

/** The longest wait between two tries of one delivery: an hour (relay ADR 0002, decision 6). */
export const MAX_BACKOFF_MS = 3_600_000

/** After `attempts` failures, the wait is `2^attempts` seconds, at most an hour. */
export function backoffMs(attempts: number): number {
	return Math.min(2 ** attempts * 1000, MAX_BACKOFF_MS)
}

/**
 * Queues an account's role at `clock`. Only the newest role per account matters, because a role is a value,
 * not a delta: a newer clock replaces the pending row, and an older one never does.
 */
export function queueRole(
	db: SqlDb,
	accountId: string,
	role: string | null,
	clock: number,
	now: number,
): void {
	db.run(
		`INSERT INTO outbox (account_id, role, clock, attempts, next_at) VALUES (?, ?, ?, 0, ?)
		 ON CONFLICT(account_id) DO UPDATE SET role = excluded.role, clock = excluded.clock, attempts = 0, next_at = excluded.next_at
		 WHERE excluded.clock >= outbox.clock`,
		[accountId, role, clock, now],
	)
}

/** Queues a role only when no delivery for the account is pending: the healing rule (relay ADR 0002, decision 6). */
export function queueIfIdle(
	db: SqlDb,
	accountId: string,
	role: string,
	clock: number,
	now: number,
): void {
	db.run(
		"INSERT OR IGNORE INTO outbox (account_id, role, clock, attempts, next_at) VALUES (?, ?, ?, 0, ?)",
		[accountId, role, clock, now],
	)
}

/** The rows due at `now`, by account. */
export function dueRows(db: SqlDb, now: number): OutboxRow[] {
	return db.all<OutboxRow>(
		"SELECT account_id, role, clock, attempts, next_at FROM outbox WHERE next_at <= ? ORDER BY account_id",
		[now],
	)
}

/** The earliest `next_at` of any pending row, or `undefined` when none is pending. */
export function nextDueAt(db: SqlDb): number | undefined {
	return db.get<{ at: number | null }>("SELECT MIN(next_at) AS at FROM outbox")?.at ?? undefined
}

/** Removes a row once its delivery is acknowledged, but only the clock it was delivered at: a newer row survives. */
export function ackRow(db: SqlDb, row: OutboxRow): void {
	db.run("DELETE FROM outbox WHERE account_id = ? AND clock = ?", [row.account_id, row.clock])
}

/** Records a failed try and schedules the next one. */
export function failRow(db: SqlDb, row: OutboxRow, now: number): void {
	db.run(
		"UPDATE outbox SET attempts = attempts + 1, next_at = ? WHERE account_id = ? AND clock = ?",
		[now + backoffMs(row.attempts), row.account_id, row.clock],
	)
}

/** Delivers every due row in turn: an ack removes it, a failure backs it off. A row is never dropped unacknowledged. */
export async function deliverDue(
	db: SqlDb,
	now: number,
	deliver: (row: OutboxRow) => Promise<void>,
): Promise<void> {
	for (const row of dueRows(db, now)) {
		try {
			await deliver(row)
			ackRow(db, row)
		} catch {
			failRow(db, row, now)
		}
	}
}
