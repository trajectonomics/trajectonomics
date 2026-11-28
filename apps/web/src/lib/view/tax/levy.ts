import type { TaxYear } from "../../contract"

/**
 * One Return's years narrowed to its first Levy's: `traj` flattens the tax years Levy by Levy, so the list is not in
 * date order and `periodFor`'s last match would read a later Levy's year (web ADR 0033). A plan with one Levy keeps
 * every year it stated.
 */
export function firstLevyYears(years: readonly TaxYear[]): readonly TaxYear[] {
	const levy = years[0]?.levy
	return levy === undefined ? years : years.filter((year) => year.levy === levy)
}
