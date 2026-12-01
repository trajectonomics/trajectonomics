/**
 * The tax answers a `save-setup` reads back from `scenario show` (design H §4): the filing choice, one label per
 * labelled income Flow without its Filer suffix, and each Return's claims as the decimal strings the page holds. The
 * flat profile keys belong to `claimsHolder`; the other person's come from `returns`. Numbers become strings here and
 * nowhere else. Pure: the stored plan in, the tax section out.
 */
import type { ScenarioShow, TaxProfile } from "../contract"
import type { SetupTax } from "./setup-edit"
import { AMOUNT_KEYS, COUNT_KEYS } from "./tax-flags"
import { bareLabelOf, INCOME_LABEL_IDS } from "./tax-labels"

type Shown = ScenarioShow["scenario"]
type ClaimTexts = SetupTax["returns"][number]["claims"]
type IncomeLabel = (typeof INCOME_LABEL_IDS)[number]

/** One claim source: a stored Return, the profile's flat keys, or the page's own strings. */
type Source = { readonly [K in (typeof CLAIM_KEYS)[number]]?: number | undefined }
const CLAIM_KEYS = [...COUNT_KEYS, ...AMOUNT_KEYS] as const

/** The claims a source states as text, leaving out every zero and absent value. */
function claimTexts(source: Source): ClaimTexts {
	const claims: ClaimTexts = {}
	for (const key of CLAIM_KEYS) {
		const value = source[key]
		if (value === undefined || value === 0) continue
		claims[key] = String(value)
	}
	return claims
}

/** A label the CLI reads, or null for one it does not. */
function incomeLabel(label: string): IncomeLabel | null {
	return (INCOME_LABEL_IDS as readonly string[]).includes(label) ? (label as IncomeLabel) : null
}

/** The adults the household names, in its own order. */
function adultsOf(show: Shown): string[] {
	return (show.household?.people ?? [])
		.filter((person) => person.role !== "dependent")
		.map((person) => person.id)
}

/** The id of the household's holder, or null when it names none. */
function holderOf(show: Shown): string | null {
	return show.household?.people.find((person) => person.role === "holder")?.id ?? null
}

/** The person a Flow's Owner states, the lone adult when it states none, or null when it states no Owner of two. */
function ownerOf(show: Shown, flowId: string, lone: string | null): string | null {
	const owner = show.household?.owners?.find((entry) => entry.path === `flows.${flowId}`)?.person
	return owner ?? lone
}

/** The adults one Owner makes earners: both for `shared`, the one who owns it, or none. */
function ownedBy(adults: readonly string[], owner: string | null): readonly string[] {
	if (owner === "shared") return adults
	return owner === null ? [] : [owner]
}

/** The adults the document's income Flows are owned by; `shared` makes both, and a lone adult owns an unowned one. */
function earnersOf(show: Shown): string[] {
	const adults = adultsOf(show)
	const plan = show.document
	const lone = adults.length === 1 ? (adults[0] ?? null) : null
	const earners = new Set<string>()
	for (const flow of plan.flows.filter((one) => one.kind === "income")) {
		for (const id of ownedBy(adults, ownerOf(show, flow.id, lone))) earners.add(id)
	}
	return adults.filter((id) => earners.has(id))
}

/** The one adult a one-return filing holds the claims of: its only earner, if it has exactly one. */
function soleEarner(show: Shown): string | null {
	const earners = earnersOf(show)
	return earners.length === 1 ? (earners[0] ?? null) : null
}

/** Every Return of a separate filing the profile stores, the household's adults first and any other id after. */
function returnOrder(
	show: Shown,
	stored: Readonly<Record<string, unknown>>,
	flatOwner: string | null,
): string[] {
	const adults = adultsOf(show)
	const known = adults.filter((id) => Object.hasOwn(stored, id) || id === flatOwner)
	const rest = Object.keys(stored)
		.filter((id) => !known.includes(id))
		.sort()
	return [...known, ...rest]
}

/** The claims of each Return, in order: the flat keys belong to the holder the profile records, the rest to `returns`. */
function returnsOf(show: Shown, profile: TaxProfile): SetupTax["returns"] {
	const flat = claimTexts(profile)
	const stored = profile.returns
	if (stored === undefined) {
		const person = profile.claimsHolder ?? soleEarner(show) ?? holderOf(show) ?? "me"
		return [{ person, claims: flat }]
	}
	const flatOwner = profile.claimsHolder ?? holderOf(show) ?? Object.keys(stored)[0] ?? null
	return returnOrder(show, stored, flatOwner).map((person) => ({
		person,
		claims: person === flatOwner ? flat : claimTexts(stored[person] ?? {}),
	}))
}

/** The tax section the stored plan states, or null for a plan with no stored profile. */
export function taxAnswersOf(show: Shown): SetupTax | null {
	const profile = show.tax ?? null
	if (profile === null) return null
	const labels: SetupTax["labels"] = []
	const plan = show.document
	for (const flow of plan.flows) {
		if (flow.kind !== "income" || flow.label === undefined) continue
		const label = incomeLabel(bareLabelOf(flow.label))
		if (label !== null) labels.push({ flow: flow.id, label })
	}
	return {
		filing: profile.filingStatus === "married_joint" ? "joint" : "separate",
		labels,
		returns: returnsOf(show, profile),
	}
}
