import { toChartNumber } from "../../chart"
import type { WaterfallEntry } from "../../chart/waterfall-types"
import type { TaxYear } from "../../contract"

/**
 * The tax year's walk as waterfall bars: assessable income, each deduction the CLI stated, taxable income as a
 * subtotal, then the tax due as a result. Every `amount` is the CLI's own string; `value` only places a bar.
 */
export function taxWalkEntries(year: TaxYear): WaterfallEntry[] | null {
	const walk = year.walk
	if (!walk) return null
	const bar = (
		kind: WaterfallEntry["kind"],
		key: string,
		name: string,
		amount: string,
	): WaterfallEntry => ({
		kind,
		key,
		name,
		amount,
		value: Math.max(0, toChartNumber(amount)),
	})
	return [
		bar("total", "assessable", "Assessable income", walk.assessable),
		bar("step", "expenses", "Expenses", walk.expenses),
		bar("step", "allowances", "Allowances", walk.allowances),
		bar("total", "taxable", "Taxable income", walk.taxableIncome),
		bar("result", "tax", "Tax due", year.due),
	]
}
