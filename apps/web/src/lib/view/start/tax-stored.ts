/**
 * What the stored profile claims and what that keeps on step Tax (design H §2). One rule for every claim field: it is
 * drawn while the household or the income makes it apply, or while its stored claim is above zero. Pure: the answers
 * in, the counts and the drawn fields out.
 */
import type { SetupBody } from "../../edit/setup-edit"
import type { SetupFilingStatus } from "../../edit/setup-tax"
import { isAboveZero } from "../../format/money"
import { childCount, higherChildCount, parentCount, showsParents } from "./tax-people"
import { socialFor } from "./tax-social"
import type { TaxIncomeView, TaxReturnView } from "./tax-types"

type Claims = Readonly<Record<string, string | undefined>>

/** The claims the stored profile states for one return, or none. */
export function storedClaims(body: SetupBody, person: string): Claims {
	return body.tax?.returns.find((entry) => entry.person === person)?.claims ?? {}
}

/** A claim count read from the text, or zero. */
export function claimCount(claims: Claims, key: string): number {
	const value = claims[key]
	const count = value === undefined ? 0 : Number(value)
	return Number.isInteger(count) && count >= 0 ? count : 0
}

/** The disclosure amounts the tax profile stores. */
const EXTRAS_KEYS = [
	"lifeInsurance",
	"healthInsurance",
	"mortgageInterest",
	"parentHealthInsurance",
] as const

/** The fields a return card draws, and which of them only a stored claim keeps there. */
export type DrawnClaims = Pick<
	TaxReturnView,
	| "showSocialSecurity"
	| "socialOnlyStored"
	| "showChildren"
	| "childrenMax"
	| "childrenStored"
	| "childrenOnlyStored"
	| "childrenAboveMax"
	| "parentsStored"
	| "showParents"
	| "parentsOnlyStored"
	| "showParentHealth"
	| "parentHealthOnlyStored"
	| "showExtras"
	| "extrasOnlyStored"
>

/** The children select: drawn while the household holds a child or the stored claim counts one. */
function drawnChildren(body: SetupBody, stored: Claims) {
	const childrenMax = childCount(body)
	const childrenStored = claimCount(stored, "children")
	return {
		showChildren: childrenMax > 0 || childrenStored > 0,
		childrenMax,
		childrenStored,
		childrenOnlyStored: childrenMax === 0 && childrenStored > 0,
		childrenAboveMax: childrenMax > 0 && childrenStored > childrenMax,
	}
}

/** The claim fields one return draws, by the one rule. */
export function drawnClaims(
	body: SetupBody,
	person: string,
	status: SetupFilingStatus,
	incomes: readonly TaxIncomeView[],
	extras: boolean,
): DrawnClaims {
	const stored = storedClaims(body, person)
	const parentsStored = claimCount(stored, "parents")
	const noParent = parentCount(body) === 0
	const socialApplies = socialFor(body, person, status, incomes)
	// A stored amount is the CLI's decimal string, read from its digits.
	const socialStored = isAboveZero(stored["socialSecurity"] ?? "")
	const showParentHealth = !noParent || isAboveZero(stored["parentHealthInsurance"] ?? "")
	const showExtras = extras || EXTRAS_KEYS.some((key) => isAboveZero(stored[key] ?? ""))
	return {
		showSocialSecurity: socialApplies || socialStored,
		socialOnlyStored: !socialApplies && socialStored,
		...drawnChildren(body, stored),
		parentsStored,
		showParents: showsParents(body) || parentsStored > 0,
		parentsOnlyStored: noParent && parentsStored > 0,
		showParentHealth,
		parentHealthOnlyStored: noParent && showParentHealth,
		showExtras,
		extrasOnlyStored: !extras && showExtras,
	}
}

/**
 * The higher-rate count a chosen child count states: the household's births, and for a count above the children left,
 * what the stored profile still proves when each child removed lowers its stored count by at most one.
 */
export function higherClaim(body: SetupBody, person: string, count: string): string {
	const stored = storedClaims(body, person)
	const chosen = claimCount({ children: count }, "children")
	const household = Math.min(chosen, higherChildCount(body))
	if (chosen <= childCount(body)) return String(household)
	const removed = Math.max(0, claimCount(stored, "children") - chosen)
	const provable = Math.max(0, claimCount(stored, "childrenAtHigherRate") - removed)
	return String(Math.min(chosen, Math.max(household, provable)))
}

/**
 * The why-lines a card draws: a line that explains a stored claim stays only while the field still claims it, so it
 * goes as soon as the person clears the amount or lowers the count, before the save.
 */
export function linesWhileClaimed(drawn: DrawnClaims, claims: Claims): DrawnClaims {
	const children = claimCount(claims, "children")
	return {
		...drawn,
		socialOnlyStored: drawn.socialOnlyStored && isAboveZero(claims["socialSecurity"] ?? ""),
		childrenOnlyStored: drawn.childrenOnlyStored && children > 0,
		childrenAboveMax: drawn.childrenAboveMax && children > drawn.childrenMax,
		parentsOnlyStored: drawn.parentsOnlyStored && claimCount(claims, "parents") > 0,
		parentHealthOnlyStored:
			drawn.parentHealthOnlyStored && isAboveZero(claims["parentHealthInsurance"] ?? ""),
		extrasOnlyStored:
			drawn.extrasOnlyStored && EXTRAS_KEYS.some((key) => isAboveZero(claims[key] ?? "")),
	}
}
