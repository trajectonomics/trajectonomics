import type { TaxYear } from "../../contract"
import { formatDate } from "../../format"
import { periodFor } from "../viewing-date/rows"
import type { TaxBody } from "./body"
import { firstLevyYears } from "./levy"
import { periodOf } from "./tax-rows"

/** The CLI year the focus describes, and the page's words for it. */
export interface FocusYear {
	readonly year: TaxYear
	readonly period: string
	readonly owed: string
	readonly settles: string
}

/** The viewing month's year and its own figures; null when the body states no levy or the run no year. */
export function focusYear(
	body: TaxBody,
	years: readonly TaxYear[],
	month: string,
	asOf: string | null = null,
): FocusYear | null {
	if (body.kind !== "levies") return null
	const at = periodFor(firstLevyYears(years), month, null, asOf)
	if (at === null) return null
	const year = at.period
	return {
		year,
		period: periodOf(year),
		owed: year.owed,
		settles: formatDate(year.settlementDate),
	}
}
