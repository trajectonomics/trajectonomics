/**
 * Step Work of this tab: the drafts this visit made, stamped with the Snapshot they started from. The people always
 * come from the current Snapshot, with the drafts' jobs applied; a Snapshot whose hashes moved on drops the drafts.
 * The edits are `start-work-actions.ts`, the write path `edit.svelte.ts`, and the focus moves `start-work-focus.ts`.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupRefusal } from "../lib/edit/setup-refusal"
import { setupAnswersOf } from "../lib/view/start/answers"
import type { IncomeDraft, PotDraft, Work } from "../lib/view/start/work"
import { workAnswersOf } from "../lib/view/start/work"
import { withJobs } from "../lib/view/start/work-rows"
import type { SetupPerson } from "../lib/view/start/you"
import { restampDrafts } from "./start-refused.js"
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

	/** Moves the drafts onto a refused save's re-read Snapshot, so a retry sends the person's answers. */
	restamp(refused: Snapshot | null, code: string | null): void {
		this.drafts = restampDrafts(this.drafts, refused, code)
	}

	/** The drafts that still belong to this Snapshot, or null before an edit or after the Snapshot moved on. */
	private live(snapshot: Snapshot): WorkDrafts | null {
		const drafts = this.drafts
		if (drafts === null) return null
		const expect = setupAnswersOf(snapshot).expect
		return drafts.contentHash === expect.contentHash &&
			drafts.householdHash === expect.householdHash
			? drafts
			: null
	}

	/** The drafts with a change applied; a Snapshot that moved on drops this visit's old drafts first. */
	edit(snapshot: Snapshot, change: (drafts: WorkDrafts) => WorkDrafts): WorkDrafts {
		const expect = setupAnswersOf(snapshot).expect
		const base = this.live(snapshot) ?? {
			contentHash: expect.contentHash,
			householdHash: expect.householdHash,
			jobs: {},
			incomes: workAnswersOf(snapshot).incomes,
			pot: undefined,
		}
		const next = change(base)
		this.drafts = next
		return next
	}

	peopleOf(snapshot: Snapshot): readonly SetupPerson[] {
		const people = setupAnswersOf(snapshot).people
		const jobs = this.live(snapshot)?.jobs
		return jobs === undefined ? people : withJobs(people, jobs)
	}

	incomesOf(snapshot: Snapshot): readonly IncomeDraft[] {
		return this.live(snapshot)?.incomes ?? workAnswersOf(snapshot).incomes
	}

	adultsOf(snapshot: Snapshot): readonly SetupPerson[] {
		return this.peopleOf(snapshot).filter((person) => person.role !== "dependent")
	}

	potModeOf(snapshot: Snapshot): "together" | "separate" {
		const pot = this.live(snapshot)?.pot
		if (pot !== undefined) return pot === null ? "together" : "separate"
		return workAnswersOf(snapshot).pot.length === 0 ? "together" : "separate"
	}

	/** The pot rows the form shows, one per adult, from the stored pot until this visit changes one. */
	potRowsOf(snapshot: Snapshot): readonly PotDraft[] {
		const pot = this.live(snapshot)?.pot
		if (pot !== undefined) return pot ?? []
		const stored = workAnswersOf(snapshot).pot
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
