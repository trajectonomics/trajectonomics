import { barGeometry } from "./bar-chart"
import { barPart, nameLabels } from "./bar-export-bars"
import { checkers, footer, scaledPlans } from "./bar-export-legend"
import { type ExportOptions, exportLayout, gridLines, header } from "./bar-export-parts"
import type { PlanBar } from "./plan-bars"

export type { ExportColours, ExportOptions } from "./bar-export-parts"

/**
 * The Limits chart as a standalone SVG document: every colour is supplied by the caller, so the
 * exported picture carries no CSS variables, external references or HTML.
 */
export function exportSvg(bars: readonly PlanBar[], options: ExportOptions): string {
	const chart = barGeometry(bars)
	// The on-screen chart widens with its bar count; the export rescales from that width.
	const layout = exportLayout(bars.length, options.notes.length, chart?.width)
	if (chart === null) {
		return [header(layout, options), footer(layout, options), "</svg>"].join("\n")
	}
	const plans = scaledPlans(bars)
	const defs = plans.length === 0 ? "" : `<defs>\n${checkers(plans, options.colours)}\n</defs>`
	return [
		header(layout, options),
		defs,
		gridLines(chart, layout, options.colours),
		...chart.bars.map((mark) => barPart(mark, layout, options.colours, plans)),
		...chart.bars.map((mark) => nameLabels(mark, layout, chart.bars.length, options.colours.muted)),
		footer(layout, options),
		"</svg>",
	]
		.filter((part) => part !== "")
		.join("\n")
}
