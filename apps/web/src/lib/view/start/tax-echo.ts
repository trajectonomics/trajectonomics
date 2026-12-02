/** The echo step Tax's picture draws before a save (design H §3): the ring and tag, each adult's income echoes and
 * claim chips, and one dashed line per Return into the Tax box. Pure: the model in, the echo out. */

import { formatMoney, isAboveZero } from "../../format/money"
import { typedAmount } from "../plan-items/form"
import type { TaxChips, TaxEcho, TaxIncomeEcho } from "./tax-scene-types"
import type { TaxModel } from "./tax-types"
import { TAX_WORDS } from "./tax-words"
import { incomeEcho } from "./work-words"
import type { ScenePerson } from "./you-scene"

/** The claim chips one Return draws: its social security, its children and its parents, when each is above zero. */
function chipsOf(ret: TaxModel["returns"][number]): readonly string[] {
	const chips: string[] = []
	const social = typedAmount(ret.claims["socialSecurity"] ?? "")
	if (social !== null && isAboveZero(social)) chips.push(taxSocialSecurityChip(social))
	if (ret.childrenClaim > 0) chips.push(taxChildChip(ret.childrenClaim))
	if (ret.parentsClaim > 0) chips.push(taxParentChip(ret.parentsClaim))
	return chips
}

/** The filing tag the picture states: the filing choice, or "Separate returns" for an unmarried pair. */
function tagOf(model: TaxModel): string | null {
	if (model.ownReturns) return TAX_WORDS.taxSeparateReturns
	if (!model.showFiling) return null
	return model.filing === "joint" ? TAX_WORDS.taxTagTogether : TAX_WORDS.taxTagSeparate
}

/** Each adult's income echoes: their own income Flows, and a shared one under both. */
function incomeEchoes(model: TaxModel, adults: readonly ScenePerson[]): readonly TaxIncomeEcho[] {
	const seen = new Set<string>()
	const incomes = model.returns
		.flatMap((ret) => ret.incomes)
		.filter((income) => {
			if (seen.has(income.flow)) return false
			seen.add(income.flow)
			return true
		})
	return adults.map((person) => ({
		person: person.id,
		lines: incomes
			.filter((income) => income.owner === person.id || income.owner === "shared")
			.map((income) => incomeEcho(income.label, income.amount, income.frequency)),
	}))
}

/** The echo: a joint Return's chips sit under both adults, and every Return has its own line into the Tax box. */
export function taxEcho(model: TaxModel, people: readonly ScenePerson[]): TaxEcho {
	const adults = people.filter((person) => person.role !== "dependent")
	const chips: TaxChips[] = model.returns.flatMap((ret) => {
		const ids = ret.joint ? adults.map((person) => person.id) : [ret.person]
		return ids.map((id) => ({
			person: id,
			name: adults.find((person) => person.id === id)?.name ?? ret.name,
			chips: chipsOf(ret),
		}))
	})
	return {
		ring: model.married && model.hasPartner,
		tag: tagOf(model),
		chips,
		incomes: incomeEchoes(model, adults),
		lines: model.hasIncome
			? model.returns.map((ret) => ({
					key: ret.person,
					name: ret.name,
					text: TAX_WORDS.taxAfterNext,
				}))
			: [],
		tax: model.hasIncome ? TAX_WORDS.taxBox : null,
	}
}

/** The claim chip a social security amount draws: "SS ฿10,500". */
export function taxSocialSecurityChip(amount: string): string {
	return `SS ฿${formatMoney(amount)}`
}

/** A children claim chip: "1 child", "2 children". */
export function taxChildChip(count: number): string {
	return count === 1 ? "1 child" : `${count} children`
}

/** A parents claim chip: "1 parent", "2 parents". */
export function taxParentChip(count: number): string {
	return count === 1 ? "1 parent" : `${count} parents`
}
