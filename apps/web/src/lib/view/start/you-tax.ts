/**
 * The tax a step You save sends after a Remove (design H §4 and design I): a Return that names a person who is gone,
 * or a claim under a filing the new household no longer makes, would leave every Next refused. Pure.
 */
import type { SetupBody } from "../../edit/setup-edit"
import { claimantOf, filingStatus } from "../../edit/setup-tax"

/** The tax the new people leave: dropped claims and Returns step Tax asks again for. */
export function taxAfterPeople(body: SetupBody): SetupBody["tax"] {
	const tax = body.tax
	if (tax === null || body.incomes.length === 0) return null
	const adults = new Set<string>(
		body.people.filter((person) => person.role !== "dependent").map((person) => person.id),
	)
	const filing = adults.has("partner") ? tax.filing : "separate"
	const returns = tax.returns.filter((entry) => adults.has(entry.person))
	const draft = { ...body, tax: { ...tax, filing, returns } }
	const status = filingStatus(draft)
	if (status === null || status === "married_separate") return draft.tax
	const claimant = claimantOf(draft, status)
	return { ...draft.tax, returns: returns.filter((entry) => entry.person === claimant) }
}
