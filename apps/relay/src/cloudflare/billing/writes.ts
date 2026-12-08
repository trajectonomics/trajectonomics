import { type BillingDb, type BillingStatement, statement } from "./db"
import type { Subscription } from "./rules"

/**
 * The D1 writes billing makes, one statement each, so the webhook and the reconcile batch them the same way. A webhook
 * upserts a subscription only for a newer `modified_at`, so an out-of-order or duplicate delivery is harmless. The
 * reconcile also replaces a row it marked `ended` (the relay's own status), which can carry the same `modified_at`.
 */

const UPSERT = `INSERT INTO subscriptions (id, holder, plan, status, period_end, modified_at) VALUES (?, ?, ?, ?, ?, ?)
 ON CONFLICT(id) DO UPDATE SET holder = excluded.holder, plan = excluded.plan, status = excluded.status,
   period_end = excluded.period_end, modified_at = excluded.modified_at`

const upsertWith = (db: BillingDb, sub: Subscription, where: string): BillingStatement =>
	statement(db, `${UPSERT} WHERE ${where}`, [
		sub.id,
		sub.holder,
		sub.plan,
		sub.status,
		sub.periodEnd,
		sub.modifiedAt,
	])

/** The webhook's upsert: only a newer `modified_at` replaces the stored row. It never revives an `ended` row. */
export function upsertSubscription(db: BillingDb, sub: Subscription): BillingStatement {
	return upsertWith(db, sub, "excluded.modified_at > subscriptions.modified_at")
}

/** The reconcile's upsert: a newer `modified_at`, or an `ended` row, which the listing revives at the same time. */
export function reconcileSubscription(db: BillingDb, sub: Subscription): BillingStatement {
	return upsertWith(
		db,
		sub,
		"excluded.modified_at > subscriptions.modified_at OR subscriptions.status = 'ended'",
	)
}

/**
 * A stored subscription the listing no longer has ends, unless a webhook changed it since the snapshot (its
 * `modified_at` moved) or it has already ended. `sub` is the stored row the snapshot read.
 */
export function endSubscription(db: BillingDb, sub: Subscription): BillingStatement {
	return statement(
		db,
		"UPDATE subscriptions SET status = 'ended' WHERE id = ? AND modified_at = ? AND status != 'ended'",
		[sub.id, sub.modifiedAt],
	)
}

/** Covers an account for good: known, and any lapse it had is cleared. Paying again restores at once. */
export function grantAccounts(
	db: BillingDb,
	accountIds: readonly string[],
	now: number,
): BillingStatement[] {
	return accountIds.flatMap((accountId) => [
		statement(db, "INSERT OR IGNORE INTO known (account_id, at) VALUES (?, ?)", [accountId, now]),
		statement(db, "DELETE FROM lapses WHERE account_id = ?", [accountId]),
	])
}

/**
 * Starts an account's lapse, unless it already has one (a lapse keeps its first start) or it holds an entitling
 * subscription in the table at write time, so a holder who just paid is never lapsed by a stale listing.
 */
export function lapseAccount(db: BillingDb, accountId: string, lapsedAt: number): BillingStatement {
	return statement(
		db,
		`INSERT OR IGNORE INTO lapses (account_id, lapsed_at)
		 SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM subscriptions WHERE holder = ? AND status IN ('active', 'trialing', 'past_due'))`,
		[accountId, lapsedAt, accountId],
	)
}

export function addSeat(
	db: BillingDb,
	holder: string,
	accountId: string,
	now: number,
): BillingStatement {
	return statement(
		db,
		"INSERT OR IGNORE INTO seats (holder, account_id, added_at) VALUES (?, ?, ?)",
		[holder, accountId, now],
	)
}

export function removeSeat(db: BillingDb, holder: string, accountId: string): BillingStatement {
	return statement(db, "DELETE FROM seats WHERE holder = ? AND account_id = ?", [holder, accountId])
}

/** The last reconcile, by UTC day. */
export function markReconciled(db: BillingDb, day: string, now: number): BillingStatement {
	return statement(
		db,
		`INSERT INTO reconciles (key, day, at) VALUES ('last', ?, ?)
		 ON CONFLICT(key) DO UPDATE SET day = excluded.day, at = excluded.at`,
		[day, now],
	)
}
