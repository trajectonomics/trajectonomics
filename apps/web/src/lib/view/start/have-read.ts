/**
 * Step Have & owe's read-back (design): the open asset and liability Accounts the ledger already holds, with the CLI's
 * own value and the owner the stored answers state, and the Bank account prompt a ledger with no asset opens on. Pure.
 */
import type { Snapshot } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { accountsView } from "./accounts"
import type { HaveAnswers, HaveListedRow, HaveRow } from "./have"
import { defaultName } from "./tiles"
import type { SetupOwner } from "./you"

/** One listed Account, its side from its type and its owner from the stored household. */
function listedRows(
	snapshot: Snapshot,
	owners: ReadonlyMap<string, SetupOwner>,
): readonly HaveListedRow[] {
	return accountsView(snapshot).rows.map((row) => ({
		id: row.id,
		name: row.name,
		side: row.type === "liability" ? "owe" : "have",
		amount: row.amount,
		owner: owners.get(row.id) ?? "me",
	}))
}

/** The Bank account row a ledger with no asset Account opens on, so the first value has somewhere to go. */
function openingRow(snapshot: Snapshot): HaveRow {
	return {
		key: "have-1",
		tile: "bank",
		name: defaultName("bank", accountsView(snapshot).names),
		value: "",
		owner: "me",
		placeholder: true,
	}
}

/**
 * The rows a setup plan reads back, or the empty rows a fresh one starts from. `body` is the answers the page reads
 * (`startAnswersOf`, so a refused save's kept owners reach this step, web ADR 0053).
 */
export function haveAnswersOf(snapshot: Snapshot, body: SetupBody): HaveAnswers {
	const owners = new Map(body.accountOwners.map((entry) => [entry.account, entry.person]))
	const listed = listedRows(snapshot, owners)
	const rows = listed.some((row) => row.side === "have") ? [] : [openingRow(snapshot)]
	return { listed, rows }
}
