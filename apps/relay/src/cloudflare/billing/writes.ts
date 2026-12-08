import { type BillingDb, type BillingStatement, statement } from "./db"
import type { Subscription } from "./rules"

/**
 * The D1 writes billing makes, one statement each, so the webhook and the reconcile batch them the same way. The
 * subscription upsert only takes a newer `modified_at`, so an out-of-order or duplicate delivery is harmless. A row
 * the reconcile marked `ended` (the relay's own status) always takes Polar's copy, which can carry the same `modified_at`.
 */

export function upsertSubscription(db: BillingDb, sub: Subscription): BillingStatement {
	return statement(
		db,
		`INSERT INTO subscriptions (id, holder, plan, status, period_end, modified_at) VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT(id) DO UPDATE SET holder = excluded.holder, plan = excluded.plan, status = excluded.status,
		   period_end = excluded.period_end, modified_at = excluded.modified_at
		 WHERE excluded.modified_at > subscriptions.modified_at OR subscriptions.status = 'ended'`,
		[sub.id, sub.holder, sub.plan, sub.status, sub.periodEnd, sub.modifiedAt],
	)
}

/** A stored subscription the listing no longer has: its status becomes `ended`, which entitles nobody. */
export function endSubscription(db: BillingDb, id: string): BillingStatement {
	return statement(db, "UPDATE subscriptions SET status = 'ended' WHERE id = ?", [id])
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

/** Starts an account's lapse, unless it already has one: a lapse keeps its first start. */
export function lapseAccount(db: BillingDb, accountId: string, lapsedAt: number): BillingStatement {
	return statement(db, "INSERT OR IGNORE INTO lapses (account_id, lapsed_at) VALUES (?, ?)", [
		accountId,
		lapsedAt,
	])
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
