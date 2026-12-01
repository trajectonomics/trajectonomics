/**
 * Step Tax's one `save-setup` (design H §4): the kind of every income and each optional amount is checked locally, the
 * body is checked, and a refusal stays on its field or above Next. The write path is `edit.svelte.ts`.
 */
import { goto } from "$app/navigation"
import type { Snapshot } from "../lib/contract"
import { setupFlowIds } from "../lib/edit/setup-document"
import { type SetupBody, setupEditSchema } from "../lib/edit/setup-edit"
import { setupHousehold } from "../lib/edit/setup-household"
import { type SetupWritten, setupRefusal } from "../lib/edit/setup-refusal"
import { taxFocusId, taxProblems } from "../lib/view/start/tax-save-rules"
import { START_WORDS as W } from "../lib/view/start/words"
import { editSession } from "./edit.svelte.js"
import { currentSnapshot } from "./snapshot.svelte.js"
import type { StartTaxSession } from "./start-tax.svelte.js"
import { focusTaxField } from "./start-tax-focus"

/** What the save states, so a CLI path names its Flow and household item. */
function writtenOf(body: SetupBody): SetupWritten {
	return {
		plan: { flows: setupFlowIds(body).map((id) => ({ id })) },
		household: setupHousehold(body),
	}
}

/** The Snapshot the page shows now, or null while it is not ready. */
function snapshotNow(): Snapshot | null {
	const state = currentSnapshot()
	return state.status === "ready" ? state.snapshot : null
}

/** The first local schema refusal, which names no card field. */
function localRefusal(error: { readonly issues: readonly { readonly message: string }[] }): {
	row: null
	message: string
	hint: null
	fromCli: false
} {
	return {
		row: null,
		message: error.issues[0]?.message ?? W.nothingSaved,
		hint: null,
		fromCli: false,
	}
}

/** The local field problems, with focus moved to the first one; whether any field blocks the save. */
async function blockedBy(session: StartTaxSession, snapshot: Snapshot): Promise<boolean> {
	const problems = taxProblems(session.modelOf(snapshot))
	session.problems = problems
	const first = problems.keys().next().value
	if (first === undefined) return false
	await focusTaxField(taxFocusId(first))
	return true
}

/** Sends the answers with the stored ones unchanged, then opens Stop; a refusal stays on the page. */
export async function saveTax(session: StartTaxSession, snapshot: Snapshot): Promise<void> {
	if (editSession.token === null || editSession.busy) return
	session.refusal = null
	const body = session.bodyOf(snapshot)
	if (body.incomes.length === 0) {
		await goto("/start/stop/")
		return
	}
	if (await blockedBy(session, snapshot)) return
	const checked = setupEditSchema.safeParse(body)
	if (!checked.success) {
		session.refusal = localRefusal(checked.error)
		return
	}
	if (await editSession.run(checked.data, "form", snapshot)) {
		if (!editSession.savedUnread) session.reset()
		await goto("/start/stop/")
		return
	}
	session.refusal = setupRefusal(editSession.failure, editSession.error, writtenOf(checked.data))
	const fresh = snapshotNow()
	if (fresh !== null) session.reconcile(fresh)
	editSession.clear()
}
