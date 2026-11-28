// The answer to a breakdown read, `POST /reread` with `{ "breakdown": { plan, yearStart, year } }`: one `projection run`
// with the Reporting-year flags, run with the server's parameters and answered as data, and nothing else. The held
// Snapshot, the served body and the parameters are left alone (web ADR 0036, §3).
import { projectionRun, type Snapshot } from "../src/lib/contract"
import type { PlanParams } from "../src/lib/snapshot"
import {
	type BreakdownRequest,
	breakdownRead,
	breakdownYearRange,
	sameProjection,
} from "../src/lib/snapshot/breakdown"
import { runPlanned } from "./run-planned"
import type { RunContext } from "./run-traj"
import { failure, refused } from "./serve-edit-answer"
import { json } from "./serve-respond"

/**
 * Reads one Reporting year's months of a plan the Snapshot holds, with the same dates and Carry-in the Snapshot was
 * read with. Refuses, before any run, a Snapshot that is not ready, a plan it does not hold, a projection read that
 * failed, parameters that moved on, or a year outside the Snapshot's dates. A fresh run of another plan's content is
 * an error, never an answer. Nothing held, served or written changes.
 */
export async function answerBreakdown(
	request: BreakdownRequest,
	params: PlanParams,
	held: Snapshot | null,
	traj: RunContext,
	records: readonly unknown[],
): Promise<Response> {
	const { plan, yearStart, year } = request
	if (held === null) return refused(409, "not_ready", "The Dashboard has no Snapshot yet.")
	if (!held.params.scenarios.includes(plan)) {
		return refused(400, "unknown_plan", `The Snapshot holds no plan named ${plan}.`)
	}
	const stored = held.reads.projections[plan]
	if (stored?.ok !== true) {
		return refused(
			409,
			"no_projection_read",
			`The Snapshot holds no projection for ${plan}. Reload the Dashboard.`,
		)
	}
	// `held.params` states no Carry-in, so its presence in the read's own argv is the test.
	const carried = stored.argv.includes("--carry-in")
	if (
		params.asOf !== held.params.asOf ||
		params.horizon !== held.params.horizon ||
		params.carryIn !== carried
	) {
		return refused(
			409,
			"breakdown_params_changed",
			"The Dashboard now reads with other dates or Carry-in than these figures. Reload the Dashboard.",
		)
	}
	const range = breakdownYearRange(held.params, yearStart)
	if (year < range.first || year > range.last) {
		return refused(
			400,
			"invalid_breakdown_year",
			`Reporting years run from ${range.first} to ${range.last}.`,
		)
	}
	const planned = breakdownRead(params, plan, yearStart, year)
	const read = await runPlanned(traj, planned, projectionRun, records)
	if (read.ok && !sameProjection(stored.data, read.data)) {
		return failure(200, {
			code: "breakdown_of_another_plan",
			exitCode: 1,
			message: "The plan changed since these figures were read. Reload the Dashboard.",
		})
	}
	return json(200, JSON.stringify({ ok: true, breakdown: read }))
}
