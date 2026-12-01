/**
 * The answers a step Work save sends: the people with their jobs, the income rows and the pot replace the stored
 * ones, and everything else stays, then the tax the new income leaves is set. Pure.
 */

import { setupFlowIds } from "../../edit/setup-document"
import type { SetupBody } from "../../edit/setup-edit"
import { setupHousehold } from "../../edit/setup-household"
import type { SetupRefusal, SetupWritten } from "../../edit/setup-refusal"
import { START_WORDS as W } from "./words"
import type { IncomeDraft, PotDraft } from "./work"
import { taxAfterWork } from "./work-tax"
import type { SetupPerson } from "./you"

/** What the Work form holds: the people with their jobs, the income drafts, and the pot (null for all together). */
export interface WorkSave {
	readonly people: readonly SetupPerson[]
	readonly incomes: readonly IncomeDraft[]
	readonly pot: readonly PotDraft[] | null
}

/** One draft as the answer the body states, its tab-only kind gone. */
function incomeAnswer({ kind: _kind, ...answer }: IncomeDraft): SetupBody["incomes"][number] {
	return answer
}

/** The answers with step Work's people, incomes and pot in place, and everything else from the stored save. */
export function bodyWithWork(body: SetupBody, work: WorkSave): SetupBody {
	const incomes = work.incomes.map(incomeAnswer)
	const next: SetupBody = { ...body, people: [...work.people], incomes }
	delete next.pot
	if (work.pot !== null) next.pot = [...work.pot]
	return { ...next, tax: taxAfterWork(body, next, work.incomes) }
}

/** The Flow ids the save's document states, in the builder's order, so a CLI path names its row and never drifts. */
export function workWrittenOf(body: SetupBody): SetupWritten {
	return {
		plan: { flows: setupFlowIds(body).map((id) => ({ id })) },
		household: setupHousehold(body),
	}
}

/** The row a local issue names: an income's id, a pot's `pot-<person>`, or none for a tax path and the form. */
function rowOf(path: readonly PropertyKey[], body: SetupBody): string | null {
	const list = path[0]
	const index = Number(path[1])
	if (list === "incomes") return body.incomes[index]?.id ?? null
	if (list !== "pot") return null
	const entry = body.pot?.[index]
	return entry === undefined ? null : `pot-${entry.person}`
}

/** Plain words for a blank name or a bad amount, in place of the schema's own text. */
function wordsOf(path: readonly PropertyKey[], message: string): string {
	const field = path[2]
	if (path[0] !== "incomes" && path[0] !== "pot") return message
	if (field === "label") return W.incomeNameNeeded
	if (field === "amount") return path[0] === "pot" ? W.potAmountFormat : W.amountFormatNeeded
	return message
}

/** The first rule the answers break, with the income or pot row a person's path names. */
export function workProblemOf(
	error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] },
	body: SetupBody,
): SetupRefusal {
	const issue = error.issues[0]
	const path = issue?.path ?? []
	return {
		row: rowOf(path, body),
		message: wordsOf(path, issue?.message ?? W.nothingSaved),
		hint: null,
		fromCli: false,
	}
}
