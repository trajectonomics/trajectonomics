/** Step Tax's claim values (design H §2): the fixed order the tax section writes, zeros left out, the defaults a return
 * starts from, and the claims one card holds. Pure: the answers and the drafts in, the claim strings out. */
import type { SetupBody } from "../../edit/setup-edit"
import { TAX_FLAG_KEYS } from "../../edit/tax-flags"
import { type ClaimDefaults, claimDefaults } from "./tax-defaults"
import { statusBody } from "./tax-people"
import type { TaxDrafts } from "./tax-types"

/** The claim keys, without the filing status, in the order the argv writes them. */
export const CLAIM_KEYS = TAX_FLAG_KEYS.filter((key) => key !== "filingStatus")

/** The claims a body states as text: zeros and empties left out, every other value kept, in the fixed order. */
export function normalizeClaims(
	claims: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
	const out: Record<string, string> = {}
	for (const key of CLAIM_KEYS) {
		const value = claims[key]
		if (value === undefined || value.trim() === "" || Number(value) === 0) continue
		out[key] = value
	}
	return out
}

/** The defaults a return starts from: the children and their higher rate, and never a parent. */
export function defaultClaims(defaults: ClaimDefaults | undefined): Record<string, string> {
	if (defaults === undefined) return {}
	const claims: Record<string, string> = {}
	if (defaults.children > 0) {
		claims["children"] = String(defaults.children)
		claims["childrenAtHigherRate"] = String(defaults.childrenAtHigherRate)
	}
	if (defaults.parents > 0) claims["parents"] = String(defaults.parents)
	return claims
}

/** A claim count read from the text, or zero. */
export function claimCount(
	claims: Readonly<Record<string, string | undefined>>,
	key: string,
): number {
	const value = claims[key]
	const count = value === undefined ? 0 : Number(value)
	return Number.isInteger(count) && count >= 0 ? count : 0
}

/** The claims one return states: the stored profile's, else the status's defaults, then this visit's changes. */
export function claimsFor(
	body: SetupBody,
	person: string,
	drafts: TaxDrafts | null,
): Readonly<Record<string, string>> {
	const stored = body.tax?.returns.find((entry) => entry.person === person)?.claims
	const defaults =
		stored === undefined ? claimDefaults(statusBody(body, drafts))[person] : undefined
	return normalizeClaims({ ...defaultClaims(defaults), ...stored, ...drafts?.claims[person] })
}

/** The fields one Return's card draws, which claims it shows and sends. */
export interface ClaimFields {
	readonly socialSecurity?: boolean
	readonly children?: boolean
	readonly parents?: boolean
	readonly extras?: boolean
	readonly parentHealth?: boolean
}

/** The claim keys the disclosure draws: its insurance amounts and the home loan's interest. */
const DISCLOSURE_KEYS = ["lifeInsurance", "healthInsurance", "mortgageInterest"] as const

/** The keys a card's fields draw. */
function shownKeys(fields: ClaimFields): ReadonlySet<string> {
	const shown = new Set<string>()
	if (fields.extras === true) for (const key of DISCLOSURE_KEYS) shown.add(key)
	if (fields.extras === true && fields.parentHealth === true) shown.add("parentHealthInsurance")
	if (fields.socialSecurity === true) shown.add("socialSecurity")
	if (fields.children === true) {
		shown.add("children")
		shown.add("childrenAtHigherRate")
	}
	if (fields.parents === true) shown.add("parents")
	return shown
}

/**
 * The claims a Return's card draws and sends: a value typed this visit into a field no longer shown gives way to the
 * stored value, and a key with nothing stored is left out, so hiding a field never erases a stored claim.
 */
export function claimsShown(
	body: SetupBody,
	person: string,
	drafts: TaxDrafts | null,
	fields: ClaimFields,
): Record<string, string> {
	const shown = shownKeys(fields)
	const claims = { ...claimsFor(body, person, drafts) }
	const stored: Readonly<Record<string, string | undefined>> =
		body.tax?.returns.find((entry) => entry.person === person)?.claims ?? {}
	const typed = drafts?.claims[person] ?? {}
	for (const [key, value] of Object.entries(typed)) {
		if (shown.has(key) || value === stored[key]) continue
		const kept = stored[key]
		if (kept === undefined) delete claims[key]
		else claims[key] = kept
	}
	return claims
}
