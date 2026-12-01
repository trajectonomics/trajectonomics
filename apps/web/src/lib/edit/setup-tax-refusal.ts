/**
 * The tax step's field for a `scenario tax` refusal path (design H §4): `traj` names the flag's own key, and the step
 * marks the field or card that key belongs to. A path it does not name is no tax field. Pure.
 */
import { keyOf } from "../view/tax-settings/refusal"

const TAX_FIELDS: Readonly<Record<string, string>> = {
	tax: "tax",
	filingStatus: "filing",
	label: "labels",
	children: "children",
	childrenAtHigherRate: "childrenAtHigherRate",
	parents: "parents",
	disabledCare: "disabledCare",
	socialSecurity: "socialSecurity",
	lifeInsurance: "lifeInsurance",
	healthInsurance: "healthInsurance",
	parentHealthInsurance: "parentHealthInsurance",
	spouseLifeInsurance: "spouseLifeInsurance",
	mortgageInterest: "mortgageInterest",
	sharedMortgageInterest: "mortgageInterest",
	donation2x: "donation2x",
	donation1x: "donation1x",
}

/** The tax step's field a refusal path names, or null when it names none. `traj` spells `--social-security`. */
export function taxFieldOf(path: string): string | null {
	return TAX_FIELDS[keyOf(path)] ?? null
}
