import type { LapseRow, PlanName, Seat, Subscription } from "./rules"

/** The rows D1 returns for the billing tables, and how each becomes a rule's value. */

export type SubscriptionRow = {
	id: string
	holder: string
	plan: string
	status: string
	period_end: number | null
	modified_at: number
}
export type SeatRow = { holder: string; account_id: string; added_at: number }
export type LapseDbRow = {
	lapsed_at: number
	email_day0_at: number | null
	email_day23_at: number | null
}

export const SUBSCRIPTION_COLUMNS = "id, holder, plan, status, period_end, modified_at"
export const SEAT_COLUMNS = "holder, account_id, added_at"

/** A subscription row as the rules read it. The plan column is only ever written from a configured product. */
export function subscriptionOf(row: SubscriptionRow): Subscription {
	return {
		id: row.id,
		holder: row.holder,
		plan: row.plan as PlanName,
		status: row.status,
		periodEnd: row.period_end,
		modifiedAt: row.modified_at,
	}
}

export const seatOf = (row: SeatRow): Seat => ({
	holder: row.holder,
	accountId: row.account_id,
	addedAt: row.added_at,
})

export const lapseOf = (row: LapseDbRow | undefined): LapseRow | undefined =>
	row === undefined
		? undefined
		: {
				lapsedAt: row.lapsed_at,
				emailDay0At: row.email_day0_at,
				emailDay23At: row.email_day23_at,
			}
