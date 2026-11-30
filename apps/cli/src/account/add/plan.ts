import { type AppError, isAppError } from "../../errors"
import type { AccountBatchPlanner, AccountCreated, TxPlanner } from "../../store"
import { planValues, type Valuation } from "../value/plan"
import { find } from "../value/prepare"
import type { Positioned, ValueRequest } from "../value/types"
import type { AccountAddDocument } from "./document"
import { rehint } from "./refusal"
import type { AddStatus } from "./schema"
import { rowPath } from "./shared"
import { taken } from "./validate"

export type PlanValue = { statuses: readonly AddStatus[]; valuation: Valuation | null }

/** One row is `exists` when its name, type, currency and stated parent all agree. */
function rowOf(
	document: AccountAddDocument,
	created: readonly AccountCreated[],
	parents: readonly (string | undefined)[],
	index: number,
): { status: AddStatus; entry: Positioned | undefined } | AppError {
	const row = document.accounts[index]!
	const outcome = created[index]!
	const parentId = parents[index]
	if (outcome.status === "created") {
		return {
			status: "created",
			entry:
				row.value === undefined
					? undefined
					: { index, account: row.name, date: document.date!, value: row.value },
		}
	}
	const same =
		outcome.account.type === row.type &&
		outcome.account.currency === row.currency &&
		(row.parent === undefined || outcome.account.parentId === parentId)
	if (!same) return taken(outcome.account, rowPath(index, "name"))
	return { status: "exists", entry: undefined }
}

function rowsOf(
	document: AccountAddDocument,
	created: readonly AccountCreated[],
	parents: readonly (string | undefined)[],
): { statuses: AddStatus[]; entries: Positioned[]; refusal: AppError | undefined } {
	const statuses: AddStatus[] = []
	const entries: Positioned[] = []
	let refusal: AppError | undefined
	for (const index of document.accounts.keys()) {
		const row = rowOf(document, created, parents, index)
		if (isAppError(row)) {
			refusal ??= row
			continue
		}
		statuses.push(row.status)
		if (row.entry !== undefined) entries.push(row.entry)
	}
	return { statuses, entries, refusal }
}

/** With nothing to value, only a stated against that exists is still echoed in the result. */
function noValues(
	document: AccountAddDocument,
	statuses: readonly AddStatus[],
	refusal: AppError | undefined,
): TxPlanner<PlanValue> {
	return (read) => {
		if (refusal !== undefined) return refusal
		const stated = document.against === undefined ? undefined : find(read.ledger, document.against)
		return {
			writes: [],
			value: { statuses, valuation: stated === undefined ? null : { against: stated, rows: [] } },
		}
	}
}

/**
 * Runs after every row was inserted, inside the write that will commit or roll them all back.
 * Existing rows are `exists` and their values are dropped; a conflicting name refuses the whole
 * document. Only created rows with a value become valuation entries, planned by `account value`'s
 * own code against the Ledger these inserts left (ADR-0072).
 */
export function planOf(document: AccountAddDocument): AccountBatchPlanner<PlanValue> {
	return (created, parents) => {
		const { statuses, entries, refusal } = rowsOf(document, created, parents)
		if (entries.length === 0) return noValues(document, statuses, refusal)
		const request: ValueRequest = {
			against: document.against!,
			entries,
			path: (index, field) =>
				field === "date" ? "document.date" : rowPath(index, field === "account" ? "value" : field),
			againstPath: "document.against",
			batch: true,
		}
		const valuationPlan = planValues(request)
		return (read) => {
			if (refusal !== undefined) return refusal
			const planned = valuationPlan(read)
			if (isAppError(planned)) return rehint(planned)
			return { writes: planned.writes, value: { statuses, valuation: planned.value } }
		}
	}
}
