/**
 * The tax year step Tax's picture states (design H §3): the earliest full year the plan projects from the As-of on.
 * The dates are the CLI's own strings, compared as strings, and a year the As-of cuts short is never shown. Pure.
 */
import type { TaxYear } from "../../contract"

/** The first full tax year: the date it starts, and every Return's row for it, in the CLI's order. */
export interface FirstFullTaxYear {
	readonly from: string
	readonly years: readonly TaxYear[]
}

/** The earliest full tax year starting on or after the As-of, or null when the plan has none. */
export function firstFullTaxYear(years: readonly TaxYear[], asOf: string): FirstFullTaxYear | null {
	const full = years.filter((year) => !year.partial && year.from >= asOf)
	const from = full.map((year) => year.from).sort()[0]
	return from === undefined ? null : { from, years: full.filter((year) => year.from === from) }
}
