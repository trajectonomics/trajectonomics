/** The month's sheet from one Snapshot: categories to fill and the asset account to post against. */
import type { Snapshot } from "../../contract"
import { formatMonth } from "../../format"
import { accountNames, refLabel } from "../account-names"
import type { ActualsChoice, ActualsGroup, ActualsRow, ActualsSheet } from "./actuals-types"

export { actualsOf } from "./actuals-draft"

/** Null when the chart of accounts was not read. */
export function actualsSheet(snapshot: Snapshot): ActualsSheet | null {
	const read = snapshot.reads.accounts
	if (!read.ok) return null
	const names = accountNames(read)
	const accounts = read.data.accounts
	const parents = new Set(accounts.flatMap((account) => account.parentId ?? []))
	const assets = accounts.filter(
		(account) =>
			account.type === "asset" && account.archivedAt === null && !parents.has(account.id),
	)
	// One sheet holds one currency, that of the first asset: an account in another one is not offered.
	const currency = assets[0]?.currency ?? ""
	const against: ActualsChoice[] = assets
		.filter((account) => account.currency === currency)
		.map((account) => ({ id: account.id, name: refLabel(names, account), currency }))
	const rows = (side: "income" | "expense"): ActualsRow[] =>
		accounts
			.filter(
				(account) =>
					account.type === side &&
					account.archivedAt === null &&
					!parents.has(account.id) &&
					account.currency === currency,
			)
			.map((account) => ({ id: account.id, name: refLabel(names, account), side, currency }))
	const income = rows("income")
	const spending = rows("expense")
	const groups: ActualsGroup[] = [
		{ key: "income", title: "Income", rows: income },
		{ key: "spending", title: "Spending", rows: spending },
	]
	return {
		asOf: snapshot.params.asOf,
		month: formatMonth(snapshot.params.asOf),
		currency,
		against,
		income,
		spending,
		groups,
	}
}
