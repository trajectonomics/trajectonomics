/** What step Tax checks before any write (design H §2): an income whose kind nobody chose, Tax-free, and every
 * optional amount that is not a number `typedAmount` reads. Pure: the model in, the field messages out. */
import { typedAmount } from "../plan-items/form"
import type { TaxModel, TaxReturnView } from "./tax-types"
import { TAX_WORDS, taxMissingKind } from "./tax-words"
import { START_WORDS as W } from "./words"

/** The disclosure amounts, and the last part of the id each card draws them under. */
const EXTRAS = [
	["lifeInsurance", "life"],
	["healthInsurance", "health"],
	["parentHealthInsurance", "parent-health"],
	["mortgageInterest", "mortgage"],
] as const

type Message = readonly [string, string]

/** What is wrong with an optional amount, or null: empty is fine, a minus, a bad shape, too many places or digits is not. */
export function taxAmountProblem(value: string | undefined): string | null {
	const text = (value ?? "").trim()
	if (text === "") return null
	const plain = typedAmount(text)
	if (plain === null) return W.haveValueFormat
	if (plain.startsWith("-")) return W.haveValueNegative
	const [whole = "", fraction = ""] = plain.split(".")
	if (fraction.length > 2) return W.haveValuePlaces
	return whole.length > 15 ? W.haveValueLarge : null
}

/** The element a field message focuses: a kind problem lands on its row's Change control, every other on the field. */
export function taxFocusId(problemId: string): string {
	const prefix = "tax-kind-"
	return problemId.startsWith(prefix) ? `tax-change-${problemId.slice(prefix.length)}` : problemId
}

/** An income whose kind nobody chose, or whose kind is Tax-free. */
function incomeMessages(ret: TaxReturnView): readonly Message[] {
	return ret.incomes.flatMap((income) => {
		// A shared income is drawn on both cards, so the id names the card too.
		const id = `tax-kind-${ret.person}-${income.flow}`
		if (income.missing) return [[id, taxMissingKind(income.label)] as const]
		if (income.taxFree) return [[id, TAX_WORDS.taxFreeBlocked] as const]
		return []
	})
}

/** Every optional amount this card draws, by its field id: only the fields the card actually shows. */
function amountFields(ret: TaxReturnView): readonly (readonly [string, string | undefined])[] {
	const extras = EXTRAS.filter(
		([key]) => ret.showExtras && (key !== "parentHealthInsurance" || ret.showParentHealth),
	)
	return [
		...(ret.showSocialSecurity
			? [[`tax-ss-${ret.person}`, ret.claims["socialSecurity"]] as const]
			: []),
		...extras.map(
			([key, suffix]) => [`tax-extra-${ret.person}-${suffix}`, ret.claims[key]] as const,
		),
	]
}

/** The amounts that are not a number `typedAmount` reads, by their field id. */
function amountMessages(ret: TaxReturnView): readonly Message[] {
	return amountFields(ret).flatMap(([id, value]) => {
		const found = taxAmountProblem(value)
		return found === null ? [] : [[id, found] as const]
	})
}

/** The field messages the cards show, by the field id each draws. */
export function taxProblems(model: TaxModel): ReadonlyMap<string, string> {
	const problems = new Map<string, string>()
	for (const ret of model.returns) {
		for (const [id, message] of [...incomeMessages(ret), ...amountMessages(ret)])
			problems.set(id, message)
	}
	return problems
}
