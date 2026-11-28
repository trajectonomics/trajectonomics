/**
 * The words an empty condition field says (web ADR 0033), and the key its problem takes. Every choice starts blank, so an
 * unchosen kind, figure, comparison, terms or direction is a problem at its own field. Pure.
 */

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

/** A field's key and its message, ready for the problems map. */
export type Found = [string, string]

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

/** The problem at one field: its key and its message. */
export function found(prefix: string, field: CriterionField): Found {
	return [`${prefix}.${field}`, WORDS[field]]
}

/** The field a contract issue names, so a refusal of the built Milestone lands at its own condition. */
export function issueField(issue: { path: readonly PropertyKey[] }): [string, string] | null {
	const [list, index, key] = issue.path
	if (list !== "criteria" || typeof index !== "number") return null
	if (key !== "num" && key !== "den") return null
	return [
		`criteria.${index}.times`,
		"Enter the times as a number with at most two places, such as 1.5.",
	]
}
