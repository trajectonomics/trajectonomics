/**
 * The problems of one condition of the Milestone form, keyed by its place in the list and its field. Every choice starts
 * blank, so an unchosen kind, figure, comparison, terms or direction is a problem at its own field, as an empty date, age,
 * months, amount or times is.
 */

import { isDateText, typedAmount } from "../plan-items/form"
import { type Found, found } from "./criterion-words"
import type { CriterionDraft } from "./draft"
import { ACCOUNTS_FIGURE, FIGURE_VALUES } from "./figures"
import { timesOf } from "./times"

const WHOLE_TEXT = /^\d{1,15}$/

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

/** The problems of the times: the contract's ratio needs a safe integer above zero, so "0" or one too large is a field. */
function timesProblem(prefix: string, draft: CriterionDraft): Found[] {
	const times = timesOf(draft.times)
	if (times === null) return [found(prefix, "times")]
	if (times.num < 1) return [[`${prefix}.times`, "Enter times greater than zero."]]
	if (!Number.isSafeInteger(times.num)) {
		return [[`${prefix}.times`, "Enter a smaller number of times."]]
	}
	return []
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
		problems.push(...timesProblem(prefix, draft))
		problems.push(...figureProblems(prefix, draft, true))
	}
	return problems
}
