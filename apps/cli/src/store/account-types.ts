import type { AccountType } from "@trajectonomics/core/ledger"
import type { AppError } from "../errors"
import type { AccountRow } from "./rows"
import type { TxPlanner } from "./tx-planning"
import type { TxAdded } from "./tx-types"
import type { WriteOptions } from "./types"

export type NewAccount = { name: string; type: AccountType; currency: string; parentId?: string }
/** A document row before its parent's name has been resolved to an id inside the write. */
export type NewAccountRef = {
	name: string
	type: AccountType
	currency: string
	parent?: string | undefined
}
export type AccountCreated =
	| { status: "created"; account: AccountRow }
	| { status: "name_taken"; account: AccountRow }
export type AccountClosed =
	| { status: "archived" | "already_archived"; account: AccountRow }
	| { status: "not_found" }
export type AccountDeleted =
	| { status: "deleted" | "has_postings" | "has_children"; account: AccountRow }
	| { status: "not_found" }

/** What the batch wrote: each row's outcome, the parent id it resolved, and the planned valuations. */
export type AccountBatchWrite<T> = {
	created: readonly AccountCreated[]
	parents: readonly (string | undefined)[]
	value: T
	written: readonly TxAdded[]
}

/** Derives transactions from the Ledger the account inserts left, with each row's outcome in hand. */
export type AccountBatchPlanner<T> = (
	created: readonly AccountCreated[],
	parents: readonly (string | undefined)[],
) => TxPlanner<T>

export interface AccountBatch {
	/**
	 * Creates every account and appends the transactions `plan` derives, in one IMMEDIATE
	 * transaction that reads the Ledger after the inserts. Any refusal rolls the whole write back.
	 */
	createAccountsWithValues<T>(
		inputs: readonly NewAccountRef[],
		pathFor: (index: number, field: string) => string,
		plan: AccountBatchPlanner<T>,
		options?: WriteOptions,
	): AccountBatchWrite<T> | AppError
}
