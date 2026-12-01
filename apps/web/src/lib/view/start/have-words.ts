/** Step Have & owe's own words and the echoes its picture and list draw, spread into `words.ts`. */
import { formatMoney } from "../../format/money"

/** The Have & owe strings, spread into `START_WORDS` so a screen reads one words object. */
export const HAVE_WORDS = {
	haveSubtitle: "Rough is fine. You can change it any time.",
	inYourLedger: "In your ledger",
	addAnother: "+ Add",
	skip: "Skip for now",
	worth: "Worth today ฿",
	stillOwed: "Still owed ฿",
	owed: "owed",
	overdrawn: "overdrawn",
	overpaid: "overpaid",
	accountWord: "account",
	haveNameNeeded: "Name this account, or remove this row.",
	haveNameTooLong: "Choose a name of 80 characters or fewer.",
	haveNameReserved: "This name holds your starting values. Pick another name.",
	haveOwedNeeded: "Enter what you still owe, above zero.",
	haveValueFormat: "Enter an amount such as 12500 or 12500.50.",
	haveValueNegative: "Enter an amount above zero, with no minus sign.",
	haveValuePlaces: "Use at most 2 decimal places.",
	haveValueLarge: "That number is too large.",
	nextTax: "Next: your tax",
	nextStop: "Next: when you stop",
	newAccount: "New account",
	leaveEmptyToSkip: "Leave empty to skip.",
	accountsUnknown: "Your accounts could not be read. Reload, or skip for now.",
} as const

/** The amount a debt is echoed with: the CLI states a liability negative, and "owed" makes it positive. */
export function owedAmount(amount: string): string {
	return amount.startsWith("-") ? amount.slice(1) : amount
}

/** One row's current value: "Worth today ฿250,000.00". */
export function worthToday(amount: string): string {
	return `${HAVE_WORDS.worth}${formatMoney(amount)}`
}

/** One debt's current value: "Still owed ฿12,000.00". */
export function stillOwed(amount: string): string {
	return `${HAVE_WORDS.stillOwed}${formatMoney(owedAmount(amount))}`
}

/** One bar's echo: "Savings ฿120,000", "Car loan ฿300,000 owed". */
export function haveEcho(name: string, amount: string, side: "have" | "owe"): string {
	return side === "have"
		? `${name} ฿${formatMoney(amount)}`
		: `${name} ฿${formatMoney(owedAmount(amount))} ${HAVE_WORDS.owed}`
}

/** The CLI's digits without a leading minus, and whether one was there. */
function signed(amount: string): { readonly digits: string; readonly negative: boolean } {
	return amount.startsWith("-")
		? { digits: amount.slice(1), negative: true }
		: { digits: amount, negative: false }
}

/**
 * One listed bar's echo, its sign naming the side: "Savings ฿120,000", "Fund ฿9.58 overdrawn", "Loan ฿184,000 owed",
 * "Loan ฿50.00 overpaid". Zero keeps its Account's ordinary words, because it has no direction.
 */
export function listedEcho(name: string, amount: string, side: "have" | "owe"): string {
	const { digits, negative } = signed(amount)
	if (/^0+(?:\.0+)?$/.test(digits)) return haveEcho(name, digits, side)
	if (side === "have") {
		return negative
			? `${name} ฿${formatMoney(digits)} ${HAVE_WORDS.overdrawn}`
			: `${name} ฿${formatMoney(digits)}`
	}
	return negative
		? `${name} ฿${formatMoney(digits)} ${HAVE_WORDS.owed}`
		: `${name} ฿${formatMoney(digits)} ${HAVE_WORDS.overpaid}`
}

/** The picture's net worth line after a save: "Net worth: ฿238,000.00". */
export function netWorthLine(amount: string): string {
	return `Net worth: ฿${formatMoney(amount)}`
}

/** The Next label: the Tax step only when the stored answers hold an income. */
export function haveNextLabel(hasIncome: boolean): string {
	return hasIncome ? HAVE_WORDS.nextTax : HAVE_WORDS.nextStop
}

/** A name another account holds: "There is already an account called Cash. Pick another name." */
export function haveNameTaken(name: string): string {
	return `There is already an account called ${name}. Pick another name.`
}

/** A Remove button's accessible name: "Remove Car loan of Shared". */
export function removeAccountName(name: string, owner: string): string {
	const named = name.trim() === "" ? HAVE_WORDS.accountWord : name.trim()
	return `Remove ${named} of ${owner}`
}
