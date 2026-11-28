import type { ProjectionRun } from "../../contract"
import { formatDate } from "../../format"
import { periodFor } from "../viewing-date/rows"
import type { TaxBody } from "./body"
import type { BracketBar } from "./bracket-bars"
import { firstLevyYears } from "./levy"
import { periodOf } from "./tax-rows"

/** The year the focus bar and answer describe: the walked year, or a hand-written Levy's own figures. */
export interface FocusYear {
	readonly period: string
	readonly owed: string
	readonly settles: string
	readonly bars: readonly BracketBar[]
}

/** The viewing month's year's own figures, walked or not; null when the body states no levy or the run no year. */
export function focusYear(
	body: TaxBody,
	years: ProjectionRun["taxYears"],
	month: string,
): FocusYear | null {
	if (body.kind !== "levies") return null
	if (body.current !== null) {
		return {
			period: body.current.period,
			owed: body.current.owed,
			settles: body.current.settles,
			bars: body.current.bars ?? [],
		}
	}
	const at = periodFor(firstLevyYears(years), month, null)
	if (at === null) return null
	const year = at.period
	return {
		period: periodOf(year),
		owed: year.owed,
		settles: formatDate(year.settlementDate),
		bars: [],
	}
}
