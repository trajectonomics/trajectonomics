/**
 * Step Spending of this tab: the drafts this visit made, stamped with the Snapshot they started from. The rows always
 * come from the current Snapshot until an edit; a Snapshot whose hashes moved on drops the drafts. Nothing is stored.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupRefusal } from "../lib/edit/setup-refusal"
import { type SpendAnswers, spendAnswersOf } from "../lib/view/start/spend"
import { startAnswersOf } from "./setup-retry.svelte.js"
import { saveSpend } from "./start-spend-save.svelte.js"

/** What this visit changed, the hashes it started from, and every id it gave out. */
export interface SpendDrafts {
	readonly contentHash: string | null
	readonly householdHash: string | null
	readonly answers: SpendAnswers
	readonly issued: readonly `out-${number}`[]
}

export class StartSpendSession {
	private drafts = $state<SpendDrafts | null>(null)
	/** What the last Next was refused with, or null. */
	refusal = $state<SetupRefusal | null>(null)
	/** The row message an empty or zero amount left, by row id. */
	problems = $state<ReadonlyMap<string, string>>(new Map())
	/** Whether the phone's picture sheet is open. */
	sheetOpen = $state(false)

	/** The drafts that still belong to this Snapshot, or null before an edit or after the Snapshot moved on. */
	private live(snapshot: Snapshot): SpendDrafts | null {
		const drafts = this.drafts
		if (drafts === null) return null
		const expect = startAnswersOf(snapshot).expect
		return drafts.contentHash === expect.contentHash &&
			drafts.householdHash === expect.householdHash
			? drafts
			: null
	}

	/** Whether this visit's drafts belong to the Snapshot a save is sent from, so the save sends what the person had. */
	draftsLive(snapshot: Snapshot): boolean {
		return this.drafts === null || this.live(snapshot) !== null
	}

	/** The drafts with a change applied; a Snapshot that moved on drops this visit's old drafts first. */
	edit(snapshot: Snapshot, change: (drafts: SpendDrafts) => SpendDrafts): SpendDrafts {
		const expect = startAnswersOf(snapshot).expect
		const base = this.live(snapshot) ?? {
			contentHash: expect.contentHash,
			householdHash: expect.householdHash,
			answers: spendAnswersOf(snapshot, startAnswersOf(snapshot)),
			issued: [],
		}
		const next = change(base)
		this.drafts = next
		return next
	}

	answersOf(snapshot: Snapshot): SpendAnswers {
		return this.live(snapshot)?.answers ?? spendAnswersOf(snapshot, startAnswersOf(snapshot))
	}

	/** Every id this visit gave out, so a removed row's number is never reused. */
	issuedOf(snapshot: Snapshot): readonly `out-${number}`[] {
		return this.live(snapshot)?.issued ?? []
	}

	save(snapshot: Snapshot): Promise<void> {
		return saveSpend(this, snapshot)
	}

	/** Forgets everything, so the next visit starts from the Snapshot again. */
	reset(): void {
		this.drafts = null
		this.refusal = null
		this.problems = new Map()
		this.sheetOpen = false
	}
}

/** The one step Spending of the page. */
export const startSpend = new StartSpendSession()
