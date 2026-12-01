/**
 * Step Work's edits, apart from its state so each source file stays short: one adult's job and the pay row it gives,
 * one field of an income row, and the pot the two share. Nothing is written here.
 */
import type { Snapshot } from "../lib/contract"
import { setupAnswersOf } from "../lib/view/start/answers"
import { START_WORDS as W } from "../lib/view/start/words"
import { type IncomeDraft, payLabelOf, type Work } from "../lib/view/start/work"
import { nextIncomeId } from "../lib/view/start/work-ids"
import {
	addPayRow,
	changeIncome,
	type IncomeChange,
	ownedRowOf,
	relabelPayRow,
} from "../lib/view/start/work-rows"
import type { SetupOwner, SetupPerson } from "../lib/view/start/you"
import type { StartWorkSession } from "./start-work.svelte.js"

/** What one Add drew: the other income, or a yearly Bonus. */
export type AddKind = "other" | "bonus"

/** Every stored and current `in-N` and `out-N` id, so the next income never reuses one. */
function idsOf(session: StartWorkSession, snapshot: Snapshot): string[] {
	const stored = setupAnswersOf(snapshot)
	return [...stored.incomes, ...stored.costs, ...session.incomesOf(snapshot)].map((row) => row.id)
}

/** Sets one adult's job, adding the job's pay row when they own no row yet, or relabelling their pay row. */
export function setJob(
	session: StartWorkSession,
	snapshot: Snapshot,
	seed: readonly SetupPerson[],
	id: string,
	work: Work,
): void {
	const person = seed.find((one) => one.id === id)
	if (person === undefined || person.role === "dependent") return
	// The stored job picked again is no change; one chosen this visit brings back a pay row the person removed.
	const stored = setupAnswersOf(snapshot).people.find((one) => one.id === id)
	const owned = ownedRowOf(session.incomesOf(snapshot), id as SetupOwner) !== undefined
	const storedWork = stored?.role === "dependent" ? undefined : stored?.work
	if (person.work === work && (owned || payLabelOf(work) === null || storedWork === work)) return
	session.refusal = null
	session.edit(snapshot, (drafts) => ({ ...drafts, jobs: { ...drafts.jobs, [id]: work } }))
	if (payLabelOf(work) === null) return
	const rows = session.incomesOf(snapshot)
	const owner = id as SetupOwner
	session.edit(snapshot, (drafts) => ({
		...drafts,
		incomes:
			ownedRowOf(rows, owner) === undefined
				? addPayRow(rows, owner, work, nextIncomeId(idsOf(session, snapshot)))
				: relabelPayRow(rows, owner, work),
	}))
}

/** Adds an empty row in one block: a monthly unearned one the person names, or a yearly Bonus. */
export function addIncome(
	session: StartWorkSession,
	snapshot: Snapshot,
	seed: readonly IncomeDraft[],
	owner: SetupOwner,
	kind: AddKind,
): void {
	session.refusal = null
	session.problems = new Map()
	const id = nextIncomeId(idsOf(session, snapshot))
	const row: IncomeDraft =
		kind === "bonus"
			? { id, label: W.bonus, amount: "", frequency: "annual", earned: true, owner, kind: "bonus" }
			: { id, label: "", amount: "", frequency: "monthly", earned: false, owner, kind: "other" }
	session.edit(snapshot, (drafts) => ({ ...drafts, incomes: [...seed, row] }))
}

export function setIncome(
	session: StartWorkSession,
	snapshot: Snapshot,
	seed: readonly IncomeDraft[],
	id: string,
	change: IncomeChange,
): void {
	session.refusal = null
	session.problems = new Map([...session.problems].filter(([key]) => key !== id))
	session.edit(snapshot, (drafts) => ({ ...drafts, incomes: changeIncome(seed, id, change) }))
}

export function removeIncome(
	session: StartWorkSession,
	snapshot: Snapshot,
	seed: readonly IncomeDraft[],
	id: string,
): void {
	session.refusal = null
	session.edit(snapshot, (drafts) => ({
		...drafts,
		incomes: seed.filter((row) => row.id !== id),
	}))
	session.problems = new Map([...session.problems].filter(([key]) => key !== id))
}
