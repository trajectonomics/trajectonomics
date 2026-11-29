// The answer to one month's P&L read, `POST /reread` with `{ "pnlMonth": { "month": "YYYY-MM" } }`: one
// `report pnl` with the dates derived from that month and the held Snapshot's As-of, answered as data. The held
// Snapshot, the served body and the parameters are left alone (web ADR 0042).
import { pnl, type Snapshot } from "../src/lib/contract"
import type { PlanParams } from "../src/lib/snapshot"
import { plainRead } from "../src/lib/snapshot/planned"
import { type PnlMonthRequest, pnlMonthRange, pnlMonthRead } from "../src/lib/snapshot/pnl-month"
import { runPlanned } from "./run-planned"
import type { RunContext } from "./run-traj"
import { refused } from "./serve-edit-answer"
import { json } from "./serve-respond"

/**
 * Reads one viewing month's profit and loss against the ledger, with the held Snapshot's As-of. Refuses, before
 * any run, a Snapshot that is not ready, an As-of that moved on, or a month outside the held range. Nothing held,
 * served or written changes.
 */
export async function answerPnlMonth(
	request: PnlMonthRequest,
	params: PlanParams,
	held: Snapshot | null,
	traj: RunContext,
	records: readonly unknown[],
): Promise<Response> {
	if (held === null) return refused(409, "not_ready", "The Dashboard has no Snapshot yet.")
	if (params.asOf !== held.params.asOf) {
		return refused(
			409,
			"pnl_month_params_changed",
			"The Dashboard now reads with another As-of than these figures. Reload the Dashboard.",
		)
	}
	const range = pnlMonthRange(held.params)
	if (request.month < range.first || request.month > range.last) {
		return refused(400, "invalid_pnl_month", `P&L months run from ${range.first} to ${range.last}.`)
	}
	const planned = plainRead(pnlMonthRead(held.params.asOf, request.month))
	const read = await runPlanned(traj, planned, pnl, records)
	return json(200, JSON.stringify({ ok: true, pnl: read }))
}
