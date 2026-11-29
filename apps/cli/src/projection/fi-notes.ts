import type { FiAnswer } from "./fi-view"
import { moneyOf } from "./money"

export const NO_SPENDING_NOTE: string =
	"This plan has no spending, so this date is not a result: add the expenses first."

/**
 * The sentence a reachable FI answer adds when its rule-of-thumb reference measured no annual
 * spending: the survival test then finds a candidate month even though there is no life to fund,
 * so the date must not be read as a result. Unreachable answers carry no reference to measure.
 */
export function fiNotes(fi: FiAnswer, currency: string): string[] {
	if (!fi.reachable || fi.reference.annualExpenses !== moneyOf(currency)(0)) return []
	return [NO_SPENDING_NOTE]
}
