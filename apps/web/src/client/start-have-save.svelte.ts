/**
 * Step Have & owe's save (design): one `add-accounts` for the new rows, then one `save-setup` whose Account owners name
 * the ledger ids the re-read states. A refusal stays on its row, and after a written `add-accounts` the retry sends only
 * the `save-setup`. The write path is `edit.svelte.ts`.
 */
import { goto } from "$app/navigation"
import type { Snapshot } from "../lib/contract"
import { setupEditSchema } from "../lib/edit/setup-edit"
import { setupRefusal } from "../lib/edit/setup-refusal"
import { accountsUnknown, accountsView } from "../lib/view/start/accounts"
import { type HaveAnswers, type HaveRow, haveNextPath } from "../lib/view/start/have"
import {
	addAccountsOf,
	bodyWithAccountOwners,
	haveWrittenOf,
	ownersOf,
	rowsToSend,
} from "../lib/view/start/have-body"
import { haveAddRefusal, haveProblemOf } from "../lib/view/start/have-refusal"
import { accountIdsByName, haveSaveProblems } from "../lib/view/start/have-save-rules"
import { editSession } from "./edit.svelte.js"
import { startAnswersOf } from "./setup-retry.svelte.js"
import { currentSnapshot } from "./snapshot.svelte.js"
import type { StartHaveSession } from "./start-have.svelte.js"

/** The Snapshot the page shows now, or null while it is not ready. */
function snapshotNow(): Snapshot | null {
	const state = currentSnapshot()
	return state.status === "ready" ? state.snapshot : null
}

/** Sends the new rows as one `add-accounts`: the Snapshot it re-read, or null when the save stops. */
async function addRows(
	session: StartHaveSession,
	snapshot: Snapshot,
	rows: readonly HaveRow[],
): Promise<Snapshot | null> {
	const edit = addAccountsOf(rows, snapshot.params.asOf)
	if (edit === null) return snapshot
	if (!(await editSession.run(edit))) {
		session.refusal = haveAddRefusal(editSession.failure, editSession.error, rows)
		editSession.clear()
		return null
	}
	// The write landed; a failed read leaves its ids unknown, so the next Next retries the idempotent add.
	if (editSession.savedUnread) return null
	const fresh = snapshotNow()
	if (fresh === null) return null
	session.reconcile(fresh)
	return fresh
}

/** Sends the owners and the rest unchanged as one `save-setup`, then opens the next step. */
async function saveSetup(
	session: StartHaveSession,
	base: Snapshot,
	answers: HaveAnswers,
): Promise<void> {
	const owners = ownersOf(answers, accountIdsByName(base))
	const body = bodyWithAccountOwners(startAnswersOf(base), owners)
	const checked = setupEditSchema.safeParse(body)
	if (!checked.success) {
		session.refusal = haveProblemOf(checked.error, body)
		return
	}
	if (await editSession.run(checked.data, "form", base)) {
		// The tab's answers are this visit's, unless the save landed unread: a return then shows what landed.
		if (!editSession.savedUnread) session.reset()
		await goto(haveNextPath(startAnswersOf(base).incomes.length > 0))
		return
	}
	session.refusal = setupRefusal(
		editSession.failure,
		editSession.error,
		haveWrittenOf(checked.data),
	)
	const fresh = snapshotNow()
	if (fresh !== null) session.reconcile(fresh)
	editSession.clear()
}

/** Sends the new rows and the owners, then opens the next step; a refusal stays on the page. */
export async function saveHave(session: StartHaveSession, snapshot: Snapshot): Promise<void> {
	if (editSession.token === null || editSession.busy || accountsUnknown(snapshot)) return
	session.refusal = null
	const answers = session.answersOf(snapshot)
	const problems = haveSaveProblems(answers, accountsView(snapshot).names)
	session.problems = problems
	if (problems.size > 0) return
	if (rowsToSend(answers.rows).length === 0) {
		await saveSetup(session, snapshot, answers)
		return
	}
	const base = await addRows(session, snapshot, answers.rows)
	if (base !== null) await saveSetup(session, base, answers)
}
