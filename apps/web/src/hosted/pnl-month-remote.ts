/**
 * The hosted build's P&L month read: one static file of the Demo, not a request to a server. No `fetch` here; the
 * one network call both builds ship is `fetchDemoFile` (web ADR 0042).
 */
import { fetchDemoFile } from "../client/browser"
import {
	DEMO_PNL_FILE,
	DEMO_PNL_ROOT,
	type PnlMonthReply,
	type PnlMonthRequest,
	pnlMonthAnswer,
} from "../lib/snapshot/pnl-month"
import { HOSTED_BASE } from "./overrides"

const UNREADABLE = "The Dashboard could not load this month. Try again."

function failed(): PnlMonthReply {
	return { kind: "failed", message: UNREADABLE, retry: true }
}

/** Reads one month's P&L from the hosted Demo's files. `token` and `search` are loopback-only. */
export async function fetchPnlMonth(
	request: PnlMonthRequest,
	_token: string | null,
	_search: string,
): Promise<PnlMonthReply> {
	try {
		const response = await fetchDemoFile(
			HOSTED_BASE,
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
