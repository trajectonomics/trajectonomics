/**
 * What a refused Spending save says on the page: a local rule's first issue, or the CLI's own words, with the row a
 * `costs.N` path names. Pure.
 */
import type { SetupBody } from "../../edit/setup-edit"
import type { SetupRefusal } from "../../edit/setup-refusal"
import { SPEND_CATEGORIES, type SpendAnswers } from "./spend"
import { START_WORDS as W } from "./words"

type Error = { readonly issues: readonly { path: readonly PropertyKey[]; message: string }[] }

/** The row a path names: the cost id at its index, or none for a path outside every row. */
function rowOf(path: readonly PropertyKey[], body: SetupBody): string | null {
	if (path[0] !== "costs") return null
	return body.costs[Number(path[1])]?.id ?? null
}

/** Whether a cost is a free row, whose amount problem offers the row's Remove. */
function isFree(index: number, body: SetupBody): boolean {
	const cost = body.costs[index]
	if (cost === undefined) return false
	// Only a dependent's first anchored cost sits on their row; every later one is a free row with its own name.
	const until = cost.until
	if (until !== undefined)
		return body.costs.findIndex((one) => one.until?.person === until.person) !== index
	return !(SPEND_CATEGORIES.includes(cost.label) && cost.frequency === "monthly")
}

/** Plain words for a blank name or a bad amount, in place of the schema's own text. */
function wordsOf(path: readonly PropertyKey[], message: string, body: SetupBody): string {
	const free = isFree(Number(path[1]), body)
	if (path[2] === "label") return free ? W.costNameNeeded : W.spendNameFormat
	if (path[2] !== "amount") return message
	return free ? W.amountFormatNeeded : W.spendAmountNeeded
}

/** The first rule the answers break, with the cost row its path names. */
export function spendProblemOf(error: Error, body: SetupBody): SetupRefusal {
	const issue = error.issues[0]
	const path = issue?.path ?? []
	return {
		row: rowOf(path, body),
		message: wordsOf(path, issue?.message ?? W.nothingSaved, body),
		hint: null,
		fromCli: false,
	}
}

/** A refusal no drawn cost row names, such as one on a person, which the page shows above Next. */
export function refusalAboveOf(
	refusal: SetupRefusal | null,
	answers: SpendAnswers,
): SetupRefusal | null {
	if (refusal === null) return null
	const ids = new Set<string>([
		...answers.categories.flatMap((row) => (row.id === null ? [] : [row.id])),
		...answers.free.map((row) => row.id),
		...answers.dependents.flatMap((row) => (row.id === null ? [] : [row.id])),
	])
	return refusal.row !== null && ids.has(refusal.row) ? null : refusal
}
