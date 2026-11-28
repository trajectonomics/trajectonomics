/**
 * The problems of one condition of the Milestone form, keyed by its place in the list and its field. Every choice starts
 * blank, so an unchosen kind, figure, comparison, terms or direction is a problem at its own field, as an empty date, age,
 * months, amount or times is.
 */

import { isDateText, typedAmount } from "../plan-items/form"
import type { CriterionDraft } from "./draft"
import { ACCOUNTS_FIGURE, FIGURE_VALUES } from "./figures"
import { timesOf } from "./times"

/** The keys a condition's fields take in a problem and in a refusal. */
export type CriterionField =
	| "kind"
	| "date"
	| "person"
	| "age"
	| "milestone"
	| "direction"
	| "months"
	| "figure"
	| "accounts"
	| "comparison"
	| "amount"
	| "base"
	| "baseAccounts"
	| "times"
	| "terms"

const WHOLE_TEXT = /^\d{1,15}$/

const WORDS: Readonly<Record<CriterionField, string>> = {
	kind: "Choose what the condition waits for.",
	date: "Enter the date as YYYY-MM-DD.",
	person: "Choose whose age it is.",
	age: "Enter the age in whole years.",
	milestone: "Choose the Milestone to count from.",
	direction: "Choose after or before it.",
	months: "Enter whole months.",
	figure: "Choose the figure.",
	accounts: "Choose at least one Account.",
	comparison: "Choose at least or at most.",
	amount: "Enter the amount as a decimal number, such as 50000.00.",
	base: "Choose the other figure.",
	baseAccounts: "Choose at least one Account for the other figure.",
	times: "Enter the times as a number with at most two places, such as 1.5.",
	terms: "Choose the money.",
}

/** A field's key and its message, ready for the problems map. */
type Found = [string, string]

const found = (prefix: string, field: CriterionField): Found => [`${prefix}.${field}`, WORDS[field]]

/** The problems of a figure and its Accounts: the condition's own, or the other figure a multiple compares against. */
function figureProblems(prefix: string, draft: CriterionDraft, other = false): Found[] {
	const figure = other ? draft.base : draft.figure
	const accounts = other ? draft.baseAccounts : draft.accounts
	const name = other ? "base" : "figure"
	if (!(FIGURE_VALUES as readonly string[]).includes(figure)) return [found(prefix, name)]
	if (figure !== ACCOUNTS_FIGURE || accounts.length > 0) return []
	return [found(prefix, other ? "baseAccounts" : "accounts")]
}

/** The problems of "On a date". */
function dateProblems(prefix: string, draft: CriterionDraft): Found[] {
	return isDateText(draft.date.trim()) ? [] : [found(prefix, "date")]
}

/** The problems of "At an age": the person and the age in whole years. */
function ageProblems(prefix: string, draft: CriterionDraft, people: readonly string[]): Found[] {
	const problems: Found[] = []
	if (!people.includes(draft.person)) problems.push(found(prefix, "person"))
	if (!WHOLE_TEXT.test(draft.age.trim())) problems.push(found(prefix, "age"))
	return problems
}

/** The problems of "Some months after": the other Milestone, after or before, and whole months. */
function afterProblems(prefix: string, draft: CriterionDraft): Found[] {
	const problems: Found[] = []
	if (draft.milestone === "") problems.push(found(prefix, "milestone"))
	if (draft.direction !== "after" && draft.direction !== "before") {
		problems.push(found(prefix, "direction"))
	}
	if (!WHOLE_TEXT.test(draft.months.trim())) problems.push(found(prefix, "months"))
	return problems
}

/** The problems a figure comparison shares: the figure, at least or at most, and the money's terms. */
function sharedProblems(prefix: string, draft: CriterionDraft): Found[] {
	const problems = figureProblems(prefix, draft)
	if (draft.comparison !== "atLeast" && draft.comparison !== "atMost") {
		problems.push(found(prefix, "comparison"))
	}
	if (draft.terms !== "real" && draft.terms !== "nominal") problems.push(found(prefix, "terms"))
	return problems
}

/** The problems of one condition, in the order its fields are read. */
export function criterionProblems(
	index: number,
	draft: CriterionDraft,
	people: readonly string[],
): Found[] {
	const prefix = `criteria.${index}`
	if (draft.kind === "") return [found(prefix, "kind")]
	if (draft.kind === "date") return dateProblems(prefix, draft)
	if (draft.kind === "age") return ageProblems(prefix, draft, people)
	if (draft.kind === "after") return afterProblems(prefix, draft)
	const problems = sharedProblems(prefix, draft)
	if (draft.kind === "amount" && typedAmount(draft.amount) === null) {
		problems.push(found(prefix, "amount"))
	}
	if (draft.kind === "multiple") {
		if (timesOf(draft.times) === null) problems.push(found(prefix, "times"))
		problems.push(...figureProblems(prefix, draft, true))
	}
	return problems
}
