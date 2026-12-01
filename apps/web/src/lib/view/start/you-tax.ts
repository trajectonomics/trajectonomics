/**
 * The tax a step You save sends after a person is removed (design H §4 and design I): a Return that names a person
 * who is gone, or a claim the new household cannot make, would leave every Next refused. An unchanged household, and
 * one that only gained a partner, keep the stored tax exactly: the server's own rules report anything already invalid,
 * and steps Work and Tax re-derive a new partner's tax. Pure.
 */
import type { SetupBody, SetupTax } from "../../edit/setup-edit"
import { adultsOf, claimantOf, filingStatus } from "../../edit/setup-tax"

type Claims = SetupTax["returns"][number]["claims"]

/**
 * The claims only a household with a partner makes. `sharedMortgageInterest` is one loan of a separate filing's two
 * earners, which `setup-tax-rules.ts` refuses under any other filing; `spouseLifeInsurance` is a spouse's policy, which
 * the tax core allows only under `married_no_income_spouse`. A removal leaves neither, and a lone adult's Return
 * claims at most two parents where a married pair's claims four.
 */
const PARTNER_CLAIMS = ["sharedMortgageInterest", "spouseLifeInsurance"] as const

/** One Return's claims without the partner's, so a kept Return states only what one adult can claim. */
function withoutPartnerClaims(claims: Claims): Claims {
	const next = { ...claims }
	for (const key of PARTNER_CLAIMS) delete next[key]
	if (next.parents !== undefined && Number(next.parents) > 2) next.parents = "2"
	return next
}

/** The tax the new people leave: the Returns and claims a household without the removed adult cannot make. */
export function taxAfterPeople(before: SetupBody, after: SetupBody): SetupBody["tax"] {
	const tax = before.tax
	const remaining = new Set(adultsOf(after))
	const removed = adultsOf(before).some((id) => !remaining.has(id))
	if (!removed) return tax
	if (tax === null || after.incomes.length === 0) return null
	const returns = tax.returns.filter((entry) => remaining.has(entry.person))
	const taxDraft: SetupTax = { ...tax, filing: "separate", returns }
	const draft: SetupBody = { ...after, tax: taxDraft }
	const status = filingStatus(draft)
	const kept =
		status === null || status === "married_separate"
			? returns
			: returns.filter((entry) => entry.person === claimantOf(draft, status))
	const claims = kept.map((entry) => ({ ...entry, claims: withoutPartnerClaims(entry.claims) }))
	return { ...taxDraft, returns: claims }
}
