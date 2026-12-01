/**
 * Step Work's one `save-setup`: the empty or zero amount blocks before any request, the body is checked, and a
 * refusal stays on the page as in step You. The write path is `edit.svelte.ts`.
 */
import { goto } from "$app/navigation"
import type { Snapshot } from "../lib/contract"
import { setupEditSchema } from "../lib/edit/setup-edit"
import { setupRefusal } from "../lib/edit/setup-refusal"
import { START_WORDS as W } from "../lib/view/start/words"
import { amountProblem } from "../lib/view/start/work"
import { type WorkSave, workProblemOf, workWrittenOf } from "../lib/view/start/work-body"
import { editSession } from "./edit.svelte.js"
import { retryBaseLive } from "./setup-retry.svelte.js"
import type { StartWorkSession } from "./start-work.svelte.js"
import { workBodyOf, workSaveOf } from "./start-work-answers.js"

/** The problem each row shows: an income's empty or zero amount, and a pot amount left empty. */
function problemsOf(save: WorkSave): ReadonlyMap<string, string> {
	const problems = new Map<string, string>()
	for (const income of save.incomes) {
		const problem = amountProblem(income.amount)
		if (problem !== null) problems.set(income.id, problem)
	}
	for (const entry of save.pot ?? []) {
		if (entry.amount.trim() === "") problems.set(`pot-${entry.person}`, W.amountNeeded)
	}
	return problems
}

/** Sends step Work's answers with the rest unchanged, then opens Spending; a refusal stays on the page. */
export async function saveWork(session: StartWorkSession, snapshot: Snapshot): Promise<void> {
	if (editSession.token === null || editSession.busy) return
	session.refusal = null
	const save = workSaveOf(session, snapshot)
	const problems = problemsOf(save)
	session.problems = problems
	if (problems.size > 0) return
	const body = workBodyOf(session, snapshot)
	const checked = setupEditSchema.safeParse(body)
	if (!checked.success) {
		session.refusal = workProblemOf(checked.error, body)
		return
	}
	const live = session.draftsLive(snapshot) || retryBaseLive(snapshot)
	if (await editSession.run(checked.data, "form", { snapshot, live })) {
		// The tab's answers are this visit's, unless the save landed unread: a return then shows what landed.
		if (!editSession.savedUnread) session.reset()
		await goto("/start/spending/")
		return
	}
	session.refusal = setupRefusal(
		editSession.failure,
		editSession.error,
		workWrittenOf(checked.data),
	)
	editSession.clear()
}
