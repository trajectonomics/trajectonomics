/**
 * The four Overview cards whose answer is dated (web ADR 0033): the month's Read or row, and the one line a
 * month past the plan's end shows. Pure: figures stay the CLI's strings, and nothing is added or worked out.
 */
import type { NetWorth, Read, Snapshot } from "../../contract"
import type { AccountNames } from "../account-names"
import { ACCOUNTS_TODAY } from "../net-worth/page"
import { type PlanBalances, planBalancesAt } from "../net-worth/plan-balances"
import { type NetWorthView, netWorthView } from "../net-worth/view"
import type { MonthlyRow } from "../projection/annual"
import { monthOf } from "../viewing-date/month"
import { atParam, viewingRange } from "../viewing-date/range"
import { netWorthAt } from "../viewing-date/rows"
import { netWorthLabel } from "../viewing-date/words"
import { mapRead } from "./map-read"

/** The one-line words a card shows where it has no figure at a month after the plan ran out. */
const RUN_OUT = "Plan has run out by then."

/** What the dated cards need beyond the figures their existing Reads carry. */
export interface OverviewDated {
	/** The `?at=` value every dated card's link carries, empty at the As-of month. */
	readonly at: string
	/** The plan whose accounts a future month reads. */
	readonly plan: string
	/** A future month's Accounts at its plan-year end, else null. */
	readonly balances: PlanBalances | null
	/** The Net worth card's words when the plan ran out, else null. */
	readonly netWorthNote: string | null
	/** The Accounts card's single line when it has no month's accounts, else null. */
	readonly accountsNote: string | null
}

/** The future month's Read, from the monthly row's own net worth string and date. */
function futureRead(
	snapshot: Snapshot,
	plan: string,
	row: MonthlyRow,
	names: AccountNames,
): Read<NetWorthView> {
	const monthly = snapshot.reads.monthly[plan]
	const currency = monthly?.ok === true ? monthly.data.currency : ""
	const data: NetWorth = {
		asOf: row.date,
		firstTransactionDate: null,
		noTransactionsBefore: false,
		rows: [],
		totals: [{ currency, amount: row.netWorth }],
	}
	return {
		argv: monthly?.argv ?? [],
		ok: true,
		data: netWorthView(data, names),
	}
}

/**
 * The Net worth card's Read at a month, and the dated cards' notes and accounts. At the As-of month nothing
 * changes: the card keeps the Snapshot's own Read and the notes are null.
 */
export function datedCards(
	snapshot: Snapshot,
	plan: string,
	month: string,
	names: AccountNames,
): { netWorth: Read<NetWorthView>; dated: OverviewDated } {
	const at = netWorthAt(snapshot, plan, month)
	const netWorth =
		at.kind === "future"
			? futureRead(snapshot, plan, at.row, names)
			: mapRead(at.kind === "past" ? at.read : snapshot.reads.netWorth, (data) =>
					netWorthView(data, names),
				)
	const future = month > monthOf(snapshot.params.asOf)
	const balances = at.kind === "future" ? planBalancesAt(snapshot, plan, month) : null
	const monthly = snapshot.reads.monthly[plan]
	const currency = monthly?.ok === true ? monthly.data.currency : ""
	return {
		netWorth,
		dated: {
			at: atParam(month, viewingRange(snapshot.params)),
			plan,
			balances,
			netWorthNote:
				at.kind === "ranOut" ? netWorthLabel(at, month, { name: plan, currency }, false) : null,
			accountsNote:
				at.kind === "ranOut" ? RUN_OUT : future && balances === null ? ACCOUNTS_TODAY : null,
		},
	}
}
