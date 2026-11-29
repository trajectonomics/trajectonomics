/** The month's sheet: a preview shows only while it covers the draft on screen. */
import type { ImportResult } from "../lib/contract"
import type { PreviewAnswer } from "../lib/edit/answer"
import type { RecordActualsEdit } from "../lib/edit/record-actuals"
import { actualsOf } from "../lib/view/check-in/actuals"
import { actualsRefusal } from "../lib/view/check-in/actuals-refusal"
import {
	type ActualsProblems,
	type ActualsSheet,
	NO_ACTUALS_PROBLEMS,
	type SentEntry,
} from "../lib/view/check-in/actuals-types"
import { editSession } from "./edit.svelte.js"

/** The dry run's answer, with the key of the draft it covered. */
export interface Previewed {
	readonly answer: PreviewAnswer
	readonly key: string
}

/** A key of the non-blank draft only: a space or a different account changes it, a blank row does not. */
function draftKey(against: string, amounts: Readonly<Record<string, string>>): string {
	return JSON.stringify([
		against,
		Object.entries(amounts)
			.filter(([, typed]) => typed.trim() !== "")
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
	])
}

export class ActualsSession {
	open = $state(false)
	against = $state("")
	amounts = $state<Record<string, string>>({})
	problems = $state<ActualsProblems>(NO_ACTUALS_PROBLEMS)
	previewed = $state<Previewed | null>(null)
	/** What the write stated, as the CLI stated it; null until one ran. */
	saved = $state<ImportResult | null>(null)
	private sent: readonly SentEntry[] = []
	private edit: RecordActualsEdit | null = null

	/** True only while the preview covers what is on the form now. */
	readonly previewShown = $derived(
		this.previewed !== null && this.previewed.key === draftKey(this.against, this.amounts),
	)

	show(): void {
		this.open = true
	}

	/** Asks traj for the dry run. A refusal is shown on its rows; nothing is written. */
	async check(sheet: ActualsSheet): Promise<void> {
		const built = actualsOf({ against: this.against, amounts: this.amounts }, sheet)
		editSession.clear()
		this.previewed = null
		if (!built.ok) {
			this.problems = built.problems
			return
		}
		this.sent = built.sent
		this.edit = built.edit
		this.problems = NO_ACTUALS_PROBLEMS
		const key = draftKey(this.against, this.amounts)
		const answer = await editSession.preview({ ...built.edit, preview: true })
		if (key !== draftKey(this.against, this.amounts)) return
		if (answer === null) {
			this.problems = {
				rows: {},
				general: "Another change is still running. Try again in a moment.",
			}
			return
		}
		if (!answer.ok) {
			this.problems = actualsRefusal(answer.error, this.sent)
			return
		}
		this.previewed = { answer, key }
	}

	async save(): Promise<void> {
		if (this.edit === null || !this.previewShown) return
		const ran = await editSession.run(this.edit, "record-actuals")
		if (ran) {
			this.saved = editSession.imported
			return
		}
		const failure = editSession.failure
		this.problems = failure
			? actualsRefusal(failure, this.sent)
			: { rows: {}, general: editSession.error ?? "Nothing was saved." }
	}

	back(): void {
		this.previewed = null
	}

	/** Closes the sheet. A saved month is forgotten so a later one starts empty. */
	close(): void {
		this.open = false
		if (this.saved === null) return
		this.against = ""
		this.amounts = {}
		this.saved = null
		this.previewed = null
		this.edit = null
		this.problems = NO_ACTUALS_PROBLEMS
	}
}

export const actualsSession = new ActualsSession()
