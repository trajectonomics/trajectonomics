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
export function claimCount(claims: Readonly<Record<string, string>>, key: string): number {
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
