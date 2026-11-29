// The reads of `POST /reread` that answer alone: one Market path, one Reporting year's breakdown or one month's
// P&L. They change nothing held, served or written (web ADRs 0020, 0033, 0036).
import type { Snapshot } from "../src/lib/contract"
import type { Reread } from "../src/lib/edit/reread"
import type { PlanParams } from "../src/lib/snapshot"
import type { RunContext } from "./run-traj"
import { answerBreakdown } from "./serve-breakdown"
import { answerPath } from "./serve-path"
import { answerPnlMonth } from "./serve-pnl-month"

/** The answer to a single read, or null when the body asks for a full Snapshot reread. */
export async function answerSingleRead(
	reread: Reread,
	params: PlanParams,
	held: Snapshot | null,
	traj: RunContext,
	records: readonly unknown[],
): Promise<Response | null> {
	if (reread.path !== undefined) return answerPath(reread.path, params, held, traj, records)
	if (reread.breakdown !== undefined)
		return answerBreakdown(reread.breakdown, params, held, traj, records)
	if (reread.pnlMonth !== undefined)
		return answerPnlMonth(reread.pnlMonth, params, held, traj, records)
	return null
}
