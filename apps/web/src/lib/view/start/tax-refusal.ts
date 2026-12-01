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

/** The first return whose card draws a claim field, or null. */
function firstReturn(model: TaxModel, keep: (ret: TaxModel["returns"][number]) => boolean) {
	return model.returns.find(keep)
}

/** The disclosure field a key names, when the card that draws it is on the page. */
function extrasFieldId(model: TaxModel, row: string): string | null {
	const extra = EXTRAS[row]
	if (extra === undefined) return null
	const ret = firstReturn(model, (one) => one.extras)
	const parent = row !== "parentHealthInsurance" || (ret?.showParentHealth ?? false)
	return ret !== undefined && parent ? extra : null
}

/** The claim field a key names, on the first card that draws it. */
function claimFieldId(model: TaxModel, row: string): string | null {
	if (row === "children" || row === "childrenAtHigherRate") {
		const ret = firstReturn(model, () => true)
		return ret === undefined ? null : `tax-children-${ret.person}`
	}
	if (row === "socialSecurity") {
		const ret = firstReturn(model, (one) => one.showSocialSecurity)
		return ret === undefined ? null : `tax-ss-${ret.person}`
	}
	if (row === "parents") {
		const ret = firstReturn(model, (one) => one.showParents)
		return ret === undefined ? null : `tax-parents-${ret.person}`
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
export function taxFieldId(model: TaxModel, row: string): string | null {
	if (row === "filing") return model.showFiling ? "tax-filing" : null
	return extrasFieldId(model, row) ?? claimFieldId(model, row) ?? flowFieldId(model, row)
}

/** A refusal no card field names, which the form shows above Next. */
export function taxRefusalAbove(
	model: TaxModel,
	refusal: SetupRefusal | null,
): SetupRefusal | null {
	if (refusal === null) return null
	return refusal.row !== null && taxFieldId(model, refusal.row) !== null ? null : refusal
}
