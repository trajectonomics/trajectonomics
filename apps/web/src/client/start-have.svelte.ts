/**
 * Step Have & owe of this tab: the drafts this visit made, stamped with the Snapshot they started from. The ledger's
 * Accounts always come from the current Snapshot; a draft whose name a listed Account now holds is dropped, and its
 * owner choice moves to that Account. Nothing is stored.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupRefusal } from "../lib/edit/setup-refusal"
import { setupAnswersOf } from "../lib/view/start/answers"
import { type HaveAnswers, type HaveRow, haveAnswersOf } from "../lib/view/start/have"
import { reconcileHaveDrafts } from "../lib/view/start/have-drafts"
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
	/** The row messages a name or amount problem left, by row key. */
	problems = $state<ReadonlyMap<string, { readonly name?: string; readonly value?: string }>>(
		new Map(),
	)
	/** Whether the phone's picture sheet is open. */
	sheetOpen = $state(false)

	/** The drafts that still belong to this Snapshot, reconciled with the Accounts it lists. */
	private live(snapshot: Snapshot): HaveDrafts | null {
		const drafts = this.drafts
		if (drafts === null) return null
		const expect = setupAnswersOf(snapshot).expect
		if (
			drafts.contentHash !== expect.contentHash ||
			drafts.householdHash !== expect.householdHash
		) {
			return null
		}
		const reconciled = reconcileHaveDrafts(drafts, haveAnswersOf(snapshot).listed)
		return reconciled === drafts
			? drafts
			: { ...drafts, rows: reconciled.rows, owners: reconciled.owners }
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

	/**
	 * After a re-read: the drafts keep their keys and owner choices, stamped to the Snapshot, and every Account it
	 * now lists takes over the draft that made it. The one reconcile, for a landed add and a refused save-setup alike.
	 */
	reconcile(snapshot: Snapshot): void {
		const drafts = this.drafts
		if (drafts === null) return
		const expect = setupAnswersOf(snapshot).expect
		const reconciled = reconcileHaveDrafts(drafts, haveAnswersOf(snapshot).listed)
		this.drafts = {
			...drafts,
			contentHash: expect.contentHash,
			householdHash: expect.householdHash,
			rows: reconciled.rows,
			owners: reconciled.owners,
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
