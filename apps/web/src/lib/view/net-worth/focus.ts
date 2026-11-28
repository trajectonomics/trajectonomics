import type { CurrencyTotal } from "../../contract"
import { formatDate } from "../../format"
import type { FocusHistoryPoint } from "../focus/history"
import type { NetWorthAt } from "../viewing-date/rows"
import { type NetWorthPlan, netWorthLabel } from "../viewing-date/words"
import type { HistoryView } from "./history-view"

/** The Net worth page's focus point: the answer in words, and the history it is written on. */
export interface NetWorthFocus {
	/** The question and the answer, for the sr-only heading: the page shows neither. */
	readonly label: string
	/** The CLI's exact string, written compact and masked by Hide amounts; null when the month has no figure. */
	readonly total: string | null
	readonly currency: string | null
	/** The words under the figure naming the date it is read at, such as "As of 31 Mar 2025"; null with no figure. */
	readonly when: string | null
	/** Every other currency the read states, which the page shows below the focus point. */
	readonly others: readonly CurrencyTotal[]
	/** The month-end points as the line places them, each with its own month's label. Empty at a past or future month. */
	readonly points: readonly FocusHistoryPoint[]
	/** How many month-ends the history holds, so a failed month leaves its gap. */
	readonly months: number
}

/**
 * The focus point of one viewing month (web ADR 0033): the label from `netWorthLabel`, the figure the Read or the
 * monthly row states, and the month-end line only at the As-of month, where the line reaches today. Null when no row
 * states the month, which is the page's own notice rather than an answer.
 */
export function netWorthFocusView(
	at: NetWorthAt,
	month: string,
	plan: NetWorthPlan,
	history: HistoryView,
	hidden: boolean,
): NetWorthFocus | null {
	const label = netWorthLabel(at, month, plan, hidden)
	if (label === null) return null
	if (at.kind === "ranOut") {
		return { label, total: null, currency: null, when: null, others: [], points: [], months: 0 }
	}
	if (at.kind === "future") {
		return {
			label,
			total: at.row.netWorth,
			currency: plan.currency,
			when: `On ${formatDate(at.row.date)}`,
			others: [],
			points: [],
			months: 0,
		}
	}
	if (at.kind === "missing") return null
	if (!at.read.ok) return null
	const totals = at.read.data.totals ?? []
	const total = totals[0]
	if (total === undefined) return null
	const points =
		at.kind === "today"
			? history.series.points.map((point) => ({ x: point.x, y: point.y, label: point.xLabel }))
			: []
	return {
		label,
		total: total.amount,
		currency: total.currency,
		when: `As of ${formatDate(at.read.data.asOf)}`,
		others: totals.slice(1),
		points,
		months:
			at.kind === "today"
				? Math.max(history.rows.length, ...points.map((point) => point.x + 1), 1)
				: 0,
	}
}
