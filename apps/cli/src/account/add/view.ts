import { type AccountBatchWrite, formatMinorUnits } from "../../store"
import { viewTransactionBody } from "../../tx/view"
import { ref } from "../view"
import type { AccountAddDocument } from "./document"
import type { PlanValue } from "./plan"
import type { AccountsResult, AddAccountRow, AddStatus, AddValueRow } from "./schema"

/** What one row's optional value did; an existing row's value is always skipped. */
function valueRowOf(
	row: AccountAddDocument["accounts"][number],
	index: number,
	status: AddStatus,
	outcome: AccountBatchWrite<PlanValue>,
	dryRun: boolean,
): AddValueRow | null {
	if (row.value === undefined) return null
	if (status === "exists") return { status: "skipped", amount: "0.00", transaction: null }
	const valued = outcome.value.valuation?.rows.find((entry) => entry.index === index)
	const written =
		valued === undefined || valued.write === null ? undefined : outcome.written[valued.write]
	return {
		status: written === undefined ? "unchanged" : "added",
		amount: formatMinorUnits(valued?.difference ?? 0, row.currency),
		transaction: written === undefined ? null : viewTransactionBody(written, dryRun),
	}
}

/** One row per input row, with its valuation's written amount and Transaction beside it. */
export function viewAccounts(
	outcome: AccountBatchWrite<PlanValue>,
	document: AccountAddDocument,
	file: string,
	dryRun: boolean,
): AccountsResult {
	const accounts: AddAccountRow[] = document.accounts.map((row, index) => {
		const stored = outcome.created[index]!
		const status: AddStatus = stored.status === "created" ? "created" : "exists"
		return {
			index,
			name: row.name,
			id: status === "created" && dryRun ? null : stored.account.id,
			status,
			value: valueRowOf(row, index, status, outcome, dryRun),
		}
	})
	const valuation = outcome.value.valuation
	return {
		dryRun,
		file,
		date: document.date ?? null,
		against: valuation === null ? null : ref(valuation.against),
		accounts,
		counts: {
			created: accounts.filter((row) => row.status === "created").length,
			exists: accounts.filter((row) => row.status === "exists").length,
		},
	}
}
