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
import type { HaveAnswers, HaveRow } from "./have"
import { tileOf } from "./tiles"
import { plainAmount } from "./work"
import type { SetupOwner } from "./you"

/** One Account's owner, keyed by the ledger id the write names. */
export interface AccountOwner {
	readonly account: string
	readonly person: SetupOwner
}

/** The `add-accounts` body the new rows send, at the Snapshot's As-of, with the type its tile gives it. */
export function addAccountsOf(rows: readonly HaveRow[], asOf: string): AddAccountsEdit {
	return {
		kind: "add-accounts",
		date: asOf,
		accounts: rows.map((row) => ({
			name: row.name.trim(),
			type: tileOf(row.tile).type,
			currency: "THB",
			// An asset left empty states no first value; the ledger then holds it at ฿0.
			...(plainAmount(row.value) === "" ? {} : { value: plainAmount(row.value) }),
		})),
	}
}

/** Every Account's ledger id and owner: the listed ones as read, the new ones through the name the re-read states. */
export function ownersOf(
	answers: HaveAnswers,
	idsByName: ReadonlyMap<string, string>,
): readonly AccountOwner[] {
	const listed = answers.listed.map((row) => ({ account: row.id, person: row.owner }))
	const added = answers.rows.flatMap((row) => {
		const account = idsByName.get(row.name.trim())
		return account === undefined ? [] : [{ account, person: row.owner }]
	})
	return [...listed, ...added]
}

/** The stored body with its Account owners replaced: one per Account not the holder's, and none without a partner. */
export function bodyWithAccountOwners(
	stored: SetupBody,
	owners: readonly AccountOwner[],
): SetupBody {
	const hasPartner = stored.people.some((person) => person.role === "partner")
	const accountOwners = hasPartner
		? owners.flatMap((entry) =>
				entry.person === "me" ? [] : [{ account: entry.account, person: entry.person }],
			)
		: []
	return { ...stored, accountOwners }
}

/** The Flow ids and household the save states, so a CLI refusal's path names its row. */
export function haveWrittenOf(body: SetupBody): SetupWritten {
	return {
		plan: { flows: setupFlowIds(body).map((id) => ({ id })) },
		household: setupHousehold(body),
	}
}
