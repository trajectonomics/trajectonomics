/**
 * Where a refused Tax save shows (design H §2 and §4): `setup-refusal.ts` maps a tax flag path to its key, and this
 * finds the field the card draws. A key the page draws no field for, or a whole-`tax` path, sits above Next. Pure.
 */
import type { SetupRefusal } from "../../edit/setup-refusal"
import type { TaxModel } from "./tax-types"

/** The field each disclosure amount is drawn in. */
const EXTRAS: Readonly<Record<string, string>> = {
	lifeInsurance: "tax-extra-life",
	healthInsurance: "tax-extra-health",
	parentHealthInsurance: "tax-extra-parent-health",
	mortgageInterest: "tax-extra-mortgage",
}

/** The return a claim field sits on: the person the refusal names, else the first card that draws it. */
function claimPerson(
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
	const extra = EXTRAS[row]
	if (extra === undefined) return null
	const person = claimPerson(model, persons, (one) => one.extras)
	const ret = model.returns.find((one) => one.person === person)
	const parent = row !== "parentHealthInsurance" || (ret?.showParentHealth ?? false)
	return ret !== undefined && parent ? extra : null
}

/** The claim field a key names, on the card of the person the refusal names or the first that draws it. */
function claimFieldId(model: TaxModel, row: string, persons: readonly string[]): string | null {
	if (row === "children" || row === "childrenAtHigherRate") {
		const person = claimPerson(model, persons, () => true)
		return person === null ? null : `tax-children-${person}`
	}
	if (row === "socialSecurity") {
		const person = claimPerson(model, persons, (one) => one.showSocialSecurity)
		return person === null ? null : `tax-ss-${person}`
	}
	if (row === "parents") {
		const person = claimPerson(model, persons, (one) => one.showParents)
		return person === null ? null : `tax-parents-${person}`
	}
	return null
}

/** The income row a Flow id names, when a card draws that Flow. */
function flowFieldId(model: TaxModel, row: string): string | null {
	return model.returns.some((ret) => ret.incomes.some((one) => one.flow === row))
		? `tax-kind-${row}`
		: null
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
		flowFieldId(model, row)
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
