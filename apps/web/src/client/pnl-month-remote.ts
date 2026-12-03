/**
 * The loopback transport of one month's P&L read (`POST /reread`, web ADR 0042). Browser access is here, in
 * `src/client`, and nowhere in the pure model. The hosted build swaps this file for a twin that reads a file.
 */
import { EDIT_TOKEN_HEADER, REREAD_PATH } from "../lib/edit/guard"
import { type PnlMonthReply, type PnlMonthRequest, pnlMonthAnswer } from "../lib/snapshot/pnl-month"
import { isDemo } from "../lib/view/snapshot-url"
import { readDemoPnlMonth } from "./pnl-month-demo"

const UNREACHABLE = "The Dashboard could not reach openretire. Try again."
const UNREADABLE = "The Dashboard could not read the answer to this month."
const EDIT_RUNNING = "edit_running"

/** Asks the server for one month's P&L, and says how the read ended. */
export async function fetchPnlMonth(
	request: PnlMonthRequest,
	token: string | null,
	search: string,
): Promise<PnlMonthReply> {
	// `?demo=1` reads a snapshot with no ledger of its own, so its months are the Demo's own files, never traj's
	// figures from a different ledger.
	if (isDemo(search)) return readDemoPnlMonth("", request)
	if (token === null) return { kind: "waiting" }
	try {
		const response = await fetch(REREAD_PATH, {
			method: "POST",
			headers: { "content-type": "application/json", [EDIT_TOKEN_HEADER]: token },
			body: JSON.stringify({ pnlMonth: request }),
			cache: "no-store",
		})
		const answer = pnlMonthAnswer.safeParse(await response.json())
		if (!answer.success) return { kind: "failed", message: UNREADABLE, retry: true }
		if (response.status === 409 && !answer.data.ok && answer.data.error.code === EDIT_RUNNING) {
			return { kind: "busy" }
		}
		if (!answer.data.ok) {
			return { kind: "failed", message: answer.data.error.message, retry: false }
		}
		return { kind: "read", read: answer.data.pnl }
	} catch {
		return { kind: "failed", message: UNREACHABLE, retry: true }
	}
}
