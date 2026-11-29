/** The dot on the picked row's value, beside the Overview marker's rule (web ADR 0033). Pure. */
import type { NetWorthAt } from "../viewing-date/rows"
import type { ChartRow, PlotBox } from "./focus-chart-axis"
import { amountOf } from "./marker-words"
import { lineYAt } from "./viewing-marker"

/**
 * A roll-up month without a `monthly` read has no figure of its own, so it draws no dot beside "no figure"
 * even when the chart's line passes through that month.
 */
export function markerY(
	month: string,
	rows: readonly ChartRow[],
	plot: PlotBox,
	at: NetWorthAt,
	currency: string,
): number | null {
	if (amountOf(at, currency) === null) return null
	return lineYAt(month, rows, plot)
}
