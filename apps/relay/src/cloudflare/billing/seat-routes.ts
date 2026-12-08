import type { CoreResponse } from "../../core/index"
import { holderRows } from "./facts"
import type { PlanRouteInput } from "./routes"
import { holderPlan, sizeOf } from "./rules"
import { addSeat, grantAccounts, removeSeat } from "./writes"

/**
 * `PUT /v1/plan/seats/{account}`: a holder with an entitled subscription adds a seat. Past the plan's size the call is
 * `409`; the added account is covered at once, and loses any lapse it had.
 */
export async function putSeat(input: PlanRouteInput, account: string): Promise<CoreResponse> {
	if (account === input.caller) return refused(400, "bad-seat")
	const { subs, seats } = await holderRows(input.db, input.caller)
	const sub = holderPlan(subs, input.caller)
	if (sub === undefined) return refused(403, "not-holder")
	const mine = seats.map((seat) => seat.accountId).filter((id) => id !== input.caller)
	const size = sizeOf(sub.plan)
	if (!mine.includes(account) && mine.length >= size - 1) {
		return { status: 409, body: { error: "plan-full", size } }
	}
	await input.db.batch([
		addSeat(input.db, input.caller, account, input.now),
		...grantAccounts(input.db, [account], input.now),
	])
	const after = mine.includes(account) ? mine : [...mine, account]
	return { status: 200, body: { holder: input.caller, seats: after } }
}

/**
 * `DELETE /v1/plan/seats/{account}`: removes a seat. It writes no lapse: the account's next reconcile does, if it is
 * no longer entitled.
 */
export async function deleteSeat(input: PlanRouteInput, account: string): Promise<CoreResponse> {
	const { subs, seats } = await holderRows(input.db, input.caller)
	if (holderPlan(subs, input.caller) === undefined) return refused(403, "not-holder")
	await input.db.batch([removeSeat(input.db, input.caller, account)])
	const left = seats
		.map((seat) => seat.accountId)
		.filter((id) => id !== account && id !== input.caller)
	return { status: 200, body: { holder: input.caller, seats: left } }
}

function refused(status: number, error: string): CoreResponse {
	return { status, body: { error } }
}
