/**
 * One month's P&L from the Demo's generated files (web ADR 0042). Both builds ship them under `demo/pnl/`, beside
 * the Demo snapshot, so the loopback Demo (`?demo=1`) and the hosted Demo read the same file and never `traj`.
 */
import {
	DEMO_PNL_FILE,
	DEMO_PNL_ROOT,
	type PnlMonthReply,
	type PnlMonthRequest,
	pnlMonthAnswer,
} from "../lib/snapshot/pnl-month"
import { fetchDemoFile } from "./browser"

const UNREADABLE = "The Dashboard could not load this month. Try again."

function failed(): PnlMonthReply {
	return { kind: "failed", message: UNREADABLE, retry: true }
}

/** Reads one month's P&L file of the Demo, under `base` (empty on loopback, the hosted base path otherwise). */
export async function readDemoPnlMonth(
	base: string,
	request: PnlMonthRequest,
): Promise<PnlMonthReply> {
	try {
		const response = await fetchDemoFile(
			base,
			`${request.month}.json`,
			DEMO_PNL_ROOT,
			DEMO_PNL_FILE,
		)
		if (response.status !== 200) return failed()
		const answer = pnlMonthAnswer.safeParse(await response.json())
		if (!answer.success || !answer.data.ok) return failed()
		return { kind: "read", read: answer.data.pnl }
	} catch {
		return failed()
	}
}
