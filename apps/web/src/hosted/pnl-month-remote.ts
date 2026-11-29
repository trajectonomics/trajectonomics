/**
 * The hosted build's P&L month read: one static file of the Demo, not a request to a server. No `fetch` here; the
 * one network call both builds ship is `fetchDemoFile` (web ADR 0042).
 */
import { readDemoPnlMonth } from "../client/pnl-month-demo"
import type { PnlMonthReply, PnlMonthRequest } from "../lib/snapshot/pnl-month"
import { HOSTED_BASE } from "./overrides"

/** Reads one month's P&L from the hosted Demo's files. `token` and `search` are loopback-only. */
export function fetchPnlMonth(
	request: PnlMonthRequest,
	_token: string | null,
	_search: string,
): Promise<PnlMonthReply> {
	return readDemoPnlMonth(HOSTED_BASE, request)
}
