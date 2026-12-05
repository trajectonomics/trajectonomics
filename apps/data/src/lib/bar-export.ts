import { barGeometry } from "./bar-chart"
import { barPart } from "./bar-export-bars"
import { exportLabelLines, nameLabels } from "./bar-export-labels"
import { exportLayout } from "./bar-export-layout"
import { checkers, fallbackPlans, footer, hatches, scaledPlans } from "./bar-export-legend"
import { type ExportOptions, gridLines, header } from "./bar-export-parts"
import type { PlanBar } from "./plan-bars"

export type { ExportColours, ExportOptions } from "./bar-export-parts"

/** The picture's bars split into the rows the layout wraps them into. */
function barRows(bars: readonly PlanBar[], columns: number): PlanBar[][] {
	const rows: PlanBar[][] = []
	for (let start = 0; start < bars.length; start += columns) {
		rows.push(bars.slice(start, start + columns))
	}
	return rows
}

/**
 * The Limits chart as a standalone SVG document: every colour is supplied by the caller, so the
 * exported picture carries no CSS variables, external references or HTML.
 */
export function exportSvg(bars: readonly PlanBar[], options: ExportOptions): string {
	// Every whole line a bar draws (its tier and each mix line) has to fit a slot and its height.
	const labelText = bars.map(exportLabelLines)
	const maxLabelChars = Math.max(0, ...labelText.flat().map((line) => line.length))
	const maxLabelLines = Math.max(0, ...labelText.map((lines) => lines.length))
	const layout = exportLayout(bars.length, options.notes.length, maxLabelChars, maxLabelLines)
	const chart = barGeometry(bars)
	if (chart === null) {
		return [header(layout, options), footer(layout, options), "</svg>"].join("\n")
	}
	const checkerPlans = scaledPlans(bars)
	const hatchPlans = fallbackPlans(bars)
	const patterns = [checkers(checkerPlans, options.colours), hatches(hatchPlans, options.colours)]
		.filter((part) => part !== "")
		.join("\n")
	const defs = patterns === "" ? "" : `<defs>\n${patterns}\n</defs>`
	// Each row is its own plot, but every row shares the whole chart's scale so bars compare.
	const rows = barRows(bars, layout.columns).flatMap((row) => {
		const rowChart = barGeometry(row, { columns: layout.columns, max: chart.max })
		return rowChart === null ? [] : [rowChart]
	})
	const parts = [header(layout, options), defs]
	for (const [row, rowChart] of rows.entries()) {
		parts.push(gridLines(rowChart, layout, options.colours, row))
		parts.push(
			...rowChart.bars.map((mark) =>
				barPart(mark, layout, options.colours, checkerPlans, hatchPlans, row),
			),
		)
		parts.push(...rowChart.bars.map((mark) => nameLabels(mark, layout, options.colours.muted, row)))
	}
	parts.push(footer(layout, options), "</svg>")
	return parts.filter((part) => part !== "").join("\n")
}
