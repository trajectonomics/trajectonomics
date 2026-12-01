/**
 * Step Work of this tab: the drafts this visit made, stamped with the Snapshot they started from. The people always
 * come from the current Snapshot, with the drafts' jobs applied to the people who still exist; a Snapshot whose hashes
 * moved on drops the drafts, so a save elsewhere is never overwritten. Nothing is stored, so a reload reads the
 * answers back from the ledger. The edits are `start-work-actions.ts`, the write path `edit.svelte.ts`, and the focus
 * moves `start-work-focus.ts`.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupRefusal } from "../lib/edit/setup-refusal"
import type { IncomeDraft, PotDraft, Work } from "../lib/view/start/work"
import { withJobs } from "../lib/view/start/work-rows"
import type { SetupPerson } from "../lib/view/start/you"
import { startAnswersOf } from "./setup-retry.svelte.js"
import { saveWork } from "./start-work-save.svelte.js"

/** What this visit changed, and the hashes of the Snapshot it started from. */
export interface WorkDrafts {
	readonly contentHash: string | null
	readonly householdHash: string | null
	/** The jobs this visit chose, by person id. */
	readonly jobs: Readonly<Record<string, Work>>
	readonly incomes: readonly IncomeDraft[]
	/** The pot as this visit holds it: undefined until one changes, null for all together. */
	readonly pot: readonly PotDraft[] | null | undefined
}

export class StartWorkSession {
	/** This visit's drafts, or null before anyone touched a job, an income or the pot. */
	private drafts = $state<WorkDrafts | null>(null)
	/** What the last Next was refused with, or null. */
	refusal = $state<SetupRefusal | null>(null)
	/** The row message an empty or zero amount left, by income id or `pot-<person>`. */
	problems = $state<ReadonlyMap<string, string>>(new Map())
	/** Whether the phone's picture sheet is open. */
	sheetOpen = $state(false)

	/** The drafts that still belong to this Snapshot, or null before an edit or after the Snapshot moved on. */
	private live(snapshot: Snapshot): WorkDrafts | null {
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
	edit(snapshot: Snapshot, change: (drafts: WorkDrafts) => WorkDrafts): WorkDrafts {
		const expect = startAnswersOf(snapshot).expect
		const base = this.live(snapshot) ?? {
			contentHash: expect.contentHash,
			householdHash: expect.householdHash,
			jobs: {},
			incomes: startAnswersOf(snapshot).incomes,
			pot: undefined,
		}
		const next = change(base)
		this.drafts = next
		return next
	}

	peopleOf(snapshot: Snapshot): readonly SetupPerson[] {
		const people = startAnswersOf(snapshot).people
		const jobs = this.live(snapshot)?.jobs
		return jobs === undefined ? people : withJobs(people, jobs)
	}

	incomesOf(snapshot: Snapshot): readonly IncomeDraft[] {
		return this.live(snapshot)?.incomes ?? startAnswersOf(snapshot).incomes
	}

	adultsOf(snapshot: Snapshot): readonly SetupPerson[] {
		return this.peopleOf(snapshot).filter((person) => person.role !== "dependent")
	}

	potModeOf(snapshot: Snapshot): "together" | "separate" {
		const pot = this.live(snapshot)?.pot
		if (pot !== undefined) return pot === null ? "together" : "separate"
		return (startAnswersOf(snapshot).pot ?? []).length === 0 ? "together" : "separate"
	}

	/** The pot rows the form shows, one per adult, from the stored pot until this visit changes one. */
	potRowsOf(snapshot: Snapshot): readonly PotDraft[] {
		const pot = this.live(snapshot)?.pot
		if (pot !== undefined) return pot ?? []
		const stored = startAnswersOf(snapshot).pot ?? []
		return this.adultsOf(snapshot).map((adult) => ({
			person: adult.id,
			amount: stored.find((entry) => entry.person === adult.id)?.amount ?? "",
		}))
	}

	save(snapshot: Snapshot): Promise<void> {
		return saveWork(this, snapshot)
	}

	/** Forgets everything, so the next visit starts from the Snapshot again. */
	reset(): void {
		this.drafts = null
		this.refusal = null
		this.problems = new Map()
		this.sheetOpen = false
	}
}

/** The one step Work of the page. */
export const startWork = new StartWorkSession()
