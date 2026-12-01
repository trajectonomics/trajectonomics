/**
 * The `save-setup` body's tax section, its rules, and the filing status the household derives (design H §2 and §4).
 * An earner is an adult who owns an income Flow, and an income of `shared` makes both adults earners; with no income
 * there is no tax call at all. Pure: the answers in, the status `traj scenario tax --filing-status` takes out.
 */
import type { SetupEdit } from "./setup-edit"

/** The filing statuses the setup derives: the CLI's own words, but never a separate salary under a joint rest. */
export type SetupFilingStatus =
	| "single"
	| "married_no_income_spouse"
	| "married_separate"
	| "married_joint"

/** The adults of the household, in the order the answers state them. */
export function adultsOf(body: SetupEdit): string[] {
	return body.people.filter((person) => person.role !== "dependent").map((person) => person.id)
}

/** The adults who own an income Flow, in household order; an income of `shared` makes both adults earners. */
export function earnersOf(body: SetupEdit): string[] {
	const adults = adultsOf(body)
	const earners = new Set<string>()
	for (const income of body.incomes) {
		const owners = income.owner === "shared" ? adults : [income.owner]
		for (const owner of owners) earners.add(owner)
	}
	return adults.filter((adult) => earners.has(adult))
}

/**
 * The filing status the answers state (design H §2): null with no income, `single` for one earner outside a marriage,
 * the spouse status for a married pair's one earner, and separate or joint for its two. Never `single` with two
 * earners, and an unmarried pair of two earners files separately, because each keeps their own return.
 */
export function filingStatus(body: SetupEdit): SetupFilingStatus | null {
	if (body.incomes.length === 0) return null
	const earners = earnersOf(body)
	const hasPartner = body.people.some((person) => person.role === "partner")
	const married = body.married === true
	if (!hasPartner) return "single"
	if (earners.length >= 2) {
		if (!married) return "married_separate"
		return body.tax?.filing === "joint" ? "married_joint" : "married_separate"
	}
	return married ? "married_no_income_spouse" : "single"
}

/**
 * The one person a one-return filing puts its Return on (design H §4): `me` for a joint filing, and otherwise the
 * sole earner. Null for a separate filing, whose two Returns stay their own people's.
 */
export function claimantOf(body: SetupEdit, status: SetupFilingStatus): string | null {
	if (status === "married_separate") return null
	if (status === "married_joint") return "me"
	return earnersOf(body)[0] ?? null
}
