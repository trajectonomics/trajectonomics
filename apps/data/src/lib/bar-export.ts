import { barGeometry } from "./bar-chart"
import { barPart } from "./bar-export-bars"
import { exportLabelLines, nameLabels } from "./bar-export-labels"
import { checkers, fallbackPlans, footer, hatches, scaledPlans } from "./bar-export-legend"
import { type ExportOptions, exportLayout, gridLines, header } from "./bar-export-parts"
import type { PlanBar } from "./plan-bars"

export type { ExportColours, ExportOptions } from "./bar-export-parts"

/**
 * The Limits chart as a standalone SVG document: every colour is supplied by the caller, so the
 * exported picture carries no CSS variables, external references or HTML.
 */
export function exportSvg(bars: readonly PlanBar[], options: ExportOptions): string {
	const chart = barGeometry(bars)
	// The export widens with the longest whole label, so a tier never has to be cut to fit.
	const maxLabelChars = Math.max(
		0,
		...bars.flatMap((bar) => exportLabelLines(bar).map((line) => line.length)),
	)
	const layout = exportLayout(bars.length, options.notes.length, chart?.width, maxLabelChars)
	if (chart === null) {
		return [header(layout, options), footer(layout, options), "</svg>"].join("\n")
	}
	const checkerPlans = scaledPlans(bars)
	const hatchPlans = fallbackPlans(bars)
	const patterns = [checkers(checkerPlans, options.colours), hatches(hatchPlans, options.colours)]
		.filter((part) => part !== "")
		.join("\n")
	const defs = patterns === "" ? "" : `<defs>\n${patterns}\n</defs>`
	return [
		header(layout, options),
		defs,
		gridLines(chart, layout, options.colours),
		...chart.bars.map((mark) => barPart(mark, layout, options.colours, checkerPlans, hatchPlans)),
		...chart.bars.map((mark) => nameLabels(mark, layout, chart.bars.length, options.colours.muted)),
		footer(layout, options),
		"</svg>",
	]
		.filter((part) => part !== "")
		.join("\n")
}
