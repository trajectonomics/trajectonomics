/**
 * The words and faces of the Overview's big label (the owner's viewing-date feedback): both follow the viewing
 * month rather than the plan's stop date. Pure: figures are the CLI's strings, only shortened by string operations.
 */
import { formatCompact, maskMoney } from "../../format"
import type { PersonNames } from "../item-names"
import type { AnnualRow } from "../projection/annual"
import { monthsBetween } from "../viewing-date/month"
import type { ViewingRange } from "../viewing-date/range"
import { type NetWorthAt, periodFor } from "../viewing-date/rows"
import { offsetWords } from "../viewing-date/words"
import type { FocusFace } from "./focus-types"
import { amountOf } from "./marker-words"

/** The household's faces beside the viewing month, aged only by the annual row that holds the month. */
export interface ViewingFace {
	readonly name: string
	readonly initial: string
	readonly age: number | null
	readonly role: "holder" | "partner"
}

/**
 * The faces at a viewing month. The annual roll-up that holds the month states each person's age; a month before
 * the plan starts, or after it ran out, has no age even though the faces stay beside the figure.
 */
export function viewingFaces(
	faces: readonly FocusFace[],
	annualRows: readonly AnnualRow[],
	month: string,
	people: PersonNames,
): ViewingFace[] {
	const holding = periodFor(annualRows, month, null)
	const ages = holding?.side === "in" ? holding.period.ages : []
	return faces.map((face) => {
		const id = [...people].find(([, name]) => name.label === face.name)?.[0]
		const age = ages.find((one) => one.person === id)?.age ?? null
		return { name: face.name, initial: face.initial, age, role: face.role }
	})
}

/** The second line under the viewing month: the CLI's compact figure and its offset, or why there is no figure. */
export function viewingFigureWords(
	at: NetWorthAt,
	month: string,
	range: ViewingRange,
	currency: string,
	hidden: boolean,
): string {
	if (at.kind === "ranOut") return "ran out"
	const amount = amountOf(at, currency)
	if (amount === null) return "no figure"
	const shown = hidden ? maskMoney(formatCompact(amount)) : formatCompact(amount)
	return `${shown} · ${offsetWords(monthsBetween(range.asOf, month))}`
}
