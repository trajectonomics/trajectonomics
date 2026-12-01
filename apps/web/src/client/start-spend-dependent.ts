/** Step Spending's dependent rows, apart from its other edits so each source file stays short. Nothing is written. */
import type { Snapshot } from "../lib/contract"
import { setupAnswersOf } from "../lib/view/start/answers"
import type { SpendDependentRow } from "../lib/view/start/spend"
import { nextCostId } from "../lib/view/start/work-ids"
import type { SetupOwner } from "../lib/view/start/you"
import type { SpendDrafts, StartSpendSession } from "./start-spend.svelte.js"

/** One edit of a dependent's row. */
export interface DependentChange {
	readonly amount?: string
	readonly frequency?: "monthly" | "annual"
	readonly owner?: SetupOwner
	readonly age?: number
}

/** Every id a new cost must not take: the stored answers', this form's, and what it already gave out. */
export function idsOf(snapshot: Snapshot, drafts: SpendDrafts): string[] {
	const stored = setupAnswersOf(snapshot)
	const answers = drafts.answers
	return [
		...stored.incomes.map((row) => row.id),
		...stored.costs.map((row) => row.id),
		...answers.categories.flatMap((row) => (row.id === null ? [] : [row.id])),
		...answers.free.map((row) => row.id),
		...answers.dependents.flatMap((row) => (row.id === null ? [] : [row.id])),
		...drafts.issued,
	]
}

/** One dependent row with the change applied. */
function changedRow(row: SpendDependentRow, change: DependentChange): SpendDependentRow {
	const until =
		change.age === undefined || !("age" in row.until)
			? row.until
			: { ...row.until, age: change.age }
	return {
		...row,
		...(change.amount === undefined ? {} : { amount: change.amount }),
		...(change.frequency === undefined ? {} : { frequency: change.frequency }),
		...(change.owner === undefined ? {} : { owner: change.owner }),
		until,
	}
}

/** One dependent's amount, payer or child age changed, giving the row an id once it holds an amount. */
export function setDependent(
	session: StartSpendSession,
	snapshot: Snapshot,
	person: string,
	change: DependentChange,
): void {
	session.refusal = null
	session.problems = new Map()
	session.edit(snapshot, (drafts) => {
		let issued = drafts.issued
		const dependents = drafts.answers.dependents.map((row) => {
			if (row.person !== person) return row
			const next = changedRow(row, change)
			if (next.id !== null || next.amount.trim() === "") return next
			const id = nextCostId(idsOf(snapshot, drafts))
			issued = [...issued, id]
			return { ...next, id }
		})
		return { ...drafts, issued, answers: { ...drafts.answers, dependents } }
	})
}
