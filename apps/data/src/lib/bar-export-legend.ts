import {
	type ExportColours,
	type ExportLayout,
	type ExportOptions,
	LINE_HEIGHT,
	PLOT_LEFT,
} from "./bar-export-parts"
import { coord, escapeXml } from "./bar-export-text"
import type { PlanBar } from "./plan-bars"

/** The plans whose bars scale from a measured tier, in drawing order. */
export function scaledPlans(bars: readonly PlanBar[]): string[] {
	return [...new Set(bars.filter((bar) => bar.scaledFrom !== null).map((bar) => bar.plan))]
}

/** The checker pattern id for one scaled plan. */
export function checkerId(index: number): string {
	return `limit-checker-${index}`
}

/** One checker per scaled plan, in that plan's ink. */
export function checkers(plans: readonly string[], colours: ExportColours): string {
	return plans
		.map((plan, index) => {
			const ink = escapeXml(colours.ink(plan))
			const id = checkerId(index)
			return [
				`<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse">`,
				`<rect x="0" y="0" width="4" height="4" fill="${ink}"/>`,
				`<rect x="4" y="4" width="4" height="4" fill="${ink}"/>`,
				`<rect x="4" y="0" width="4" height="4" fill="${ink}" fill-opacity="0.45"/>`,
				`<rect x="0" y="4" width="4" height="4" fill="${ink}" fill-opacity="0.45"/>`,
				"</pattern>",
			].join("")
		})
		.join("\n")
}

/** The legend lines under the bars, then the source line at the foot. */
export function footer(layout: ExportLayout, options: ExportOptions): string {
	const notes = options.notes.map(
		(note, index) =>
			`<text x="${PLOT_LEFT}" y="${coord(layout.notesTop + index * LINE_HEIGHT)}" font-size="11" fill="${escapeXml(options.colours.muted)}">${escapeXml(note)}</text>`,
	)
	notes.push(
		`<text x="${PLOT_LEFT}" y="${coord(layout.sourceY)}" font-size="10" fill="${escapeXml(options.colours.muted)}">${escapeXml(options.source)}</text>`,
	)
	return notes.join("\n")
}
