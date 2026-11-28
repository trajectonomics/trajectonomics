import type { LineSeries } from "../../chart/line"
import type { Snapshot } from "../../contract"
import { netWorthHistorySeries } from "../overview/net-worth-history"
import { monthOf } from "../viewing-date/month"
import { historyCut, historyLine, type MonthEndRow, monthEndRows } from "./history"

/** The month-end history as the page shows it: the chart's series, its table and its one line. */
export interface HistoryView {
	readonly series: LineSeries
	readonly rows: readonly MonthEndRow[]
	readonly line: string
	/** Plain words when the history starts later than the ledger's first entry, else null. */
	readonly cut: string | null
	/** The index of the viewing month's row, marked in the table; null when the month has no row. */
	readonly marked: number | null
}

/** The month-end history, with the viewing month's row marked when `marked` is its index. */
export function historyView(snapshot: Snapshot, marked: number): HistoryView {
	const reads = snapshot.reads.netWorthHistory
	return {
		series: netWorthHistorySeries(reads),
		rows: monthEndRows(reads),
		line: historyLine(reads),
		cut: historyCut(
			snapshot.params.historyDates,
			snapshot.reads.netWorth.ok ? snapshot.reads.netWorth.data.firstTransactionDate : null,
		),
		marked: marked < 0 ? null : marked,
	}
}

/** The index of the history Read at a month, or -1 when it has none. */
export function historyIndex(snapshot: Snapshot, month: string): number {
	return snapshot.params.historyDates.findIndex((date) => monthOf(date) === month)
}
