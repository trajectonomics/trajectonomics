/** Step Tax's own words and the echoes its cards and picture draw, spread into `words.ts`. */
import { formatMoney } from "../../format/money"

/** The choice a kind list sends for income `traj` cannot leave out of tax (design H §2). */
export const TAX_FREE = "tax-free"

/** The kinds of income the step offers: the ones design H §2 lists, and Tax-free, which blocks Next. */
export const TAX_KINDS: readonly { readonly value: string; readonly label: string }[] = [
	{ value: "income.section40_1", label: "Salary and wages · 40(1)" },
	{ value: "income.section40_2", label: "Fees for services · 40(2)" },
	{ value: "income.section40_8.general", label: "Business and commerce · 40(8)" },
	{ value: "income.section40_5.building", label: "Rent of a building · 40(5)" },
	{ value: "income.section40_4.dividends", label: "Dividends · 40(4)" },
	{ value: "income.section40_4.interest", label: "Interest · 40(4)" },
	{ value: TAX_FREE, label: "Tax-free (gift, scholarship)" },
]

/** The words of each kind, by the id the tax section stores (Tax-free is the page's own). */
export const TAX_KIND_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
	TAX_KINDS.map((kind) => [kind.value, kind.label]),
)

/** The Tax strings, spread into `START_WORDS` so a screen reads one words object. */
export const TAX_WORDS = {
	taxSubtitle: "We filled in what we know. Not sure? Skip. You can set it later on Tax profile.",
	taxMarriedQuestion: "Are you two legally married?",
	taxNotMarried: "Not married",
	taxMarried: "Married",
	taxMarriedHint: "Registered at a district office.",
	taxFilingQuestion: "How do you file?",
	taxSeparately: "Separately",
	taxSeparatelyHint: "The usual choice. Each of you is taxed on your own income.",
	taxTogether: "Together",
	taxTogetherHint:
		"One return for both. For now, social security and insurance limits count once, not once each.",
	taxOwnReturns: "Each of you files your own return.",
	taxSeparateReturns: "Separate returns",
	taxTagSeparate: "Separate",
	taxTagTogether: "Together",
	taxYouTwo: "You two",
	taxTaxedAs: "taxed as",
	taxChange: "Change",
	taxChoose: "Choose",
	taxSocialSecurity: "Social security a year ฿",
	taxOptional: "(optional)",
	taxSocialChip: "Most employees: ฿10,500",
	taxSocialHint: "฿875 a month on your payslip is ฿10,500 a year.",
	taxChildrenHint: "Your legal child, under 20, or up to 25 while studying.",
	taxNoChildStored: "No child is in your household now. Set this to 0 unless you still claim one.",
	taxFewerChildrenStored:
		"Fewer children are in your household now. Lower this unless you still claim them all.",
	taxParentsHint:
		"Aged 60 or more, earning ฿30,000 a year or less, and no brother or sister claims them.",
	taxNoParentStored:
		"No parent is in your household now. Set this to 0 unless you still claim one.",
	taxNoParentHealthStored:
		"No parent is in your household now. Clear this unless you still pay it.",
	taxNoSocialStored: "This income doesn't pay social security. Clear this unless you still pay it.",
	taxExtras: "Insurance and home loan",
	taxStripAfterNext: "Tax: after Next",
	taxBox: "Tax",
	taxLegend: ["costs", "allowances", "taxable", "tax"] as const,
	taxLifeInsurance: "Life insurance a year ฿",
	taxHealthInsurance: "Health insurance a year ฿",
	taxParentHealthInsurance: "Parents' health insurance a year ฿",
	taxMortgageInterest: "Home loan interest a year ฿",
	taxFootnoteFunds:
		"Not counted yet: provident fund, RMF, ThaiESG. If you pay into them, your tax is lower than shown.",
	taxFootnoteEarlier: "Tax counts from today. Pay earlier this year is left out.",
	taxFreeBlocked: "openretire can't leave one income out of tax yet. Skip tax for now.",
	taxNoIncome: "Nobody has an income yet, so there's no tax to set up.",
	taxAfterNext: "Tax after Next",
	taxNoTax: "no tax",
	taxMayFile: "You may still need to file a return.",
	taxNote408: "openretire takes 60% as costs. Only listed kinds of business may use that rate.",
} as const

/** The disclosure's heading, which names its return. */
export function taxExtrasTitle(name: string, joint: boolean): string {
	return `${TAX_WORDS.taxExtras} for ${joint ? "you two" : name} (optional)`
}

/** The line under a disclosure only a stored tax profile keeps drawn. */
export function taxExtrasStored(name: string, joint: boolean): string {
	return joint
		? "Your tax profile claims these. Clear one unless you two still pay it."
		: `${name}'s tax profile claims these. Clear one unless ${name} still pays it.`
}

/** The spouse line: who earns, and who gets the spouse allowance. */
export function taxSpouseLine(partner: string, earner: string): string {
	return `${partner} has no income, so ${earner} gets the spouse allowance.`
}

/** A return's children label, which names the person who claims them. */
export function taxChildrenLabel(name: string, joint: boolean): string {
	return joint ? "Children you two claim" : `Children ${name} claims`
}

/** A return's parents label, which names the person who claims them. */
export function taxParentsLabel(name: string, joint: boolean): string {
	return joint ? "Parents you two claim" : `Parents ${name} claims`
}

/** The sentence under an income whose kind nobody chose yet. */
export function taxMissingKind(label: string): string {
	return `Choose how ${label} is taxed, or skip.`
}

/** A due amount as the picture says it: exact, less a ".00" that states nothing (the summary keeps it exact). */
export function taxDue(amount: string): string {
	return formatMoney(amount.endsWith(".00") ? amount.slice(0, -3) : amount)
}

/** The picture's line above the bars: "Tax in 2027". */
export function taxIn(year: number): string {
	return `Tax in ${year}`
}

/** The phone strip's line for one Return: "Tax 2027", without "in". */
export function taxYearShort(year: number): string {
	return `Tax ${year}`
}
