/**
 * Step Have & owe's rows (design): the Accounts the ledger already holds, the new rows a person adds, the next step
 * and the naming and amount rules. Pure: money stays the CLI's string or the one the person typed.
 */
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
}

/** The rows the step holds: the ledger's own first, then the new ones. */
export interface HaveAnswers {
	readonly listed: readonly HaveListedRow[]
	readonly rows: readonly HaveRow[]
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

const PLAIN = /^\d+(?:\.\d+)?$/

/**
 * What is wrong with a new row's amount, or null: a minus, a bad shape or too many digits, and for a debt an empty or
 * zero amount. An asset may be empty or ฿0: a first jobber's new bank account often holds nothing yet (design C).
 */
export function valueProblem(value: string, side: "have" | "owe"): string | null {
	const plain = value.replace(/[,\s]/g, "")
	const empty = plain === "" || /^0(?:\.0*)?$/.test(plain)
	if (empty) return side === "owe" ? HAVE_WORDS.haveOwedNeeded : null
	if (plain.startsWith("-") || plain.startsWith("−")) return HAVE_WORDS.haveValueNegative
	if (!PLAIN.test(plain)) return HAVE_WORDS.haveValueFormat
	const [whole = "", fraction = ""] = plain.split(".")
	if (fraction.length > 2) return HAVE_WORDS.haveValuePlaces
	return whole.length > 13 ? HAVE_WORDS.haveValueLarge : null
}

/** The first problem a new row shows: its name, then its amount. */
export function rowProblem(row: HaveRow, taken: readonly string[]): string | null {
	return nameProblem(row.name, taken) ?? valueProblem(row.value, tileOf(row.tile).side)
}

export { haveAnswersOf } from "./have-read"
