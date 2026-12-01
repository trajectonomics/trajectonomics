/**
 * The answers step Work would save right now, for the picture and the note above Next before the person presses it:
 * the body's tax is the same pure result the save sends. Nothing is written here.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupBody } from "../lib/edit/setup-edit"
import { setupAnswersOf } from "../lib/view/start/answers"
import type { PotDraft } from "../lib/view/start/work"
import { bodyWithWork, type WorkSave } from "../lib/view/start/work-body"
import { taxFallsAway } from "../lib/view/start/work-tax"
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

/** A value as JSON with its keys sorted, so a field's order is never mistaken for a change. */
function stable(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`
	if (value !== null && typeof value === "object") {
		const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
			a < b ? -1 : 1,
		)
		return `{${entries.map(([key, one]) => `${JSON.stringify(key)}:${stable(one)}`).join(",")}}`
	}
	return JSON.stringify(value) ?? "null"
}

/** The pot as person → amount, where an absent row and an empty one are the same. */
function potValues(pot: readonly PotDraft[]): Record<string, string> {
	const values: Record<string, string> = {}
	for (const entry of pot) if (entry.amount.trim() !== "") values[entry.person] = entry.amount
	return values
}

/** Whether this visit changed a job, an income or the pot from what the plan stores. */
export function workChanged(session: StartWorkSession, snapshot: Snapshot): boolean {
	const stored = setupAnswersOf(snapshot)
	const save = workSaveOf(session, snapshot)
	const now = { people: save.people, incomes: save.incomes, pot: potValues(save.pot ?? []) }
	const before = {
		people: stored.people,
		incomes: stored.incomes,
		pot: potValues(stored.pot ?? []),
	}
	return stable(now) !== stable(before)
}

/** Whether this visit's incomes drop the stored tax or a Return on it, so the Tax step asks again after the save. */
export function workTaxNote(session: StartWorkSession, snapshot: Snapshot): boolean {
	const stored = setupAnswersOf(snapshot)
	const save = workSaveOf(session, snapshot)
	return taxFallsAway(stored, bodyWithWork(stored, save), save.incomes)
}
