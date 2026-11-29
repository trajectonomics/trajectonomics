import type { Read, Snapshot } from "../../contract"
import { formatDate } from "../../format"
import { netWorthPageView } from "../net-worth/page"
import type { PnlView } from "../overview/pnl"
import { chooseScenario } from "../plan"
import { type ValueSheet, valueSheet } from "../record-values/sheet"
import { monthOf } from "../viewing-date/month"
import type { CheckInLine } from "./month-line"
import { checkInLabel, checkInLine } from "./month-line"

/** A chip under "Your plan assumes": its words and the page it opens. */
export interface CheckInChip {
	readonly label: string
	readonly path: string
}

/** What the Check in page shows about today from one Snapshot. */
export interface CheckInView {
	/** The one line above the picture, naming the As-of the figures were read at. */
	readonly greeting: string
	/** The month-end line through today and on into the plan. Null when no net worth total is stated. */
	readonly line: CheckInLine | null
	/** The whole line in words, for the screen reader: today, the month before it and the plan's end. */
	readonly label: string
	/** The failed Read the picture needed, shown as the page's failed-read notice; null when none failed. */
	readonly failure: Read<unknown> | null
	/** Plain words when no Read states the figure at all; null otherwise. */
	readonly notice: string | null
	/** The profit and loss Read, shown with PnlCard. */
	readonly pnl: Read<PnlView>
	/** The accounts to stand over, grouped as the value sheet groups them. */
	readonly sheet: ValueSheet | null
	/** The chart of accounts Read when it failed, so the page says so rather than asking for accounts; null otherwise. */
	readonly accountsFailure: Read<unknown> | null
	/** The main plan, or null when the Snapshot holds no plan. */
	readonly plan: string | null
	/** The main plan's chips, empty when there is no plan. */
	readonly chips: readonly CheckInChip[]
}

const PLAN_CHIPS: readonly CheckInChip[] = [
	{ label: "Income", path: "/income/" },
	{ label: "Expenses", path: "/expenses/" },
	{ label: "Household", path: "/household/" },
]

/**
 * Check in is always about today: it reads the As-of month, never the Viewing date, and opens on the main plan.
 * It adds no figure: the line, the sheet and the profit and loss are the reads the Net worth page uses.
 */
export function checkInView(snapshot: Snapshot, requested: string, hidden: boolean): CheckInView {
	const month = monthOf(snapshot.params.asOf)
	const plan = chooseScenario(snapshot.params.scenarios, requested)
	const netWorth = netWorthPageView(snapshot, plan ?? "", month)
	const sheet = valueSheet(snapshot)
	const line = checkInLine(snapshot, plan)
	return {
		greeting: `Where you stand as of ${formatDate(snapshot.params.asOf)}`,
		line,
		label: line === null ? "" : checkInLabel(line, hidden),
		failure: netWorth.failure,
		notice: netWorth.notice,
		pnl: netWorth.pnl,
		sheet,
		accountsFailure: snapshot.reads.accounts.ok ? null : snapshot.reads.accounts,
		plan,
		chips: plan === null ? [] : PLAN_CHIPS,
	}
}
