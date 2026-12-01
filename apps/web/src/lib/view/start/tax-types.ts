/** Step Tax's page model types (design H §2): the incomes and return cards, the visit's drafts, and the model. */
import type { SetupFilingStatus } from "../../edit/setup-tax"
import type { SetupOwner } from "./you"

/** One income as its card draws it, with the kind it is filed under (null until someone picks one). */
export interface TaxIncomeView {
	readonly flow: string
	readonly label: string
	readonly amount: string
	readonly frequency: "monthly" | "annual"
	readonly owner: SetupOwner
	readonly kind: string | null
	readonly missing: boolean
	readonly taxFree: boolean
}

/** One return's card: its person, incomes, claim values, the limits its selects offer, and the disclosure. */
export interface TaxReturnView {
	readonly person: string
	readonly name: string
	readonly joint: boolean
	readonly incomes: readonly TaxIncomeView[]
	readonly claims: Readonly<Record<string, string>>
	readonly childrenClaim: number
	readonly parentsClaim: number
	readonly showSocialSecurity: boolean
	readonly childrenMax: number
	/** The child count the stored tax claims, which keeps the select drawn after the child leaves. */
	readonly childrenStored: number
	/** Whether the children select shows only because a stored claim is above zero. */
	readonly childrenOnlyStored: boolean
	readonly parentsMax: number
	/** The parent count the stored tax claims, which keeps the select drawn when no parent is in the household. */
	readonly parentsStored: number
	readonly showParents: boolean
	readonly showParentHealth: boolean
	readonly extras: boolean
}

/** What the visit changed, in the strings the tax section and the household hold. */
export interface TaxDrafts {
	readonly married: boolean
	readonly filing: "separate" | "joint"
	readonly kinds: Readonly<Record<string, string>>
	readonly claims: Readonly<Record<string, Readonly<Record<string, string>>>>
}

/** The page model: the questions shown, the return cards, and the kind each income is filed under. */
export interface TaxModel {
	readonly status: SetupFilingStatus | null
	readonly hasIncome: boolean
	readonly hasPartner: boolean
	readonly married: boolean
	readonly filing: "separate" | "joint"
	readonly showMarried: boolean
	readonly showFiling: boolean
	readonly ownReturns: boolean
	readonly spouseLine: string | null
	readonly returns: readonly TaxReturnView[]
	readonly kinds: Readonly<Record<string, string>>
}
