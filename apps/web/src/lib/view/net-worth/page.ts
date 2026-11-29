import type { Read, Snapshot } from "../../contract"
import { accountNames } from "../account-names"
import { mapRead } from "../overview/map-read"
import { type PnlView, pnlView } from "../overview/pnl"
import { historyMonthIndex, type NetWorthAt, netWorthAt } from "../viewing-date/rows"
import { type CompositionAt, compositionAt } from "./composition-at"
import { type HistoryView, historyView } from "./history-view"
import { bodyOf } from "./page-body"
import { type PlanBalances, planBalancesAt } from "./plan-balances"
import type { NetWorthView } from "./view"

export { ACCOUNTS_TODAY, noAccountsSplit } from "./page-body"

/** What the Net worth page shows at one viewing month (web ADR 0033). */
export interface NetWorthPageView {
	/** The row the viewing month picked. */
	readonly at: NetWorthAt
	/** The month on screen, `YYYY-MM`. */
	readonly month: string
	/** The plan whose `monthly` rows a future month reads. */
	readonly plan: string
	/** The currency the plan's monthly Read states; empty when it states none. */
	readonly currency: string
	/** The month's own Read, for the focus and the composition: the As-of's or the past month-end's; null when none. */
	readonly netWorth: Read<NetWorthView> | null
	/** The profit and loss card's Read, shown only at the As-of month, where it answers. */
	readonly pnl: Read<PnlView>
	/** The donut's parts at this month; null when the month has no account split to show. */
	readonly composition: CompositionAt | null
	readonly history: HistoryView
	/** True only at the As-of month, where the page answers about today (its profit and loss and its value sheet). */
	readonly today: boolean
	/** A future month's Accounts at its plan-year end; null elsewhere or when no balance row qualifies. */
	readonly planBalances: PlanBalances | null
	/** The sentence a future month shows when its plan states no account split; null otherwise. */
	readonly accountsNote: string | null
	/** The failed Read the month needed, shown as the page's failed-read notice; null when none failed. */
	readonly failure: Read<unknown> | null
	/** Plain words when no Read states the month at all; null otherwise. */
	readonly notice: string | null
}

/** The Net worth page's view of one Snapshot at one plan and viewing month. */
export function netWorthPageView(
	snapshot: Snapshot,
	plan: string,
	month: string,
): NetWorthPageView {
	const at = netWorthAt(snapshot, plan, month)
	const monthly = snapshot.reads.monthly[plan]
	const marked = at.kind === "past" ? historyMonthIndex(snapshot, month) : -1
	const planBalances = at.kind === "future" ? planBalancesAt(snapshot, plan, month) : null
	const names = accountNames(snapshot.reads.accounts)
	return {
		at,
		month,
		plan,
		currency: monthly?.ok === true ? monthly.data.currency : "",
		planBalances,
		pnl: mapRead(snapshot.reads.pnl, pnlView),
		composition: compositionAt(snapshot, plan, at, month, planBalances, names),
		history: historyView(snapshot, marked),
		...bodyOf(snapshot, at, plan, month, planBalances, names),
	}
}
