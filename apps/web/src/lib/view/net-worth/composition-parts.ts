/**
 * The named slices of one ring (web ADR 0046). A money string becomes a number only through `toChartNumber`, to
 * place an arc; no figure is added, subtracted or rounded here.
 */
import { toChartNumber } from "../../chart"
import { dropLeadingMinus } from "../../format/direction"

export type PartTone = "one" | "two" | "three" | "other" | "debt"

/** One named slice of a ring: the CLI's string (owed amounts without the minus) and a placement number. */
export interface DonutPart {
	readonly key: string
	readonly label: string
	readonly amount: string
	readonly tone: PartTone
	readonly value: number
}

export interface CompositionAt {
	readonly kind: "today" | "past" | "future"
	readonly date: string
	readonly currency: string
	readonly total: string | null
	readonly assets: readonly DonutPart[]
	readonly debts: readonly DonutPart[]
	readonly caption: string
}

/** One account, named by the same lookup the tables use, with the CLI's amount string. */
export interface Entry {
	readonly id: string
	readonly name: string
	readonly amount: string
	readonly type?: string
}

const TONES = ["one", "two", "three"] as const

/** One account as a placement-only slice. A negative asset takes zero width and is still listed. */
function partOf(entry: Entry, debt: boolean): DonutPart {
	const amount = debt ? dropLeadingMinus(entry.amount) : entry.amount
	return {
		key: entry.id,
		label: entry.name,
		amount,
		tone: debt ? "debt" : "other",
		value: Math.max(0, toChartNumber(amount)),
	}
}

/** The accounts beyond the top three share one slice; no CLI total exists for a group, so its figures are listed. */
function otherOf(label: string, tone: PartTone, rest: readonly DonutPart[]): DonutPart {
	return {
		key: `other-${label.toLowerCase().replace(" ", "-")}`,
		label,
		amount: rest.map((part) => part.amount).join(", "),
		tone,
		value: rest.reduce((sum, part) => sum + part.value, 0),
	}
}

/** Assets by placement value, ties by name: three named slices, then "Other assets". */
/** A zero balance, such as a paid-off loan, draws no slice and lists no row. */
const ZERO = /^-?0+(\.0+)?$/
const held = (entries: readonly Entry[]) => entries.filter((entry) => !ZERO.test(entry.amount))

export function assetsOf(entries: readonly Entry[]): DonutPart[] {
	const ranked = held(entries)
		.map((entry) => partOf(entry, false))
		.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
	const top = ranked
		.slice(0, 3)
		.map((part, index): DonutPart => ({ ...part, tone: TONES[index] ?? "other" }))
	const rest = ranked.slice(3)
	return rest.length === 0 ? top : [...top, otherOf("Other assets", "other", rest)]
}

/** Debts in the CLI's order, each hatched; a fourth and later debt share "Other debts". */
export function debtsOf(entries: readonly Entry[]): DonutPart[] {
	const debts = held(entries).map((entry) => partOf(entry, true))
	return debts.length <= 3
		? debts
		: [...debts.slice(0, 3), otherOf("Other debts", "debt", debts.slice(3))]
}
