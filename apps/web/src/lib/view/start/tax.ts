/**
 * Step Tax's page model (design H §2): the returns a filing holds, each income and the kind it is taxed as, the claim
 * fields with their defaults and limits, the questions the household shows, and the body a save sends. Pure: the
 * stored answers and this visit's drafts in, the cards and the `save-setup` body out. An unchanged save rebuilds the
 * stored body exactly, and a plan with no income states `tax: null`.
 */
import type { SetupBody, SetupTax } from "../../edit/setup-edit"
import { earnersOf } from "../../edit/setup-tax"
import { INCOME_LABEL_IDS } from "../../edit/tax-labels"
import { displayName } from "./avatar"
import { modelKinds, returnViews } from "./tax-cards"
import { claimsBody } from "./tax-claims-body"
import { filingOf, hasPartner, marriedOf, returnPeople, statusBody, statusOf } from "./tax-people"
import type { TaxDrafts, TaxModel } from "./tax-types"
import { taxSpouseLine } from "./tax-words"

export type { TaxDrafts, TaxIncomeView, TaxModel, TaxReturnView } from "./tax-types"

type Adult = Extract<SetupBody["people"][number], { role: "holder" } | { role: "partner" }>

/** The adult records of the answers. */
function adultsOf(body: SetupBody): Adult[] {
	return body.people.filter((person): person is Adult => person.role !== "dependent")
}

/** The spouse allowance line when a married pair has one earner, or null. */
function spouseLineOf(body: SetupBody, married: boolean): string | null {
	const earners = earnersOf(statusBody(body, null))
	if (!married || earners.length !== 1) return null
	const earner = body.people.find((person) => person.id === earners[0])
	const spouse = adultsOf(body).find((person) => person.id !== earners[0])
	return earner === undefined || spouse === undefined
		? null
		: taxSpouseLine(displayName(spouse), displayName(earner))
}

/** The page model of one stored save and the visit's drafts (none to read the stored answers). */
export function taxModel(body: SetupBody, drafts: TaxDrafts | null = null): TaxModel {
	const status = statusOf(body, drafts)
	const people = status === null ? [] : returnPeople(body, status)
	const returns = status === null ? [] : returnViews(body, drafts, status, people)
	const married = marriedOf(body, drafts)
	return {
		status,
		hasIncome: body.incomes.length > 0,
		hasPartner: hasPartner(body),
		married,
		filing: filingOf(body, drafts),
		showMarried: body.incomes.length > 0 && hasPartner(body),
		showFiling: married && earnersOf(statusBody(body, drafts)).length >= 2,
		ownReturns: !married && hasPartner(body) && earnersOf(statusBody(body, drafts)).length >= 2,
		spouseLine: spouseLineOf(body, married),
		returns,
		kinds: modelKinds(returns),
	}
}

/** The drafts that read the stored answers exactly, and apply the defaults an untaxed plan starts from. */
export function taxDraftsOf(body: SetupBody): TaxDrafts {
	const model = taxModel(body)
	return {
		married: model.married,
		filing: model.filing,
		kinds: { ...model.kinds },
		claims: Object.fromEntries(model.returns.map((ret) => [ret.person, { ...ret.claims }])),
	}
}

/** The body a Tax save sends: the stored answers with the visit's marriage and tax section, and nothing else moved. */
export function bodyWithTax(stored: SetupBody, drafts: TaxDrafts): SetupBody {
	const model = taxModel(stored, drafts)
	const { married: _stored, ...rest } = stored
	const tax: SetupTax | null = model.hasIncome
		? {
				filing: model.status === "married_joint" ? "joint" : "separate",
				labels: stored.incomes.flatMap((income) => {
					const kind = model.kinds[income.id]
					return kind !== undefined && isLabel(kind) ? [{ flow: income.id, label: kind }] : []
				}),
				returns: model.returns.map((ret) => ({
					person: ret.person,
					claims: claimsBody(ret.claims),
				})),
			}
		: null
	return { ...rest, ...(model.married ? { married: true as const } : {}), tax }
}

/** Whether a kind is a label `traj` reads, rather than Tax-free or no choice at all. */
function isLabel(kind: string): kind is (typeof INCOME_LABEL_IDS)[number] {
	return (INCOME_LABEL_IDS as readonly string[]).includes(kind)
}
