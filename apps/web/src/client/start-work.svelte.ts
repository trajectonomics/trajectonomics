/**
 * Step Work of this tab: the people with their jobs, the income rows and the pot the form shows, read from the
 * Snapshot until this visit changes one. Nothing is stored, so a reload reads the answers back from the ledger. The
 * edits are `start-work-actions.ts`, the write path `edit.svelte.ts`, and the focus moves `start-work-focus.ts`.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupRefusal } from "../lib/edit/setup-refusal"
import { setupAnswersOf } from "../lib/view/start/answers"
import type { IncomeDraft, PotDraft } from "../lib/view/start/work"
import { workAnswersOf } from "../lib/view/start/work"
import type { SetupPerson } from "../lib/view/start/you"
import { saveWork } from "./start-work-save.svelte.js"

export class StartWorkSession {
	/** The people as this visit has them, or null before anyone touched a job: the Snapshot's answers then. */
	people = $state<readonly SetupPerson[] | null>(null)
	/** The income rows as this visit has them, or null before any edit. */
	incomes = $state<readonly IncomeDraft[] | null>(null)
	/** The pot as this visit has it: undefined before any edit, null for all together. */
	pot = $state<readonly PotDraft[] | null | undefined>(undefined)
	/** What the last Next was refused with, or null. */
	refusal = $state<SetupRefusal | null>(null)
	/** The row message an empty or zero amount left, by income id or `pot-<person>`. */
	problems = $state<ReadonlyMap<string, string>>(new Map())
	/** Whether the phone's picture sheet is open. */
	sheetOpen = $state(false)

	peopleOf(snapshot: Snapshot): readonly SetupPerson[] {
		return this.people ?? setupAnswersOf(snapshot).people
	}

	incomesOf(snapshot: Snapshot): readonly IncomeDraft[] {
		return this.incomes ?? workAnswersOf(snapshot).incomes
	}

	adultsOf(snapshot: Snapshot): readonly SetupPerson[] {
		return this.peopleOf(snapshot).filter((person) => person.role !== "dependent")
	}

	potModeOf(snapshot: Snapshot): "together" | "separate" {
		if (this.pot !== undefined) return this.pot === null ? "together" : "separate"
		return workAnswersOf(snapshot).pot.length === 0 ? "together" : "separate"
	}

	/** The pot rows the form shows, one per adult, from the stored pot until this visit changes one. */
	potRowsOf(snapshot: Snapshot): readonly PotDraft[] {
		const adults = this.adultsOf(snapshot)
		if (this.pot !== undefined) return this.pot ?? []
		const stored = workAnswersOf(snapshot).pot
		return adults.map((adult) => ({
			person: adult.id,
			amount: stored.find((entry) => entry.person === adult.id)?.amount ?? "",
		}))
	}

	save(snapshot: Snapshot): Promise<void> {
		return saveWork(this, snapshot)
	}

	/** Forgets everything, so the next visit starts from the Snapshot again. */
	reset(): void {
		this.people = null
		this.incomes = null
		this.pot = undefined
		this.refusal = null
		this.problems = new Map()
		this.sheetOpen = false
	}
}

/** The one step Work of the page. */
export const startWork = new StartWorkSession()
