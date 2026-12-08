import { type BillingDb, rowOf, rowsOf } from "./db"
import {
	type LapseDbRow,
	lapseOf,
	SEAT_COLUMNS,
	type SeatRow,
	SUBSCRIPTION_COLUMNS,
	type SubscriptionRow,
	seatOf,
	subscriptionOf,
} from "./rows"
import type { AccountFacts, Seat, Subscription } from "./rules"

/** The subscriptions and seats one holder has. */
export async function holderRows(
	db: BillingDb,
	holder: string,
): Promise<{ subs: Subscription[]; seats: Seat[] }> {
	const subs = await rowsOf<SubscriptionRow>(
		db,
		`SELECT ${SUBSCRIPTION_COLUMNS} FROM subscriptions WHERE holder = ?`,
		[holder],
	)
	const seats = await rowsOf<SeatRow>(db, `SELECT ${SEAT_COLUMNS} FROM seats WHERE holder = ?`, [
		holder,
	])
	return { subs: subs.map(subscriptionOf), seats: seats.map(seatOf) }
}

/** Everything one account's plan depends on: its holders' subscriptions and seats, its known mark and its lapse. */
export async function accountFacts(db: BillingDb, accountId: string): Promise<AccountFacts> {
	const asSeat = await rowsOf<SeatRow>(
		db,
		`SELECT ${SEAT_COLUMNS} FROM seats WHERE account_id = ?`,
		[accountId],
	)
	const holders = [...new Set([accountId, ...asSeat.map((seat) => seat.holder)])]
	const marks = holders.map(() => "?").join(", ")
	const subs = await rowsOf<SubscriptionRow>(
		db,
		`SELECT ${SUBSCRIPTION_COLUMNS} FROM subscriptions WHERE holder IN (${marks})`,
		holders,
	)
	const seats = await rowsOf<SeatRow>(
		db,
		`SELECT ${SEAT_COLUMNS} FROM seats WHERE holder IN (${marks})`,
		holders,
	)
	const known = await rowOf<{ account_id: string }>(
		db,
		"SELECT account_id FROM known WHERE account_id = ?",
		[accountId],
	)
	const lapse = await rowOf<LapseDbRow>(
		db,
		"SELECT lapsed_at, email_day0_at, email_day23_at FROM lapses WHERE account_id = ?",
		[accountId],
	)
	return {
		subs: subs.map(subscriptionOf),
		seats: seats.map(seatOf),
		known: known !== undefined,
		lapse: lapseOf(lapse),
	}
}

/** Every stored subscription, seat, known account and lapsed account, for the reconcile's comparison. */
export async function allRows(db: BillingDb) {
	const subs = await rowsOf<SubscriptionRow>(
		db,
		`SELECT ${SUBSCRIPTION_COLUMNS} FROM subscriptions`,
	)
	const seats = await rowsOf<SeatRow>(db, `SELECT ${SEAT_COLUMNS} FROM seats`)
	const known = await rowsOf<{ account_id: string }>(db, "SELECT account_id FROM known")
	const lapsed = await rowsOf<{ account_id: string }>(db, "SELECT account_id FROM lapses")
	return {
		stored: subs.map(subscriptionOf),
		seats: seats.map(seatOf),
		known: new Set(known.map((row) => row.account_id)),
		lapsed: new Set(lapsed.map((row) => row.account_id)),
	}
}
