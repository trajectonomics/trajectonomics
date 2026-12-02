/**
 * Step Stop's one `save-setup` (design PR 12 §3.4): the chosen age is checked locally, the body is checked, and a
 * refusal stays on the stop row or above Next. An unchanged stored age only opens Your life. The write path is
 * `edit.svelte.ts`.
 */

import { tick } from "svelte"
import { goto } from "$app/navigation"
import type { Snapshot } from "../lib/contract"
import { setupFlowIds } from "../lib/edit/setup-document"
import { type SetupBody, setupEditSchema } from "../lib/edit/setup-edit"
import { setupHousehold } from "../lib/edit/setup-household"
import { type SetupWritten, setupRefusal } from "../lib/edit/setup-refusal"
import { hasStopWork, setupPlan } from "../lib/view/start/setup"
import { LIFE_PATH } from "../lib/view/start/steps"
import { STOP_WORDS } from "../lib/view/start/stop-words"
import { START_WORDS as W } from "../lib/view/start/words"
import { editSession } from "./edit.svelte.js"
import { retryBaseLive, startAnswersOf } from "./setup-retry.svelte.js"
import { currentSnapshot } from "./snapshot.svelte.js"
import type { StartStopSession } from "./start-stop.svelte.js"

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

/** The first local schema refusal, which names no field. */
function localRefusal(error: { readonly issues: readonly { readonly message: string }[] }) {
	return {
		row: null,
		message: error.issues[0]?.message ?? W.nothingSaved,
		hint: null,
		fromCli: false,
	}
}

/** Leaves a local problem on the select and focuses it, once the form has drawn it. */
async function localProblem(session: StartStopSession, message: string): Promise<void> {
	session.problem = message
	await tick()
	if (typeof document !== "undefined") document.getElementById("stop-age")?.focus()
}

/** Whether a schema refusal is the stop age's own. */
function stopAgeIssue(error: {
	readonly issues: readonly { readonly path: readonly PropertyKey[] }[]
}) {
	return error.issues.some((issue) => issue.path[0] === "stopAge")
}

/** Whether the stored plan's stop is already the chosen age, so Next only opens Your life. */
function unchanged(snapshot: Snapshot, selected: number): boolean {
	const plan = setupPlan(snapshot)
	return (
		plan !== null &&
		hasStopWork(plan.document) &&
		startAnswersOf(snapshot).stopAge === selected &&
		!retryBaseLive(snapshot)
	)
}

/** Sends the checked body, then opens Your life; a CLI refusal stays on the page. */
async function write(
	session: StartStopSession,
	snapshot: Snapshot,
	body: SetupBody,
): Promise<void> {
	if (await editSession.run(body, "form", snapshot)) {
		if (!editSession.savedUnread) session.reset()
		await goto(LIFE_PATH)
		return
	}
	session.refusal = setupRefusal(editSession.failure, editSession.error, writtenOf(body))
	const fresh = snapshotNow()
	if (fresh !== null) session.reconcile(fresh)
	editSession.clear()
}

/** Sends the chosen age with the stored answers unchanged, then opens Your life; a refusal stays on the page. */
export async function saveStop(session: StartStopSession, snapshot: Snapshot): Promise<void> {
	if (editSession.token === null || editSession.busy) return
	session.refusal = null
	const model = session.modelOf(snapshot)
	if (model.selected === null) return
	if (model.problem !== null) return localProblem(session, model.problem)
	if (unchanged(snapshot, model.selected)) {
		await goto(LIFE_PATH)
		return
	}
	const checked = setupEditSchema.safeParse({
		...startAnswersOf(snapshot),
		stopAge: model.selected,
	})
	if (!checked.success) {
		if (stopAgeIssue(checked.error)) return localProblem(session, STOP_WORDS.passedProblem)
		session.refusal = localRefusal(checked.error)
		return
	}
	await write(session, snapshot, checked.data)
}
