import type { Read, Snapshot } from "../../contract"
import { accountNames } from "../account-names"
import { mapRead } from "../overview/map-read"
import { type PnlView, pnlView } from "../overview/pnl"
import { historyMonthIndex, type NetWorthAt, netWorthAt } from "../viewing-date/rows"
import { type HistoryView, historyView } from "./history-view"
import { missingMonth } from "./missing"
import { type PlanBalances, planBalancesAt } from "./plan-balances"
import { type NetWorthView, netWorthView } from "./view"
import { type WealthView, wealthView } from "./wealth-view"

/** The sentence a future month shows where the composition would be: it would state today's accounts. */
export const ACCOUNTS_TODAY = "Accounts are shown up to today."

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
	/** The stacked wealth chart's columns, bands and viewing mark; null when no Read states a column. */
	readonly wealth: WealthView | null
	readonly history: HistoryView
	/** True only at the As-of month, where the page answers about today (its profit and loss and its value sheet). */
	readonly today: boolean
	/** A future month's Accounts at its plan-year end; null elsewhere or when no balance row qualifies. */
	readonly planBalances: PlanBalances | null
	/** "Accounts are shown up to today." at a future month with no plan balances; null otherwise. */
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
	return {
		at,
		month,
		plan,
		currency: monthly?.ok === true ? monthly.data.currency : "",
		planBalances,
		pnl: mapRead(snapshot.reads.pnl, pnlView),
		wealth: wealthView(snapshot, plan, at, planBalances),
		history: historyView(snapshot, marked),
		...bodyOf(snapshot, at, plan, month, planBalances),
	}
}

/** The month's own Read and the words and sentences that belong to its kind. */
function bodyOf(
	snapshot: Snapshot,
	at: NetWorthAt,
	plan: string,
	month: string,
	planBalances: PlanBalances | null,
): Pick<NetWorthPageView, "netWorth" | "today" | "accountsNote" | "failure" | "notice"> {
	const names = accountNames(snapshot.reads.accounts)
	switch (at.kind) {
		case "today":
			return {
				netWorth: mapRead(snapshot.reads.netWorth, (data) => netWorthView(data, names)),
				today: true,
				accountsNote: null,
				failure: snapshot.reads.netWorth.ok ? null : snapshot.reads.netWorth,
				notice: null,
			}
		case "past":
			return {
				netWorth: mapRead(at.read, (data) => netWorthView(data, names)),
				today: false,
				accountsNote: null,
				failure: null,
				notice: null,
			}
		case "future":
			return {
				netWorth: null,
				today: false,
				accountsNote: planBalances === null ? ACCOUNTS_TODAY : null,
				failure: null,
				notice: null,
			}
		case "ranOut":
			return {
				netWorth: null,
				today: false,
				accountsNote: null,
				failure: null,
				notice: null,
			}
		case "missing":
			return {
				netWorth: null,
				today: false,
				accountsNote: null,
				...missingMonth(snapshot, plan, month),
			}
	}
}
