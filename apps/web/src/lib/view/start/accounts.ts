/** The Accounts screen's rows: the open assets and debts, the CLI's total, and every name a new one may not repeat. */
import type { CurrencyTotal, ErrorBody, Read, Snapshot } from "../../contract"
import type { TakenName } from "./form"

/** One account the screen lists: its name, its side, and the CLI's amount when the net worth read states one. */
export interface AccountRowView {
	readonly id: string
	readonly name: string
	readonly type: "asset" | "liability"
	readonly amount: string | null
	readonly currency: string
}

/** What the Accounts screen shows, all of it read from the Snapshot and none of it computed. */
export interface AccountsView {
	readonly rows: readonly AccountRowView[]
	readonly total: CurrencyTotal | null
	readonly names: readonly TakenName[]
	readonly accountsFailure: Read<unknown> | null
	readonly netWorthFailure: Read<unknown> | null
}

/** The error a net worth read without totals shows, when the CLI stated no reason of its own. */
function totalsOverflow(): ErrorBody {
	return { code: "AMOUNT_OVERFLOW", exitCode: 1, message: "Net worth is too large to total." }
}

/** The failed net worth read, including one whose totals left the safe range. */
function netWorthFailureOf(snapshot: Snapshot): Read<unknown> | null {
	const netWorth = snapshot.reads.netWorth
	if (!netWorth.ok) return netWorth
	if (netWorth.data.totals !== null) return null
	return {
		argv: netWorth.argv,
		ok: false,
		error: netWorth.data.totalsError ?? totalsOverflow(),
	}
}

/** The accounts read's open rows, in the CLI's order: assets first, then liabilities. */
function rowsOf(snapshot: Snapshot): AccountRowView[] {
	const accounts = snapshot.reads.accounts
	if (!accounts.ok) return []
	const netWorth = snapshot.reads.netWorth
	const amounts = netWorth.ok ? netWorth.data.rows : []
	const open = accounts.data.accounts.filter((account) => account.archivedAt === null)
	const rows = (type: "asset" | "liability") =>
		open
			.filter((account) => account.type === type)
			.map((account) => ({
				id: account.id,
				name: account.name,
				type,
				amount: amounts.find((row) => row.account.id === account.id)?.amount ?? null,
				currency: account.currency,
			}))
	return [...rows("asset"), ...rows("liability")]
}

/** The CLI's THB total of a net worth read, or null when the read states none. */
function totalOf(snapshot: Snapshot, rows: readonly AccountRowView[]): CurrencyTotal | null {
	if (rows.length === 0) return null
	const netWorth = snapshot.reads.netWorth
	if (!netWorth.ok || netWorth.data.totals === null) return null
	return netWorth.data.totals.find((total) => total.currency === "THB") ?? null
}

/** Whether the Snapshot states the ledger's Accounts: a failed or absent read leaves the list unknown. */
export function accountsUnknown(snapshot: Snapshot): boolean {
	return snapshot.reads.accounts?.ok !== true
}

/** The screen's view: open rows, the CLI's total, every name, and the failures that leave parts unknown. */
export function accountsView(snapshot: Snapshot): AccountsView {
	const accounts = snapshot.reads.accounts
	const rows = rowsOf(snapshot)
	return {
		rows,
		total: totalOf(snapshot, rows),
		names: accounts.ok
			? accounts.data.accounts.map((account) => ({
					name: account.name,
					archived: account.archivedAt !== null,
				}))
			: [],
		accountsFailure: accounts.ok ? null : accounts,
		netWorthFailure: netWorthFailureOf(snapshot),
	}
}
