/**
 * What a person owns and owes at the viewing month, as the CLI stated it (web ADR 0046). Pure: no clock, no I/O,
 * no money arithmetic. `src/lib/view/net-worth/composition-parts.ts` holds the slices and their tones.
 */
import type { Snapshot } from "../../contract"
import { formatDate } from "../../format"
import { type AccountNames, refLabel } from "../account-names"
import { monthlyRowsOf } from "../projection/annual"
import type { NetWorthAt } from "../viewing-date/rows"
import type { CompositionAt } from "./composition-parts"
import { assetsOf, debtsOf } from "./composition-parts"
import type { PlanBalances } from "./plan-balances"

export type { CompositionAt, DonutPart, PartTone } from "./composition-parts"

/** The rows at a report's own date, in the currency of its first total, as named slices. */
function reportOf(
	at: Extract<NetWorthAt, { kind: "today" | "past" }>,
	names: AccountNames,
): CompositionAt | null {
	if (!at.read.ok) return null
	const { data } = at.read
	const total = data.totals?.[0]
	if (total === undefined) return null
	const entries = data.rows
		.filter((row) => row.currency === total.currency)
		.map((row) => ({
			id: row.account.id,
			name: refLabel(names, row.account),
			amount: row.amount,
			type: row.type,
		}))
	return {
		kind: at.kind,
		date: data.asOf,
		currency: total.currency,
		total: total.amount,
		assets: assetsOf(entries.filter((entry) => entry.type === "asset")),
		debts: debtsOf(entries.filter((entry) => entry.type === "liability")),
		caption: `${at.kind === "today" ? "Today" : "Month end"}, ${formatDate(data.asOf)}`,
	}
}

/** A future month's slices are its plan-year-end balances; its total is the monthly row at that same date, and
 * with no such row there is no donut: an empty hole would state nothing. */
function futureOf(snapshot: Snapshot, plan: string, balances: PlanBalances): CompositionAt | null {
	const read = snapshot.reads.monthly[plan]
	const rows = read?.ok === true ? (monthlyRowsOf(read.data) ?? []) : []
	const total = rows.find((row) => row.date === balances.date)?.netWorth ?? null
	if (total === null) return null
	return {
		kind: "future",
		date: balances.date,
		currency: balances.currency,
		total,
		assets: assetsOf(balances.assets),
		debts: debtsOf(balances.debts),
		caption: `Your plan at ${formatDate(balances.date)}, its year end`,
	}
}

/**
 * Today and a past month read the month's own report; a future month reads its plan-year end, which the
 * projection may not state. A month that ran out, or has no Read at all, has no composition to draw.
 */
export function compositionAt(
	snapshot: Snapshot,
	plan: string,
	at: NetWorthAt,
	_month: string,
	planBalances: PlanBalances | null,
	names: AccountNames,
): CompositionAt | null {
	if (at.kind === "ranOut" || at.kind === "missing") return null
	if (at.kind === "future")
		return planBalances === null ? null : futureOf(snapshot, plan, planBalances)
	return reportOf(at, names)
}
