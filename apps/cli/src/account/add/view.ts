import {
	type AccountBatchWrite,
	type AccountRow,
	formatMinorUnits,
	type TxAdded,
} from "../../store"
import { viewTransactionBody } from "../../tx/view"
import type { AccountAddDocument } from "./document"
import type { PlanValue } from "./plan"
import type {
	AccountsResult,
	AddAccountRef,
	AddAccountRow,
	AddStatus,
	AddTransaction,
	AddValueRow,
} from "./schema"

/** The ids this document minted; only under --dry-run are they hidden from the result. */
function mintedIds(outcome: AccountBatchWrite<PlanValue>): ReadonlySet<string> {
	return new Set(
		outcome.created.flatMap((row) => (row.status === "created" ? [row.account.id] : [])),
	)
}

function addedRef(row: AccountRow, minted: ReadonlySet<string> | undefined): AddAccountRef {
	return { id: minted?.has(row.id) ? null : row.id, name: row.name }
}

function addedTransaction(
	written: TxAdded,
	minted: ReadonlySet<string> | undefined,
): AddTransaction {
	const body = viewTransactionBody(written, minted !== undefined)
	return {
		...body,
		postings: body.postings.map((posting) => ({
			...posting,
			accountId: minted?.has(posting.accountId) ? null : posting.accountId,
		})),
	}
}

/** What one row's optional value did; an existing row's value is always skipped. */
function valueRowOf(
	row: AccountAddDocument["accounts"][number],
	index: number,
	status: AddStatus,
	outcome: AccountBatchWrite<PlanValue>,
	minted: ReadonlySet<string> | undefined,
): AddValueRow | null {
	if (row.value === undefined) return null
	if (status === "exists") return { status: "skipped", amount: "0.00", transaction: null }
	const valued = outcome.value.valuation?.rows.find((entry) => entry.index === index)
	const written =
		valued === undefined || valued.write === null ? undefined : outcome.written[valued.write]
	return {
		status: written === undefined ? "unchanged" : "added",
		amount: formatMinorUnits(valued?.difference ?? 0, row.currency),
		transaction: written === undefined ? null : addedTransaction(written, minted),
	}
}

/** One row per input row, with its valuation's written amount and Transaction beside it. */
export function viewAccounts(
	outcome: AccountBatchWrite<PlanValue>,
	document: AccountAddDocument,
	file: string,
	dryRun: boolean,
): AccountsResult {
	const minted = dryRun ? mintedIds(outcome) : undefined
	const accounts: AddAccountRow[] = document.accounts.map((row, index) => {
		const stored = outcome.created[index]!
		const status: AddStatus = stored.status === "created" ? "created" : "exists"
		return {
			index,
			name: row.name,
			id: status === "created" && dryRun ? null : stored.account.id,
			status,
			value: valueRowOf(row, index, status, outcome, minted),
		}
	})
	const valuation = outcome.value.valuation
	return {
		dryRun,
		file,
		date: document.date ?? null,
		against: valuation === null ? null : addedRef(valuation.against, minted),
		accounts,
		counts: {
			created: accounts.filter((row) => row.status === "created").length,
			exists: accounts.filter((row) => row.status === "exists").length,
		},
	}
}
