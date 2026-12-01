/**
 * Step Have & owe of this tab: the drafts this visit made and the listed Account ids they were last reconciled
 * against. Only an Account the Snapshot newly lists adopts the draft that made it. Nothing is stored.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupRefusal } from "../lib/edit/setup-refusal"
import { type HaveAnswers, type HaveRow, haveAnswersOf } from "../lib/view/start/have"
import { reconcileHaveDrafts } from "../lib/view/start/have-drafts"
import type { SetupOwner } from "../lib/view/start/you"
import { startAnswersOf } from "./setup-retry.svelte.js"
import { saveHave } from "./start-have-save.svelte.js"

/** What this visit changed, the hashes it started from, every key it gave out, and the ids it has seen listed. */
export interface HaveDrafts {
	readonly contentHash: string | null
	readonly householdHash: string | null
	readonly rows: readonly HaveRow[]
	readonly owners: ReadonlyMap<string, SetupOwner>
	readonly issued: readonly string[]
	/** The listed Account ids these drafts were last reconciled against. */
	readonly seen: readonly string[]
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

	private startOf(snapshot: Snapshot): HaveDrafts {
		const base = haveAnswersOf(snapshot, startAnswersOf(snapshot))
		const expect = startAnswersOf(snapshot).expect
		return {
			contentHash: expect.contentHash,
			householdHash: expect.householdHash,
			rows: base.rows,
			owners: new Map<string, SetupOwner>(),
			issued: base.rows.map((row) => row.key),
			seen: base.listed.map((row) => row.id),
		}
	}

	/** The drafts that still belong to this Snapshot, or null before an edit or after the Snapshot moved on. */
	private live(snapshot: Snapshot): HaveDrafts | null {
		const drafts = this.drafts
		if (drafts === null) return null
		const expect = startAnswersOf(snapshot).expect
		return drafts.contentHash === expect.contentHash &&
			drafts.householdHash === expect.householdHash
			? drafts
			: null
	}

	/** The drafts with the Accounts this Snapshot newly lists adopted: only a new id ever takes over a draft. */
	private adopted(drafts: HaveDrafts, snapshot: Snapshot): HaveDrafts {
		return reconcileHaveDrafts(drafts, haveAnswersOf(snapshot, startAnswersOf(snapshot)).listed)
	}

	/** The drafts with a change applied; a Snapshot that moved on starts the visit again first. */
	edit(snapshot: Snapshot, change: (drafts: HaveDrafts) => HaveDrafts): HaveDrafts {
		const live = this.live(snapshot)
		const next = change(live === null ? this.startOf(snapshot) : this.adopted(live, snapshot))
		this.drafts = next
		return next
	}

	/** The rows and owners the form draws: the Snapshot's listed Accounts, then this visit's new rows. */
	answersOf(snapshot: Snapshot): HaveAnswers {
		const base = haveAnswersOf(snapshot, startAnswersOf(snapshot))
		const live = this.live(snapshot)
		if (live === null) return base
		const drafts = this.adopted(live, snapshot)
		return {
			listed: base.listed.map((row) => ({
				...row,
				owner: drafts.owners.get(row.id) ?? row.owner,
			})),
			rows: drafts.rows,
		}
	}

	/** After a re-read: the drafts keep their keys and owner choices, stamped to the Snapshot; new Accounts adopt theirs. */
	reconcile(snapshot: Snapshot): void {
		const drafts = this.drafts
		if (drafts === null) return
		const expect = startAnswersOf(snapshot).expect
		const next = { ...this.adopted(drafts, snapshot), ...expect }
		this.drafts = next
	}

	save(snapshot: Snapshot): Promise<void> {
		return saveHave(this, snapshot)
	}

	reset(): void {
		this.drafts = null
		this.refusal = null
		this.problems = new Map()
		this.sheetOpen = false
	}
}

/** The one step Have & owe of the page. */
export const startHave = new StartHaveSession()
