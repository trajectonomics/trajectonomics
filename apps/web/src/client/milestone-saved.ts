import type { ErrorBody, HouseholdDocument, ScenarioShow } from "../lib/contract"
import { editSession } from "./edit.svelte.js"
import { currentSnapshot } from "./snapshot.svelte.js"

/** What the form shows after a save: whether it is done, and the refusal in its own words when it is not. */
export interface MilestoneSaved {
	readonly done: boolean
	readonly failure: ErrorBody | null
	readonly message: string | null
	/** A sentence for the whole form, when a put-back of the plan is what the save could not finish. */
	readonly general?: string
	/** The household the save's household write sent, which a refusal's path indexes; null when it sent none. */
	readonly sent?: HouseholdDocument | null
}

export const SAVED: MilestoneSaved = { done: true, failure: null, message: null }

/** The refusal the last Edit stated, in the form's shape, with the household it was about. */
export function refusalOf(sent: HouseholdDocument | null = null): MilestoneSaved {
	return { done: false, failure: editSession.failure, message: editSession.error, sent }
}

/** The plan the Snapshot now holds, or null when the read that answers the write did not hold one. */
export function shownPlan(name: string): ScenarioShow | null {
	const state = currentSnapshot()
	if (state.status !== "ready") return null
	const read = state.snapshot.reads.documents[name]
	return read?.ok === true ? read.data : null
}

/** The sentence a save shows when the plan write landed but its ages could not be set. */
export function agesNotSet(): MilestoneSaved {
	return {
		done: false,
		failure: null,
		message: null,
		general: "The milestone was saved, but its ages were not set. Reload to see the plan as it is.",
	}
}

/** The sentence a save shows when another change reached the household before the ages this save removed could go back. */
export function agesNotRestored(): MilestoneSaved {
	return {
		done: false,
		failure: null,
		message: null,
		general:
			"The plan was put back, but its household changed meanwhile, so the ages this save removed were not put back. Reload to see the plan as it is.",
	}
}
