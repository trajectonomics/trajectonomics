/**
 * The answers step Work would save right now, for the picture and the note above Next before the person presses it:
 * the body's tax is the same pure result the save sends. Nothing is written here.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupBody } from "../lib/edit/setup-edit"
import { setupAnswersOf } from "../lib/view/start/answers"
import { bodyWithWork, type WorkSave } from "../lib/view/start/work-body"
import type { StartWorkSession } from "./start-work.svelte.js"

/** The people, incomes and pot the form holds; the pot is null without a partner or all together. */
export function workSaveOf(session: StartWorkSession, snapshot: Snapshot): WorkSave {
	const people = session.peopleOf(snapshot)
	const hasPartner = people.some((person) => person.role === "partner")
	const shareApart = session.potModeOf(snapshot) === "separate"
	return {
		people,
		incomes: session.incomesOf(snapshot),
		pot: hasPartner && shareApart ? session.potRowsOf(snapshot) : null,
	}
}

/** The body this visit's answers would save. */
export function workBodyOf(session: StartWorkSession, snapshot: Snapshot): SetupBody {
	return bodyWithWork(setupAnswersOf(snapshot), workSaveOf(session, snapshot))
}

/** Whether this visit changed a job, an income or the pot from what the plan stores. */
export function workChanged(session: StartWorkSession, snapshot: Snapshot): boolean {
	const stored = setupAnswersOf(snapshot)
	const save = workSaveOf(session, snapshot)
	const now = { people: save.people, incomes: save.incomes, pot: save.pot ?? [] }
	const before = { people: stored.people, incomes: stored.incomes, pot: stored.pot ?? [] }
	return JSON.stringify(now) !== JSON.stringify(before)
}

/** Whether this visit's incomes drop the stored tax, so the Tax step asks again after the save. */
export function workTaxNote(session: StartWorkSession, snapshot: Snapshot): boolean {
	return setupAnswersOf(snapshot).tax !== null && workBodyOf(session, snapshot).tax === null
}
