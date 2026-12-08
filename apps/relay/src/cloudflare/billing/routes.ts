import type { CoreRequest, CoreResponse } from "../../core/index"
import { checkoutRoute } from "./checkout-route"
import type { BillingDb } from "./db"
import { accountFacts } from "./facts"
import {
	type AccountFacts,
	coveredNow,
	entitledAccounts,
	entitledFor,
	holderPlan,
	sizeOf,
} from "./rules"
import { deleteSeat, putSeat } from "./seat-routes"
import type { BillingSettings } from "./settings"

/** `PUT` and `DELETE /v1/plan/seats/{account}`. */
const SEAT = /^\/v1\/plan\/seats\/([^/]+)$/

export type PlanRouteInput = {
	readonly core: CoreRequest
	readonly caller: string
	readonly ip: string | undefined
	readonly db: BillingDb
	readonly settings: BillingSettings
	readonly token: string | undefined
	readonly now: number
}

/** The plan routes (relay ADR 0002, decision 9), or `undefined` when the request is not one of them. */
export async function planRoute(input: PlanRouteInput): Promise<CoreResponse | undefined> {
	const { core } = input
	if (core.method === "GET" && core.path === "/v1/plan") return getPlan(input)
	if (core.method === "POST" && core.path === "/v1/plan/checkout") return checkoutRoute(input)
	const account = SEAT.exec(core.path)?.[1]
	if (account === undefined) return undefined
	if (core.method === "PUT") return putSeat(input, account)
	if (core.method === "DELETE") return deleteSeat(input, account)
	return undefined
}

/** The caller's own status: covered and entitled, its lapse, and the plan that entitles it (as holder or seat). */
async function getPlan(input: PlanRouteInput): Promise<CoreResponse> {
	const facts = await accountFacts(input.db, input.caller)
	return {
		status: 200,
		body: {
			covered: coveredNow(facts, input.caller, input.now, input.settings.paidFrom),
			entitled: entitledAccounts(facts.subs, facts.seats).has(input.caller),
			lapsed_at: facts.lapse?.lapsedAt ?? null,
			plan: entitlingPlan(facts, input.caller) ?? null,
		},
	}
}

/** The holder's plan that entitles the caller: its own, or one of the holders that seats the caller. */
function entitlingPlan(facts: AccountFacts, caller: string) {
	const holders = [
		caller,
		...facts.seats.filter((s) => s.accountId === caller).map((s) => s.holder),
	]
	for (const holder of holders) {
		const sub = holderPlan(facts.subs, holder)
		const entitles = entitledFor(holder, facts.subs, facts.seats).includes(caller)
		if (!entitles || sub === undefined) continue
		return {
			plan: sub.plan,
			status: sub.status,
			holder,
			size: sizeOf(sub.plan),
			seats: facts.seats.filter((s) => s.holder === holder).map((s) => s.accountId),
		}
	}
	return undefined
}
