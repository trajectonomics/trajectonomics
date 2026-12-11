import { PROGRAM_NAME } from "./program-name" /**
 * The two sentences a dead-end Result names the next command with, their predicate, and the
 * `UNKNOWN_ACCOUNT` sentence that quotes the same account command (ADR-0040). `init` and the
 * five reads take them from here, so no two of them can drift apart.
 */

/** The account command the account sentence quotes: the first example `traj help account add` prints. */
const ACCOUNT_COMMAND = `${PROGRAM_NAME} account add Cash --type asset --currency THB`

/** The equity account an opening balance is recorded against, named as the README sequence names it. */
const OPENING_COMMAND = `${PROGRAM_NAME} account add Opening --type equity --currency THB`

/**
 * A Result's sentence while the Ledger holds no Account. It names the opening step beside the
 * first account, so the first balance a stranger reads is the money already held less what was
 * spent, never an unexplained negative.
 */
export const ACCOUNT_HINT: string = `Run "${ACCOUNT_COMMAND}" to create your first account, then "${OPENING_COMMAND}" and "${PROGRAM_NAME} tx add --opening --from Opening --to Cash --amount <amount> --date <YYYY-MM-DD>" to record what you already held before spending from Cash.`

/** A Result's sentence while the Ledger holds an Account and no Transaction. */
export const TRANSACTION_HINT: string = `Run "${PROGRAM_NAME} tx add" to record your first transaction; it takes --date, --from, --to and --amount.`

/** `UNKNOWN_ACCOUNT`'s sentence: the chart the caller may already hold, and the way to create one. */
export const UNKNOWN_ACCOUNT_HINT: string = `Run "${PROGRAM_NAME} account list" to see the chart, or "${ACCOUNT_COMMAND}" to create one.`

/** What the predicate reads: whether the store holds each kind of row. */
export type StoredCounts = {
	readonly accounts: number
	readonly transactions: number
}

/**
 * The sentence a dead-end Result carries, or `undefined` when the store has something to show:
 * no Account → the account sentence; an Account but no Transaction → the transaction sentence.
 * A read that is empty for another reason — a filter, an `--as-of` before the record — asks this
 * of the store and gets nothing, because the store is not why it is empty.
 */
export function hintOf(counts: StoredCounts): string | undefined {
	if (counts.accounts === 0) return ACCOUNT_HINT
	if (counts.transactions === 0) return TRANSACTION_HINT
	return undefined
}

/** The result field to spread beside the values: present only when there is a sentence. */
export function hintField(hint: string | undefined): { hint?: string } {
	return hint === undefined ? {} : { hint }
}
