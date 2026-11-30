import { typedAmount } from "../plan-items/form"
import { type TileId, tileOf } from "./tiles"

/** The most characters a new account's name may hold. */
export const NAME_MAX = 60

/** One name the ledger already holds, and whether the account is closed. */
export interface TakenName {
	readonly name: string
	readonly archived: boolean
}

/** What is wrong with a draft, at the field it names. */
export interface FieldProblems {
	name?: string
	value?: string
}

/** The row the form sends, or the problems that hold it. */
export type Checked =
	| {
			ok: true
			row: { name: string; type: "asset" | "liability"; currency: "THB"; value: string }
	  }
	| { ok: false; problems: FieldProblems }

const AMOUNT_SHAPE = "Enter an amount such as 12500 or 12500.50."

/** What is wrong with a name, first match wins; names are case-sensitive and compared exactly. */
function nameProblem(name: string, names: readonly TakenName[]): string | null {
	if (name === "") return "Enter a name."
	if ([...name].length > NAME_MAX) return "Use 60 characters or fewer."
	if (name === "Opening balances") return "This name holds your starting values. Pick another name."
	const taken = names.find((one) => one.name === name)
	if (taken === undefined) return null
	return taken.archived
		? `A closed account is called ${name}. Pick another name.`
		: `You already have ${name}. Pick another name.`
}

/** What is wrong with a value's sign, if anything. */
function signProblem(value: string, debt: boolean): string | null {
	if (!value.startsWith("-") && !value.startsWith("−")) return null
	return debt ? "Enter what you still owe, with no minus sign." : "Enter 0 or more."
}

/** What is wrong with a value's shape, if anything: the decimal, the places and the size. */
function shapeProblem(value: string): string | null {
	const plain = typedAmount(value)
	if (plain === null) return AMOUNT_SHAPE
	const [whole = "", fraction = ""] = plain.split(".")
	if (fraction.length > 2) return "Use at most 2 decimal places."
	return whole.length > 13 ? "That number is too large." : null
}

/** What is wrong with a value, first match wins. */
function valueProblem(value: string, debt: boolean): string | null {
	if (value === "")
		return debt ? "Enter what you still owe. 0 is fine." : "Enter what it is worth. 0 is fine."
	return signProblem(value, debt) ?? shapeProblem(value)
}

/** Checks one tile's draft: both fields at once, then the row to send with the name trimmed and commas gone. */
export function checkAccount(
	draft: { tile: TileId; name: string; value: string },
	names: readonly TakenName[],
): Checked {
	const name = draft.name.trim()
	const value = draft.value.trim()
	const debt = tileOf(draft.tile).type === "liability"
	const nameText = nameProblem(name, names)
	const valueText = valueProblem(value, debt)
	if (nameText !== null || valueText !== null) {
		const problems: FieldProblems = {}
		if (nameText !== null) problems.name = nameText
		if (valueText !== null) problems.value = valueText
		return { ok: false, problems }
	}
	const plain = typedAmount(value)
	if (plain === null) return { ok: false, problems: { value: AMOUNT_SHAPE } }
	return {
		ok: true,
		row: { name, type: debt ? "liability" : "asset", currency: "THB", value: plain },
	}
}
