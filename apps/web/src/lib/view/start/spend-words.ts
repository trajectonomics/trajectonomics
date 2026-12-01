/** Step Spending's own words and cost echoes, re-exported by `words.ts` where every Start string is kept. */
import { formatMoney } from "../../format/money"

/** The Spending strings, spread into `START_WORDS` so a screen reads one words object. */
export const SPEND_WORDS = {
	spendSubtitle: "Rough is fine. You can change it any time.",
	eachMonth: "Each month",
	homeRent: "Home & rent",
	food: "Food",
	gettingAround: "Getting around",
	billsPhone: "Bills & phone",
	familySupport: "Family support",
	healthInsurance: "Health & insurance",
	funShopping: "Fun & shopping",
	shared: "Shared",
	paidBy: "Paid by",
	until: "Until",
	forLife: "for life",
	addSomething: "+ Something else",
	costWord: "cost",
	costNameNeeded: "Name this cost, or remove this row.",
	spendNameFormat: "Choose a name of 80 characters or fewer.",
	spendAmountNeeded: "Enter an amount above zero, or leave it empty.",
	spendAmountFormat: "Enter an amount such as 25000.",
	costsForPeople: "People you look after",
} as const

/** A dependent's cost label: "Costs for Mai". */
export function costsFor(name: string): string {
	return `Costs for ${name}`
}

/** A child's Until option: "they turn 22". */
export function turnsAt(age: number): string {
	return `they turn ${age}`
}

/** One cost's echo on the picture: "Food ฿8,000/mo", "Insurance ฿12,000/yr". */
export function spendEcho(label: string, amount: string, frequency: "monthly" | "annual"): string {
	return `${label} ฿${formatMoney(amount)}${frequency === "monthly" ? "/mo" : "/yr"}`
}

/** A cost's local end echo: "until 22", or "for life". */
export function untilEcho(age: number | null): string {
	return age === null ? SPEND_WORDS.forLife : `until ${age}`
}

/** A stored end read out with its person: "until Mai turns 22", or "for Mai's life". */
export function untilFor(name: string | null, age: number | null): string {
	if (age === null) return name === null ? SPEND_WORDS.forLife : `for ${name}'s life`
	return name === null ? untilEcho(age) : `until ${name} turns ${age}`
}

/** A cost's end year from the stored plan: "until 2043". */
export function untilYear(year: number): string {
	return `until ${year}`
}

/** The plan's own Spending line after a save: "Spending in 2027: ฿50,700.00". */
export function spendingIn(year: number, amount: string): string {
	return `Spending in ${year}: ฿${formatMoney(amount)}`
}

/** What the plan keeps after its spending: "Saved ฿4,800.00". */
export function savedAmount(amount: string): string {
	return `Saved ฿${formatMoney(amount)}`
}

/** What the plan is short after its spending: "Short ฿500.00". */
export function shortAmount(amount: string): string {
	return `Short ฿${formatMoney(amount)}`
}

/** A Remove button's accessible name: "Remove Insurance of Ploy". */
export function removeCostName(label: string, owner: string): string {
	const named = label.trim() === "" ? SPEND_WORDS.costWord : label.trim()
	return `Remove ${named} of ${owner}`
}
