/** Step Have & owe's own words and the echoes its picture and list draw, spread into `words.ts`. */
import { formatCompact, formatMoney } from "../../format"

/** The Have & owe strings, spread into `START_WORDS` so a screen reads one words object. */
export const HAVE_WORDS = {
	haveSubtitle: "Rough is fine. You can change it any time.",
	inYourLedger: "In your ledger",
	addAnother: "+ Add",
	skip: "Skip for now",
	worth: "Worth today ฿",
	stillOwed: "Still owed ฿",
	overdrawnValue: "Overdrawn ฿",
	overpaidValue: "Overpaid ฿",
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

/** The CLI's digits without a leading minus, and whether one was there. */
function signed(amount: string): { readonly digits: string; readonly negative: boolean } {
	return amount.startsWith("-")
		? { digits: amount.slice(1), negative: true }
		: { digits: amount, negative: false }
}

/** Which way a listed Account's value points. */
type Direction = "worth" | "overdrawn" | "owed" | "overpaid"

/**
 * A listed value's digits without their sign, and the direction the sign states: an asset below zero is overdrawn, a
 * debt below zero is owed and above it overpaid. Zero keeps its Account's ordinary direction, because it has none.
 */
function directionOf(amount: string, side: "have" | "owe") {
	const { digits, negative } = signed(amount)
	const zero = /^0+(?:\.0+)?$/.test(digits)
	const direction: Direction =
		side === "have"
			? negative && !zero
				? "overdrawn"
				: "worth"
			: negative || zero
				? "owed"
				: "overpaid"
	return { digits, direction }
}

/** The words a listed row's value line opens with, by direction. */
const VALUE_WORDS: Readonly<Record<Direction, string>> = {
	worth: HAVE_WORDS.worth,
	overdrawn: HAVE_WORDS.overdrawnValue,
	owed: HAVE_WORDS.stillOwed,
	overpaid: HAVE_WORDS.overpaidValue,
}

/** The word a bar's amount ends with, by direction. */
const AMOUNT_END: Readonly<Record<Direction, string>> = {
	worth: "",
	overdrawn: ` ${HAVE_WORDS.overdrawn}`,
	owed: ` ${HAVE_WORDS.owed}`,
	overpaid: ` ${HAVE_WORDS.overpaid}`,
}

/** One listed row's value line: "Worth today ฿250,000.00", "Overpaid ฿200.00". */
export function listedValue(amount: string, side: "have" | "owe"): string {
	const { digits, direction } = directionOf(amount, side)
	return `${VALUE_WORDS[direction]}${formatMoney(digits)}`
}

/** A bar's amount compact for the picture, exact for the screen reader's summary and the hover title. */
export interface BarAmount {
	readonly compact: string
	readonly exact: string
}

/** A typed row's bar amount: "฿120k", "฿300k owed", exact in `exact`. */
export function haveAmount(amount: string, side: "have" | "owe"): BarAmount {
	const digits = side === "owe" ? owedAmount(amount) : amount
	const end = side === "owe" ? AMOUNT_END.owed : ""
	return { compact: `฿${formatCompact(digits)}${end}`, exact: `฿${formatMoney(digits)}${end}` }
}

/** A listed bar's amount, its sign naming the direction: "฿9.58 overdrawn", "฿184k owed". */
export function listedAmount(amount: string, side: "have" | "owe"): BarAmount {
	const { digits, direction } = directionOf(amount, side)
	const end = AMOUNT_END[direction]
	return { compact: `฿${formatCompact(digits)}${end}`, exact: `฿${formatMoney(digits)}${end}` }
}

/** One bar's echo: its Account's name, then its amount. */
export function haveEcho(name: string, amount: string): string {
	return `${name} ${amount}`
}

/** A line that says whose it is: "Ton: Savings ฿120,000". */
export function ownedLine(owner: string, line: string): string {
	return `${owner}: ${line}`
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
