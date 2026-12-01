/**
 * Step Work's row edits, apart from its words so each source file stays short: an adult's job, the pay row a job
 * gives them, and one field of an income row. Pure; a job never removes a row.
 */

import { removeIncomeName } from "./words"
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

/** The people with the jobs this visit chose applied, by id; a person the Snapshot no longer holds is skipped. */
export function withJobs(
	people: readonly SetupPerson[],
	jobs: Readonly<Record<string, Work>>,
): readonly SetupPerson[] {
	let next = people
	for (const [id, work] of Object.entries(jobs)) next = withJob(next, id, work)
	return next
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
	return [
		...incomes,
		{ id, label, amount: "", frequency: "monthly", earned: true, owner, kind: "pay" },
	]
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

/** The two adults' names, for a row's Whose and its Remove button. */
export interface RowNames {
	readonly holder: string
	readonly partner: string
	readonly both: string
}

/** Each row's Remove accessible name, numbered when two rows in its block share a label. */
export function removeNamesOf(
	incomes: readonly IncomeDraft[],
	names: RowNames,
): ReadonlyMap<string, string> {
	return new Map(
		incomes.map((row) => {
			const label = row.label.trim()
			const same = incomes.filter((one) => one.label.trim() === label)
			const number = same.length > 1 ? same.findIndex((one) => one.id === row.id) + 1 : null
			const owner =
				row.owner === "me" ? names.holder : row.owner === "partner" ? names.partner : names.both
			return [row.id, removeIncomeName(row.label, owner, number)]
		}),
	)
}
