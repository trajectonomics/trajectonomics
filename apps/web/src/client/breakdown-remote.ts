/**
 * The loopback transport of one Reporting-year read (`POST /reread`, web ADR 0036, §4). Browser access is here,
 * in `src/client`, and nowhere in the pure model. The hosted build swaps this file for a twin that reads files.
 */
import { EDIT_TOKEN_HEADER, REREAD_PATH } from "../lib/edit/guard"
import {
	type BreakdownReply,
	type BreakdownRequest,
	breakdownAnswer,
} from "../lib/snapshot/breakdown"
import { isDemo } from "../lib/view/snapshot-url"

const DEMO_REFUSAL =
	"The demo holds the months of the first year only. Open your own plan to read another year."
const UNREACHABLE = "The Dashboard could not reach traj. Try again."
const UNREADABLE = "The Dashboard could not read the answer to this year."
const EDIT_RUNNING = "edit_running"

/** Asks the server for one year's months, and says how the read ended. */
export async function fetchBreakdown(
	request: BreakdownRequest,
	token: string | null,
	search: string,
): Promise<BreakdownReply> {
	if (isDemo(search)) return { kind: "failed", message: DEMO_REFUSAL, retry: false }
	if (token === null) return { kind: "waiting" }
	try {
		const response = await fetch(REREAD_PATH, {
			method: "POST",
			headers: { "content-type": "application/json", [EDIT_TOKEN_HEADER]: token },
			body: JSON.stringify({ breakdown: request }),
			cache: "no-store",
		})
		const answer = breakdownAnswer.safeParse(await response.json())
		if (!answer.success) return { kind: "failed", message: UNREADABLE, retry: true }
		if (response.status === 409 && !answer.data.ok && answer.data.error.code === EDIT_RUNNING) {
			return { kind: "busy" }
		}
		if (!answer.data.ok) {
			return { kind: "failed", message: answer.data.error.message, retry: false }
		}
		return { kind: "read", read: answer.data.breakdown }
	} catch {
		return { kind: "failed", message: UNREACHABLE, retry: true }
	}
}
