/**
 * The answers a step Work save sends: the people with their jobs, the income rows and the pot replace the stored
 * ones, and everything else stays, then the tax the new income leaves is set. Pure.
 */
import type { SetupBody } from "../../edit/setup-edit"
import type { SetupRefusal } from "../../edit/setup-refusal"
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

/** The answers with step Work's people, incomes and pot in place, and everything else from the stored save. */
export function bodyWithWork(body: SetupBody, work: WorkSave): SetupBody {
	const next: SetupBody = { ...body, people: [...work.people], incomes: [...work.incomes] }
	delete next.pot
	if (work.pot !== null) next.pot = [...work.pot]
	return { ...next, tax: taxAfterWork(body, next) }
}

/** The first rule the answers break, with the income or pot row a person's path names. */
export function workProblemOf(
	error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] },
	body: SetupBody,
): SetupRefusal {
	const issue = error.issues[0]
	const path = issue?.path ?? []
	const row =
		path[0] === "incomes"
			? (body.incomes[Number(path[1])]?.id ?? null)
			: path[0] === "pot"
				? (body.pot?.[Number(path[1])]?.person ?? null)
				: null
	return { row, message: issue?.message ?? W.nothingSaved, hint: null, fromCli: false }
}
