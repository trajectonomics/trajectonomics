/**
 * Step Have & owe's drafts against the Accounts the ledger lists (design): a draft is adopted only by an Account the
 * Snapshot newly lists, whose trimmed name and side it holds, so a draft the person is naming survives the Accounts
 * already listed. Pure: the caller keeps the Snapshot's hashes and the keys the visit gave out.
 */
import type { HaveListedRow, HaveRow } from "./have"
import { isSent } from "./have-body"
import { tileOf } from "./tiles"
import type { SetupOwner } from "./you"

/** What the visit changed, the listed Accounts' owner choices, and the ids the drafts were last reconciled against. */
export interface HaveDraftState {
	readonly rows: readonly HaveRow[]
	readonly owners: ReadonlyMap<string, SetupOwner>
	readonly seen: readonly string[]
}

/** The key a draft and a listed Account share when they are one Account: its side and its trimmed name. */
function keyOf(side: "have" | "owe", name: string): string {
	return `${side}\u0000${name.trim()}`
}

/** The id of every Account this Snapshot newly lists, by side and name. */
function freshIds(
	drafts: HaveDraftState,
	listed: readonly HaveListedRow[],
): ReadonlyMap<string, string> {
	const seen = new Set(drafts.seen)
	return new Map(
		listed.filter((row) => !seen.has(row.id)).map((row) => [keyOf(row.side, row.name), row.id]),
	)
}

/**
 * The drafts reconciled with the Accounts the Snapshot newly lists: a draft whose trimmed name and side a new Account
 * holds is dropped, and its owner carries over to that Account's id unless the person already set one there. An
 * Account the drafts already saw never drops a draft or takes an owner, nor does one on the other side. A row no save
 * sends made no Account, so none drops it or takes its owner. A reconcile records every id the Snapshot lists now.
 */
export function reconcileHaveDrafts<T extends HaveDraftState>(
	drafts: T,
	listed: readonly HaveListedRow[],
): T {
	const fresh = freshIds(drafts, listed)
	if (fresh.size === 0) return drafts
	const owners = new Map(drafts.owners)
	const rows = drafts.rows.filter((row) => {
		const id = isSent(row) ? fresh.get(keyOf(tileOf(row.tile).side, row.name)) : undefined
		if (id === undefined) return true
		if (!owners.has(id)) owners.set(id, row.owner)
		return false
	})
	return { ...drafts, rows, owners, seen: listed.map((row) => row.id) }
}
