/**
 * The answers step Spending would save right now, for the picture before the person presses Next: the body keeps every
 * other answer, tax included, and an unchanged form builds the stored body exactly. Nothing is written here.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupBody } from "../lib/edit/setup-edit"
import { setupAnswersOf } from "../lib/view/start/answers"
import type { SpendAnswers } from "../lib/view/start/spend"
import { bodyWithCosts } from "../lib/view/start/spend-body"
import type { StartSpendSession } from "./start-spend.svelte.js"

/** The rows the form holds, or the stored read-back before an edit. */
export function spendRowsOf(session: StartSpendSession, snapshot: Snapshot): SpendAnswers {
	return session.answersOf(snapshot)
}

/** The body this visit's costs would save, with every other answer from the stored save. */
export function spendBodyOf(session: StartSpendSession, snapshot: Snapshot): SetupBody {
	return bodyWithCosts(setupAnswersOf(snapshot), spendRowsOf(session, snapshot))
}

/** Whether this visit changed a cost row from what the plan stores. */
export function spendChanged(session: StartSpendSession, snapshot: Snapshot): boolean {
	const stored = setupAnswersOf(snapshot)
	const now = bodyWithCosts(stored, spendRowsOf(session, snapshot))
	return JSON.stringify(stored.costs) !== JSON.stringify(now.costs)
}
