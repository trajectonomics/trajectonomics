/**
 * Applies an Edit's answer to the page's write state: the Snapshot it answered, a refusal kept with its form, or what
 * a write stated beside it. A refused `save-setup` also keeps the answers it sent for the retry (web ADR 0053).
 */
import type { Snapshot } from "../lib/contract"
import type { EditInput } from "../lib/edit/edit"
import type { EditOutcome } from "../lib/edit/outcome"
import { showDropped } from "./dropped-anchors.svelte.js"
import type { EditState } from "./edit-state.svelte.js"
import { forgetRetryBase, keepRefusedAnswers } from "./setup-retry.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"

/** The Snapshot a step's save was built from, and whether its drafts were live for it. */
export interface SentFrom {
	readonly snapshot: Snapshot
	readonly live: boolean
}

/** Applies one Edit outcome to the state. Returns true when the Edit ran. */
export function settleEdit(
	state: EditState,
	outcome: EditOutcome,
	plan: string | null,
	edit: EditInput,
	sentFrom?: SentFrom,
): boolean {
	if (outcome.kind === "unreadable") {
		state.error = "The Dashboard could not read the answer to the Edit."
		return false
	}
	// A refused save-setup carries the Snapshot read after its partial writes, so a retry sends their hashes.
	if (outcome.snapshot !== null) replaceSnapshot(outcome.snapshot)
	if (outcome.kind === "refused") {
		state.failure = outcome.error
		state.refusedWrote = outcome.wrote
		if (sentFrom !== undefined) keepRefusedAnswers(edit, sentFrom.snapshot, outcome, sentFrom.live)
		// A plan that moved on has its own sentence and a Reload action; no form repeats the CLI's text.
		if (outcome.error.code === "scenario_changed") state.stale = true
		else state.error = outcome.error.message
		return false
	}
	state.refusedWrote = false
	if (edit.kind === "save-setup") forgetRetryBase()
	state.result = outcome.result
	state.imported = outcome.imported
	showDropped(plan, outcome)
	state.savedUnread = outcome.snapshot === null
	if (state.savedUnread) state.landings += 1
	return true
}
