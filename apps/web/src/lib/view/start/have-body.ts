/**
 * The answers a step Have & owe save sends (design): one `add-accounts` body from the new rows, then one `save-setup`
 * body whose Account owners name the ledger ids. Pure: the answers in, the bodies out, and an unchanged save builds
 * the stored body exactly.
 */
import type { AddAccountsEdit } from "../../edit/add-accounts"
import { setupFlowIds } from "../../edit/setup-document"
import type { SetupBody } from "../../edit/setup-edit"
import { setupHousehold } from "../../edit/setup-household"
import type { SetupWritten } from "../../edit/setup-refusal"
import { typedAmount } from "../plan-items/form"
import type { HaveAnswers, HaveRow } from "./have"
import { tileOf } from "./tiles"
import type { SetupOwner } from "./you"

/** One Account's owner, keyed by the ledger id the write names. */
export interface AccountOwner {
	readonly account: string
	readonly person: SetupOwner
}

/**
 * Whether a save sends this new row: every row but the Bank account prompt whose amount is left empty. A row that is
 * not sent takes no part in the save: no name clash, no owner, no reconcile. Any typed text, readable or not, sends
 * the prompt, so the local rules check it.
 */
export function isSent(row: HaveRow): boolean {
	return row.placeholder !== true || row.value.trim() !== ""
}

/** The rows `add-accounts` sends. */
export function rowsToSend(rows: readonly HaveRow[]): readonly HaveRow[] {
	return rows.filter(isSent)
}

/** One row's amount as the decimal string the CLI reads, or "" when the row states none. */
function plainValue(row: HaveRow): string {
	return typedAmount(row.value) ?? ""
}

/** The accounts a body states, each with the type its tile gives it and only a typed value. */
function accountsToSend(rows: readonly HaveRow[]): AddAccountsEdit["accounts"] {
	return rowsToSend(rows).map((row) => {
		const value = plainValue(row)
		return {
			name: row.name.trim(),
			type: tileOf(row.tile).type,
			currency: "THB" as const,
			// An asset left empty states no first value; the ledger then holds it at ฿0.
			...(value === "" ? {} : { value }),
		}
	})
}

/**
 * The `add-accounts` body the new rows send, at the Snapshot's As-of, or null when the only rows are untouched Bank
 * account prompts: Next on a form nobody touched writes nothing.
 */
export function addAccountsOf(rows: readonly HaveRow[], asOf: string): AddAccountsEdit | null {
	const accounts = accountsToSend(rows)
	return accounts.length === 0 ? null : { kind: "add-accounts", date: asOf, accounts }
}

/**
 * Whether the built document prepends its Opening balances row, which shifts every account path by one: the one
 * condition both the body and a refusal's row mapping read.
 */
export function prependsOpening(rows: readonly HaveRow[]): boolean {
	return accountsToSend(rows).some((row) => row.value !== undefined)
}

/** Every Account's ledger id and owner: the listed ones as read, the sent rows through the name the re-read states. */
export function ownersOf(
	answers: HaveAnswers,
	idsByName: ReadonlyMap<string, string>,
): readonly AccountOwner[] {
	const listed = answers.listed.map((row) => ({ account: row.id, person: row.owner }))
	const added = rowsToSend(answers.rows).flatMap((row) => {
		const account = idsByName.get(row.name.trim())
		return account === undefined ? [] : [{ account, person: row.owner }]
	})
	return [...listed, ...added]
}

/** The account ids' order, numeric where the ids are numbers and by the id's own bytes otherwise. */
function byAccount(left: AccountOwner, right: AccountOwner): number {
	const a = Number(left.account)
	const b = Number(right.account)
	if (Number.isFinite(a) && Number.isFinite(b)) return a - b
	return left.account < right.account ? -1 : left.account > right.account ? 1 : 0
}

/** Whether two owner lists state the same id→owner pairs, whatever their order. */
function samePairs(stored: readonly AccountOwner[], wanted: readonly AccountOwner[]): boolean {
	if (stored.length !== wanted.length) return false
	const pairs = new Set(stored.map((entry) => `${entry.account}\u0000${entry.person}`))
	return wanted.every((entry) => pairs.has(`${entry.account}\u0000${entry.person}`))
}

/**
 * The stored body with its Account owners replaced: one per Account not the holder's, and none without a partner.
 * An unchanged set returns the stored array exactly; a changed one is ordered by account id, so the same answers
 * always build the same body.
 */
export function bodyWithAccountOwners(
	stored: SetupBody,
	owners: readonly AccountOwner[],
): SetupBody {
	const hasPartner = stored.people.some((person) => person.role === "partner")
	const wanted = hasPartner ? owners.filter((entry) => entry.person !== "me") : []
	if (samePairs(stored.accountOwners, wanted)) return stored
	return { ...stored, accountOwners: [...wanted].sort(byAccount) }
}

/** The Flow ids and household the save states, so a CLI refusal's path names its row. */
export function haveWrittenOf(body: SetupBody): SetupWritten {
	return {
		plan: { flows: setupFlowIds(body).map((id) => ({ id })) },
		household: setupHousehold(body),
	}
}
