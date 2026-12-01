/**
 * Step Have & owe's rows (design): the Accounts the ledger already holds, the new rows a person adds, the next step
 * and the naming and amount rules. Pure: money stays the CLI's string or the one the person typed.
 */
import { typedAmount } from "../plan-items/form"
import type { TakenName } from "./form"
import { HAVE_WORDS, haveNameTaken } from "./have-words"
import { type TileId, tileOf } from "./tiles"
import type { SetupOwner } from "./you"

/** The most characters a new Account's name may hold. */
export const HAVE_NAME_MAX = 80

/** One Account already in the ledger, as list 1 draws it. */
export interface HaveListedRow {
	readonly id: string
	readonly name: string
	readonly side: "have" | "owe"
	readonly amount: string | null
	readonly owner: SetupOwner
}

/** One Account a person adds in this visit, before it is written to the ledger. */
export interface HaveRow {
	readonly key: string
	readonly tile: TileId
	readonly name: string
	readonly value: string
	readonly owner: SetupOwner
	/** The Bank account prompt a ledger with no asset opens on: it is sent only once its value is typed. */
	readonly placeholder?: boolean
}

/** The rows the step holds: the ledger's own first, then the new ones. */
export interface HaveAnswers {
	readonly listed: readonly HaveListedRow[]
	readonly rows: readonly HaveRow[]
}

/** What is wrong with a new row, at the field it names. */
export interface HaveRowProblems {
	readonly name?: string
	readonly value?: string
}

/** The path the step's Next opens: Tax with an income in the stored answers, else Stop. */
export function haveNextPath(hasIncome: boolean): "/start/tax/" | "/start/stop/" {
	return hasIncome ? "/start/tax/" : "/start/stop/"
}

/** What is wrong with a new row's name, or null: blank, over 80, the reserved one, or already used. */
export function nameProblem(name: string, taken: readonly string[]): string | null {
	const plain = name.trim()
	if (plain === "") return HAVE_WORDS.haveNameNeeded
	if ([...plain].length > HAVE_NAME_MAX) return HAVE_WORDS.haveNameTooLong
	if (plain === "Opening balances") return HAVE_WORDS.haveNameReserved
	return taken.includes(plain) ? haveNameTaken(plain) : null
}

/** The names a row may not repeat: the ledger's, and the other new rows'. */
export function takenNamesOf(
	names: readonly TakenName[],
	rows: readonly HaveRow[],
	except: string | null,
): readonly string[] {
	return [
		...names.map((one) => one.name),
		...rows.flatMap((row) =>
			row.key === except || row.name.trim() === "" ? [] : [row.name.trim()],
		),
	]
}

/**
 * What is wrong with a new row's amount, or null. The amount is read by `typedAmount`, so a comma is a thousands
 * separator only ("9000,50" is refused, never read as 900050). A minus is refused, and so are a bad shape, more
 * than two places and too many digits. An asset may be empty or ฿0: a first jobber's new bank account often holds
 * nothing yet (design C). A debt needs an amount above zero.
 */
export function valueProblem(value: string, side: "have" | "owe"): string | null {
	if (value.trim() === "") {
		return side === "owe" ? HAVE_WORDS.haveOwedNeeded : null
	}
	const plain = typedAmount(value)
	if (plain === null) return HAVE_WORDS.haveValueFormat
	if (plain.startsWith("-")) return HAVE_WORDS.haveValueNegative
	if (side === "owe" && /^0(?:\.0*)?$/.test(plain)) return HAVE_WORDS.haveOwedNeeded
	const [whole = "", fraction = ""] = plain.split(".")
	if (fraction.length > 2) return HAVE_WORDS.haveValuePlaces
	return whole.length > 13 ? HAVE_WORDS.haveValueLarge : null
}

/** What is wrong with a new row, at each field that is wrong. */
export function rowProblems(row: HaveRow, taken: readonly string[]): HaveRowProblems {
	const name = nameProblem(row.name, taken)
	const value = valueProblem(row.value, tileOf(row.tile).side)
	return {
		...(name === null ? {} : { name }),
		...(value === null ? {} : { value }),
	}
}

export { haveAnswersOf } from "./have-read"
