/**
 * Step Have & owe of this tab: the drafts this visit made, stamped with the Snapshot they started from. The ledger's
 * Accounts always come from the current Snapshot; a Snapshot whose hashes moved on drops the drafts. Nothing is stored.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupRefusal } from "../lib/edit/setup-refusal"
import { accountsView } from "../lib/view/start/accounts"
import { setupAnswersOf } from "../lib/view/start/answers"
import { type HaveAnswers, type HaveRow, haveAnswersOf } from "../lib/view/start/have"
import type { SetupOwner } from "../lib/view/start/you"
import { saveHave } from "./start-have-save.svelte.js"

/** What this visit changed, the hashes it started from, and every key it gave out. */
export interface HaveDrafts {
	readonly contentHash: string | null
	readonly householdHash: string | null
	readonly rows: readonly HaveRow[]
	/** The listed Accounts' owner choices by ledger id. */
	readonly owners: ReadonlyMap<string, SetupOwner>
	readonly issued: readonly string[]
}

export class StartHaveSession {
	private drafts = $state<HaveDrafts | null>(null)
	/** What the last Next was refused with, or null. */
	refusal = $state<SetupRefusal | null>(null)
	/** The row message a name or amount problem left, by row key. */
	problems = $state<ReadonlyMap<string, string>>(new Map())
	/** Whether the phone's picture sheet is open. */
	sheetOpen = $state(false)

	/** The drafts that still belong to this Snapshot, or null before an edit or after the Snapshot moved on. */
	private live(snapshot: Snapshot): HaveDrafts | null {
		const drafts = this.drafts
		if (drafts === null) return null
		const expect = setupAnswersOf(snapshot).expect
		return drafts.contentHash === expect.contentHash &&
			drafts.householdHash === expect.householdHash
			? drafts
			: null
	}

	/** The drafts with a change applied; a Snapshot that moved on drops this visit's old drafts first. */
	edit(snapshot: Snapshot, change: (drafts: HaveDrafts) => HaveDrafts): HaveDrafts {
		const expect = setupAnswersOf(snapshot).expect
		const live = this.live(snapshot)
		const rows = live?.rows ?? haveAnswersOf(snapshot).rows
		const base = live ?? {
			contentHash: expect.contentHash,
			householdHash: expect.householdHash,
			rows,
			owners: new Map<string, SetupOwner>(),
			issued: rows.map((row) => row.key),
		}
		const next = change(base)
		this.drafts = next
		return next
	}

	/** The rows and owners the form draws: the Snapshot's listed Accounts, then this visit's new rows. */
	answersOf(snapshot: Snapshot): HaveAnswers {
		const base = haveAnswersOf(snapshot)
		const drafts = this.live(snapshot)
		if (drafts === null) return base
		return {
			listed: base.listed.map((row) => ({
				...row,
				owner: drafts.owners.get(row.id) ?? row.owner,
			})),
			rows: drafts.rows,
		}
	}

	/** After `add-accounts`: the new rows are the ledger's, and their owners follow the ids the re-read states. */
	adoptAdded(snapshot: Snapshot, added: readonly HaveRow[]): void {
		const ids = new Map(accountsView(snapshot).rows.map((row) => [row.name, row.id]))
		const drafts = this.drafts
		const owners = new Map(drafts?.owners ?? [])
		for (const row of added) {
			const id = ids.get(row.name.trim())
			if (id !== undefined) owners.set(id, row.owner)
		}
		const expect = setupAnswersOf(snapshot).expect
		this.drafts = {
			contentHash: expect.contentHash,
			householdHash: expect.householdHash,
			rows: [],
			owners,
			issued: drafts?.issued ?? [],
		}
	}

	/** Keeps the drafts' stamps on a Snapshot a refused save re-read, so the owner choices stay live. */
	restamp(snapshot: Snapshot): void {
		const drafts = this.drafts
		if (drafts === null) return
		const expect = setupAnswersOf(snapshot).expect
		this.drafts = {
			...drafts,
			contentHash: expect.contentHash,
			householdHash: expect.householdHash,
		}
	}

	save(snapshot: Snapshot): Promise<void> {
		return saveHave(this, snapshot)
	}

	/** Forgets everything, so the next visit starts from the Snapshot again. */
	reset(): void {
		this.drafts = null
		this.refusal = null
		this.problems = new Map()
		this.sheetOpen = false
	}
}

/** The one step Have & owe of the page. */
export const startHave = new StartHaveSession()
