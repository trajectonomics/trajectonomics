/**
 * Step Spending's one `save-setup`: the empty rows send nothing, a zero amount blocks before any request, the body is
 * checked, and a refusal stays on the page. The write path is `edit.svelte.ts`.
 */
import { goto } from "$app/navigation"
import type { Snapshot } from "../lib/contract"
import { setupEditSchema } from "../lib/edit/setup-edit"
import { setupRefusal } from "../lib/edit/setup-refusal"
import type { SpendAnswers } from "../lib/view/start/spend"
import { spendWrittenOf } from "../lib/view/start/spend-body"
import { spendProblemOf } from "../lib/view/start/spend-refusal"
import { START_WORDS as W } from "../lib/view/start/words"
import { amountProblem } from "../lib/view/start/work"
import { editSession } from "./edit.svelte.js"
import { retryBaseLive } from "./setup-retry.svelte.js"
import type { StartSpendSession } from "./start-spend.svelte.js"
import { spendBodyOf, spendRowsOf } from "./start-spend-answers.js"

/** A row whose amount may stay empty: empty sends nothing, else the problem the amount states. */
function optionalProblem(amount: string): string | null {
	return amount.trim() === "" ? null : amountProblem(amount)
}

/** The problem each row shows: an amount that is zero, or a free row's amount left empty. */
function problemsOf(answers: SpendAnswers): ReadonlyMap<string, string> {
	const problems = new Map<string, string>()
	const add = (id: string | null, problem: string | null, message = problem) => {
		if (id !== null && problem !== null) problems.set(id, message ?? problem)
	}
	for (const row of answers.categories)
		add(row.id, optionalProblem(row.amount), W.spendAmountNeeded)
	for (const row of answers.free) add(row.id, amountProblem(row.amount))
	for (const row of answers.dependents)
		add(row.id, optionalProblem(row.amount), W.spendAmountNeeded)
	return problems
}

/** Sends step Spending's costs with the rest unchanged, then opens Have & owe; a refusal stays on the page. */
export async function saveSpend(session: StartSpendSession, snapshot: Snapshot): Promise<void> {
	if (editSession.token === null || editSession.busy) return
	session.refusal = null
	const problems = problemsOf(spendRowsOf(session, snapshot))
	session.problems = problems
	if (problems.size > 0) return
	const body = spendBodyOf(session, snapshot)
	const checked = setupEditSchema.safeParse(body)
	if (!checked.success) {
		session.refusal = spendProblemOf(checked.error, body)
		return
	}
	const live = session.draftsLive(snapshot) || retryBaseLive(snapshot)
	if (await editSession.run(checked.data, "form", { snapshot, live })) {
		// The tab's answers are this visit's, unless the save landed unread: a return then shows what landed.
		if (!editSession.savedUnread) session.reset()
		await goto("/start/have/")
		return
	}
	session.refusal = setupRefusal(
		editSession.failure,
		editSession.error,
		spendWrittenOf(checked.data),
	)
	editSession.clear()
}
