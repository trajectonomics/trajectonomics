/** The card each return draws (design H §2): its name, incomes, claim limits, social security field and the one card
 * that holds the insurance disclosure. Pure: the returns in, the cards out. */
import type { SetupBody } from "../../edit/setup-edit"
import type { SetupFilingStatus } from "../../edit/setup-tax"
import { displayName } from "./avatar"
import { claimCount, claimsShown } from "./tax-claims"
import { childCount, extrasPersonOf, parentCount, parentsLimit, showsParents } from "./tax-people"
import { incomesFor } from "./tax-returns"
import { socialFor } from "./tax-social"
import type { TaxDrafts, TaxReturnView } from "./tax-types"
import { TAX_WORDS } from "./tax-words"

/** One return's card: its name, incomes, claims, limits and whether it draws the disclosure. */
function returnView(
	body: SetupBody,
	person: string,
	status: SetupFilingStatus,
	drafts: TaxDrafts | null,
	extras: string | null,
): TaxReturnView {
	const personRecord = body.people.find((one) => one.id === person)
	const joint = status === "married_joint"
	const incomes = incomesFor(body, person, status, drafts)
	const childrenMax = childCount(body)
	const showParents = showsParents(body)
	const showParentHealth = parentCount(body) > 0
	const showSocialSecurity = socialFor(body, person, status, incomes)
	const stored = body.tax?.returns.find((entry) => entry.person === person)?.claims ?? {}
	const childrenStored = claimCount(stored, "children")
	const parentsStored = claimCount(stored, "parents")
	const claims = claimsShown(body, person, drafts, {
		socialSecurity: showSocialSecurity,
		children: childrenMax > 0 || childrenStored > 0,
		parents: showParents || parentsStored > 0,
		extras: person === extras,
		parentHealth: showParentHealth,
	})
	return {
		person,
		name: joint
			? TAX_WORDS.taxYouTwo
			: personRecord === undefined
				? person
				: displayName(personRecord),
		joint,
		incomes,
		claims,
		childrenClaim: claimCount(claims, "children"),
		parentsClaim: claimCount(claims, "parents"),
		showSocialSecurity,
		childrenMax,
		childrenStored,
		childrenOnlyStored: childrenMax === 0 && childrenStored > 0,
		parentsMax: parentsLimit(status),
		parentsStored,
		showParents,
		showParentHealth,
		extras: person === extras,
	}
}

/** Every return a filing holds, the holder first, each with the fields its card draws. */
export function returnViews(
	body: SetupBody,
	drafts: TaxDrafts | null,
	status: SetupFilingStatus,
	people: readonly string[],
): readonly TaxReturnView[] {
	const extras = extrasPersonOf(people.map((person) => ({ person })))
	return people.map((person) => returnView(body, person, status, drafts, extras))
}

/** Every income's chosen kind, by Flow id, so the body labels each Flow once. */
export function modelKinds(returns: readonly TaxReturnView[]): Record<string, string> {
	const kinds: Record<string, string> = {}
	for (const one of returns) {
		for (const income of one.incomes) {
			if (income.kind !== null && kinds[income.flow] === undefined) kinds[income.flow] = income.kind
		}
	}
	return kinds
}

/** The claim count one field shows, from the return's claims. */
export function returnClaimCount(ret: TaxReturnView, key: "children" | "parents"): number {
	return claimCount(ret.claims, key)
}
