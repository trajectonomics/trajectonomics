/**
 * The hosted build's breakdown read: one static file of the Demo, not a request to a server. No `fetch` here; the
 * one network call both builds ship is `fetchDemoFile` (web ADR 0036, §4).
 */
import { fetchDemoFile } from "../client/browser"
import {
	type BreakdownReply,
	type BreakdownRequest,
	breakdownAnswer,
} from "../lib/snapshot/breakdown"
import { HOSTED_BASE } from "./overrides"

const UNREADABLE = "The Dashboard could not load this year. Try again."

function failed(): BreakdownReply {
	return { kind: "failed", message: UNREADABLE, retry: true }
}

/** Reads one year's months from the hosted Demo's files. `token` and `search` are loopback-only. */
export async function fetchBreakdown(
	request: BreakdownRequest,
	_token: string | null,
	_search: string,
): Promise<BreakdownReply> {
	try {
		const file = `${encodeURIComponent(request.plan)}/1/${request.year}.json`
		const response = await fetchDemoFile(HOSTED_BASE, file)
		if (response.status !== 200) return failed()
		const answer = breakdownAnswer.safeParse(await response.json())
		if (!answer.success || !answer.data.ok) return failed()
		return { kind: "read", read: answer.data.breakdown }
	} catch {
		return failed()
	}
}
