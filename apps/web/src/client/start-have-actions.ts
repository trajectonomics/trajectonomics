/**
 * Step Have & owe's edits, apart from its state so each source file stays short: one listed Account's owner, and the
 * new rows a person adds, changes and removes. Nothing is written here.
 */
import type { Snapshot } from "../lib/contract"
import { accountsView } from "../lib/view/start/accounts"
import type { HaveRow } from "../lib/view/start/have"
import { defaultName, type TileId } from "../lib/view/start/tiles"
import type { SetupOwner } from "../lib/view/start/you"
import type { StartHaveSession } from "./start-have.svelte.js"

/** One edit of a new row: a field the caller leaves out is unchanged. */
export interface HaveChange {
	readonly name?: string
	readonly value?: string
	readonly owner?: SetupOwner
}

/** The next local key, counting every key this visit gave out so a removed row's number is never reused. */
export function nextHaveKey(rows: readonly HaveRow[], issued: readonly string[]): string {
	let highest = 0
	for (const key of [...rows.map((row) => row.key), ...issued]) {
		const found = /^have-(\d+)$/.exec(key)
		if (found !== null) highest = Math.max(highest, Number(found[1]))
	}
	return `have-${highest + 1}`
}

/** Adds an empty row from a tile, answering the key it took so the form can put the caret in its name. */
export function addHaveRow(session: StartHaveSession, snapshot: Snapshot, tile: TileId): string {
	session.refusal = null
	session.problems = new Map()
	let added = "have-1"
	session.edit(snapshot, (drafts) => {
		const key = nextHaveKey(drafts.rows, drafts.issued)
		added = key
		const names = [
			...accountsView(snapshot).names,
			...drafts.rows.map((row) => ({ name: row.name.trim(), archived: false })),
		]
		const row: HaveRow = { key, tile, name: defaultName(tile, names), value: "", owner: "me" }
		return { ...drafts, issued: [...drafts.issued, key], rows: [...drafts.rows, row] }
	})
	return added
}

/** One new row changed. */
export function setHaveRow(
	session: StartHaveSession,
	snapshot: Snapshot,
	key: string,
	change: HaveChange,
): void {
	session.refusal = null
	session.problems = new Map([...session.problems].filter(([one]) => one !== key))
	session.edit(snapshot, (drafts) => ({
		...drafts,
		rows: drafts.rows.map((row) => (row.key === key ? { ...row, ...change } : row)),
	}))
}

/** A new row removed. */
export function removeHaveRow(session: StartHaveSession, snapshot: Snapshot, key: string): void {
	session.refusal = null
	session.edit(snapshot, (drafts) => ({
		...drafts,
		rows: drafts.rows.filter((row) => row.key !== key),
	}))
	session.problems = new Map([...session.problems].filter(([one]) => one !== key))
}

/** One listed Account's owner, kept by its ledger id. */
export function setHaveOwner(
	session: StartHaveSession,
	snapshot: Snapshot,
	id: string,
	owner: SetupOwner,
): void {
	session.refusal = null
	session.edit(snapshot, (drafts) => ({
		...drafts,
		owners: new Map([...drafts.owners, [id, owner]]),
	}))
}
