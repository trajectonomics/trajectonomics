/**
 * The tax years the Tax page's viewing menu starts from (web ADR 0039): the selected plan's projection Read, narrowed
 * to the Return `?return=` names and to the first Levy. Pure: no `Date`, no clock, no I/O.
 */
import type { Snapshot, TaxYear } from "../../contract"
import { firstLevyYears } from "../tax/levy"
import { returnOf, returnsOf } from "../tax/returns"
import { viewingModeOf } from "./pages"

/**
 * The years of the Return on screen: the one `?return=` names for a separate filing, else the plan's own. Empty when
 * the plan has no Levy or tax was not applied, so the menu falls back to months.
 */
export function taxYearsFor(
	snapshot: Snapshot,
	plan: string | null,
	returned: string,
): readonly TaxYear[] {
	const read = snapshot.reads.projections[plan ?? ""]
	if (read?.ok !== true) return []
	const returns = returnsOf(read.data.taxYears)
	const shown = returns.length > 0 ? returnOf(returns, returned) : null
	const years = firstLevyYears(shown?.years ?? read.data.taxYears)
	const seen = new Set<string>()
	return years.filter((year) => {
		if (seen.has(year.from)) return false
		seen.add(year.from)
		return true
	})
}

/** Whether a page picks tax years: Tax does, when it has years to pick from; every other page picks months. */
export function usesTaxYearMode(path: string, years: readonly TaxYear[]): boolean {
	return viewingModeOf(path, "month") === "tax-year" && years.length > 0
}
