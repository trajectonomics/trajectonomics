/**
 * The columns the net-worth chart draws: one per history month-end and one per plan-year end. Pure: no `Date`,
 * no I/O, no arithmetic on the CLI's strings. A money string becomes a placement number only through
 * `toChartNumber`, and every figure a person can read stays the CLI's own string (web ADR 0002).
 */
import { toChartNumber } from "../../chart/number"
import type { NetWorth, ProjectionRun, Read, Snapshot } from "../../contract"
import { type ItemNames, itemLabel } from "../item-names"
import { monthlyRowsOf } from "../projection/annual"
import { planAccounts } from "./plan-balances"

/** One account's slice of a column: its CLI string, and the number that places its mark. */
export interface WealthPart {
	/** The Account id, which groups the same account across every column. */
	readonly key: string
	readonly label: string
	/** Exactly what the CLI printed, never a computed or negated figure. */
	readonly amount: string
	/** The placement number: negative for a debt, even where the CLI prints it positive. */
	readonly value: number
	/** True for a liability, by the account's own type, so a debt paid down to zero still stacks with the debts. */
	readonly debt: boolean
}

/** One month-end of history or one plan-year end, with its accounts and its net. */
export interface WealthColumn {
	readonly date: string
	readonly kind: "history" | "plan"
	/** The CLI's net string; null when the month states no total, which leaves a gap in the line. */
	readonly net: string | null
	readonly parts: readonly WealthPart[]
}

/**
 * History is one column per month-end Read, paired with the caller's date, in one currency: the plan's when it
 * has one, else the As-of Read's. A failed Read keeps an empty column, so the bands and the line break there
 * rather than draw across a month the CLI never stated.
 */
export function historyColumns(
	reads: readonly Read<NetWorth>[],
	dates: readonly string[],
	currency: string | null,
): WealthColumn[] {
	return dates.map((date, index) => historyColumn(reads[index], date, currency))
}

/** One month-end in one currency, or an empty column for a Read that failed or is missing. */
function historyColumn(
	read: Read<NetWorth> | undefined,
	date: string,
	currency: string | null,
): WealthColumn {
	if (read === undefined || !read.ok) return { date, kind: "history", net: null, parts: [] }
	const shown = currency ?? read.data.totals?.[0]?.currency ?? null
	const total = read.data.totals?.find((one) => one.currency === shown) ?? null
	const rows = shown === null ? [] : read.data.rows.filter((row) => row.currency === shown)
	return {
		date,
		kind: "history",
		net: total?.amount ?? null,
		parts: rows.map((row) => ({
			key: row.account.id,
			label: row.account.name,
			amount: row.amount,
			value: toChartNumber(row.amount),
			debt: row.type === "liability",
		})),
	}
}

type BalancesTable = Extract<ProjectionRun["tables"][number], { name: "balances" }>
type BalanceRow = BalancesTable["rows"][number]

/** The net the monthly Read states at each date, the same source the future-month focus uses. */
function netsOf(snapshot: Snapshot, plan: string): Map<string, string> {
	const nets = new Map<string, string>()
	const monthly = snapshot.reads.monthly[plan]
	if (monthly?.ok !== true) return nets
	for (const row of monthlyRowsOf(monthly.data) ?? []) nets.set(row.date, row.netWorth)
	return nets
}

/** The balances rows at each plan-year end, before the run-out only. */
function rowsByDate(table: BalancesTable, runsOut: string | null): Map<string, BalanceRow[]> {
	const byDate = new Map<string, BalanceRow[]>()
	for (const row of table.rows) {
		if (runsOut !== null && row.date >= runsOut) continue
		const rows = byDate.get(row.date) ?? []
		rows.push(row)
		byDate.set(row.date, rows)
	}
	return byDate
}

/** One plan row: the CLI's amount stays, and a liability is negated only to place it below zero. */
function partOf(row: BalanceRow, kinds: ReadonlyMap<string, string>, names: ItemNames): WealthPart {
	const value = toChartNumber(row.amount)
	return {
		key: row.account,
		label: itemLabel(names, "account", row.account).text,
		amount: row.amount,
		value: kinds.get(row.account) === "liability" ? -value : value,
		debt: kinds.get(row.account) === "liability",
	}
}

/**
 * Plan is one column per plan-year end in the projection's `balances` table. Liabilities are positive amounts
 * owed there, so they are negated for placement only. The net comes from the monthly rows at the same date,
 * the same Read the future-month focus uses; a date on or after the run-out is left out.
 */
export function planColumns(snapshot: Snapshot, plan: string): WealthColumn[] {
	const read = snapshot.reads.projections[plan]
	if (read?.ok !== true) return []
	const table = read.data.tables.find((entry): entry is BalancesTable => entry.name === "balances")
	if (table === undefined) return []
	const { kinds, names } = planAccounts(snapshot, plan)
	const nets = netsOf(snapshot, plan)
	const rows = rowsByDate(table, read.data.runsOut?.date ?? null)
	return [...rows.entries()]
		.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
		.map(([date, list]) => ({
			date,
			kind: "plan" as const,
			net: nets.get(date) ?? null,
			parts: list.map((row) => partOf(row, kinds, names)),
		}))
}
