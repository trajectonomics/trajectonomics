/**
 * Step Work's row edits, apart from its words so each source file stays short: an adult's job, the pay row a job
 * gives them, and one field of an income row. Pure; a job never removes a row.
 */
import { type IncomeDraft, payLabelOf, type Work } from "./work"
import type { SetupOwner, SetupPerson } from "./you"

/** The people with one adult's job set, or cleared; dependents and the other adult keep theirs. */
export function withJob(
	people: readonly SetupPerson[],
	id: string,
	work: Work | undefined,
): readonly SetupPerson[] {
	return people.map((person) => {
		if (person.id !== id || person.role === "dependent") return person
		const rest = { ...person }
		delete rest.work
		return work === undefined ? rest : { ...rest, work }
	})
}

/** The first income row one person owns, or undefined while they own none. */
export function ownedRowOf(
	incomes: readonly IncomeDraft[],
	owner: SetupOwner,
): IncomeDraft | undefined {
	return incomes.find((row) => row.owner === owner)
}

/** The rows with a job's pay row added, at an empty amount and monthly; none for a job with no pay. */
export function addPayRow(
	incomes: readonly IncomeDraft[],
	owner: SetupOwner,
	job: Work | undefined,
	id: `in-${number}`,
): readonly IncomeDraft[] {
	const label = payLabelOf(job)
	if (label === null) return incomes
	return [...incomes, { id, label, amount: "", frequency: "monthly", earned: true, owner }]
}

/** The rows with the person's pay row relabelled, while its label is still exactly Salary or Earnings. */
export function relabelPayRow(
	incomes: readonly IncomeDraft[],
	owner: SetupOwner,
	job: Work | undefined,
): readonly IncomeDraft[] {
	const label = payLabelOf(job)
	if (label === null) return incomes
	return incomes.map((row) =>
		row.owner === owner && (row.label === "Salary" || row.label === "Earnings")
			? { ...row, label }
			: row,
	)
}

/** One edit of an income row: a field the caller leaves out is unchanged. */
export interface IncomeChange {
	readonly label?: string
	readonly amount?: string
	readonly frequency?: "monthly" | "annual"
	readonly earned?: boolean
	readonly owner?: SetupOwner
}

/** The rows with one row changed, without touching the others. */
export function changeIncome(
	incomes: readonly IncomeDraft[],
	id: string,
	change: IncomeChange,
): readonly IncomeDraft[] {
	return incomes.map((row) => (row.id === id ? { ...row, ...change } : row))
}
