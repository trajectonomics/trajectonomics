import type { NetWorth, Read } from "../../lib/contract"
import { historyLine, monthEndRows } from "../../lib/view/net-worth/history"
import type { NetWorthPageView } from "../../lib/view/net-worth/page"
import { netWorthView } from "../../lib/view/net-worth/view"
import { mapRead } from "../../lib/view/overview/map-read"
import { netWorthHistorySeries } from "../../lib/view/overview/net-worth-history"
import { pnlView } from "../../lib/view/overview/pnl"
import { monthOf } from "../../lib/view/viewing-date/month"

/** The report's argv for an As-of. */
export const argv = (asOf: string) => ["report", "networth", "--as-of", asOf, "--json"]

/** A single-currency total list in THB. */
export const THB = (amount: string) => [{ currency: "THB", amount }]

/** The Net worth page's view of one headline Read and the month-end reads behind its history. */
export function pageView(
	read: Read<NetWorth>,
	reads: Read<NetWorth>[] = [],
	cut: string | null = null,
): NetWorthPageView {
	return {
		at: { kind: "today", read },
		month: read.ok ? monthOf(read.data.asOf) : "2026-10",
		plan: "base",
		currency: "THB",
		netWorth: mapRead(read, netWorthView),
		pnl: mapRead(
			{
				argv: ["report", "pnl", "--json"],
				ok: true,
				data: { since: "2026-01-01", until: "2026-10-31", project: null, rows: [], totals: [] },
			},
			pnlView,
		),
		composition: null,
		history: {
			series: netWorthHistorySeries(reads),
			rows: monthEndRows(reads),
			line: historyLine(reads),
			cut,
			marked: null,
		},
		today: true,
		planBalances: null,
		accountsNote: null,
		failure: read.ok ? null : read,
		notice: null,
	}
}
