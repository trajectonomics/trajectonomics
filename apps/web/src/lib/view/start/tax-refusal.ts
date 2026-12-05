/**
 * Where a refused Tax save shows (design H §2 and §4): `setup-refusal.ts` maps a tax flag path to its key, and this
 * finds the field the card draws. A key the page draws no field for, or a whole-`tax` path, sits above Next. Pure.
 */
import type { SetupRefusal } from "../../edit/setup-refusal"
import type { TaxModel } from "./tax-types"

/** The last part of the field id each disclosure amount is drawn under, after `tax-extra-<person>-`. */
const EXTRAS: Readonly<Record<string, string>> = {
	lifeInsurance: "life",
	healthInsurance: "health",
	parentHealthInsurance: "parent-health",
	mortgageInterest: "mortgage",
}

/** The return a field sits on: the person the refusal names, else the first card that draws it. */
function cardPerson(
	model: TaxModel,
	persons: readonly string[],
	keep: (ret: TaxModel["returns"][number]) => boolean,
): string | null {
	const named = persons
		.map((person) => model.returns.find((ret) => ret.person === person && keep(ret)))
		.find((ret) => ret !== undefined)
	return named?.person ?? model.returns.find(keep)?.person ?? null
}

/** The disclosure field a key names, when the card that draws it is on the page. */
function extrasFieldId(model: TaxModel, row: string, persons: readonly string[]): string | null {
	const suffix = EXTRAS[row]
	if (suffix === undefined) return null
	const person = cardPerson(model, persons, (one) => one.showExtras)
	const ret = model.returns.find((one) => one.person === person)
	const parent = row !== "parentHealthInsurance" || (ret?.showParentHealth ?? false)
	return ret !== undefined && parent ? `tax-extra-${ret.person}-${suffix}` : null
}

/** The id prefix and the cards that draw each claim a return card holds. */
const CARD_CLAIMS: Readonly<
	Record<string, readonly [string, (ret: TaxModel["returns"][number]) => boolean]>
> = {
	children: ["tax-children", (ret) => ret.showChildren],
	childrenAtHigherRate: ["tax-children", (ret) => ret.showChildren],
	socialSecurity: ["tax-ss", (ret) => ret.showSocialSecurity],
	parents: ["tax-parents", (ret) => ret.showParents],
}

/** The claim field a key names, on the card of the person the refusal names or the first that draws it. */
function claimFieldId(model: TaxModel, row: string, persons: readonly string[]): string | null {
	const claim = CARD_CLAIMS[row]
	if (claim === undefined) return null
	const [prefix, drawn] = claim
	const person = cardPerson(model, persons, drawn)
	return person === null ? null : `${prefix}-${person}`
}

/** The income row a Flow id names, on the card of the person the refusal names or the first that draws that Flow. */
function flowFieldId(model: TaxModel, row: string, persons: readonly string[]): string | null {
	const person = cardPerson(model, persons, (ret) => ret.incomes.some((one) => one.flow === row))
	return person === null ? null : `tax-kind-${person}-${row}`
}

/** The field id a refused key or Flow id names, or null when no card draws it. */
export function taxFieldId(
	model: TaxModel,
	row: string,
	persons: readonly string[] = [],
): string | null {
	if (row === "filing") return model.showFiling ? "tax-filing" : null
	return (
		extrasFieldId(model, row, persons) ??
		claimFieldId(model, row, persons) ??
		flowFieldId(model, row, persons)
	)
}

/** A refusal no card field names, which the form shows above Next. */
export function taxRefusalAbove(
	model: TaxModel,
	refusal: SetupRefusal | null,
): SetupRefusal | null {
	if (refusal === null) return null
	const persons = refusal.persons ?? []
	return refusal.row !== null && taxFieldId(model, refusal.row, persons) !== null ? null : refusal
}
