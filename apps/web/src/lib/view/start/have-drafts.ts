/**
 * Step Have & owe's drafts against the Accounts the ledger lists (design): a draft whose name an Account now holds was
 * written, so it is dropped and its owner choice moves to that Account's id. Pure: the caller keeps the Snapshot's
 * hashes and the keys the visit gave out.
 */
import type { HaveListedRow, HaveRow } from "./have"
import type { SetupOwner } from "./you"

/** What the visit changed: its new rows, and the listed Accounts' owner choices by ledger id. */
export interface HaveDraftState {
	readonly rows: readonly HaveRow[]
	readonly owners: ReadonlyMap<string, SetupOwner>
}

/**
 * The drafts reconciled with the listed Accounts: a row whose trimmed name equals an open Account's name is dropped,
 * and its owner carries over to that Account's id unless the person already set one there.
 */
export function reconcileHaveDrafts(
	drafts: HaveDraftState,
	listed: readonly HaveListedRow[],
): HaveDraftState {
	if (drafts.rows.length === 0) return drafts
	const idByName = new Map(listed.map((row) => [row.name.trim(), row.id]))
	const owners = new Map(drafts.owners)
	const rows = drafts.rows.filter((row) => {
		const id = idByName.get(row.name.trim())
		if (id === undefined) return true
		if (!owners.has(id)) owners.set(id, row.owner)
		return false
	})
	return rows.length === drafts.rows.length ? drafts : { rows, owners }
}
