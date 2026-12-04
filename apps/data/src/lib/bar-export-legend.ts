import type { ExportLayout } from "./bar-export-layout"
import { LINE_HEIGHT, PLOT_LEFT } from "./bar-export-layout"
import type { ExportColours, ExportOptions } from "./bar-export-parts"
import { coord, escapeXml } from "./bar-export-text"
import { CHECKER_OPACITY } from "./bar-notes"
import type { PlanBar } from "./plan-bars"

/** The plans whose bars scale from a measured tier, in drawing order. */
export function scaledPlans(bars: readonly PlanBar[]): string[] {
	return [...new Set(bars.filter((bar) => bar.scaledFrom !== null).map((bar) => bar.plan))]
}

/** The plans whose bars are a most-we-used lower bound, in drawing order. */
export function fallbackPlans(bars: readonly PlanBar[]): string[] {
	return [...new Set(bars.filter((bar) => bar.kind === "fallback").map((bar) => bar.plan))]
}

/** The checker pattern id for one scaled plan. */
export function checkerId(index: number): string {
	return `limit-checker-${index}`
}

/** The hatch pattern id for one lower-bound plan. */
export function hatchId(index: number): string {
	return `limit-hatch-${index}`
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
				`<rect x="4" y="0" width="4" height="4" fill="${ink}" fill-opacity="${CHECKER_OPACITY}"/>`,
				`<rect x="0" y="4" width="4" height="4" fill="${ink}" fill-opacity="${CHECKER_OPACITY}"/>`,
				"</pattern>",
			].join("")
		})
		.join("\n")
}

/** One diagonal hatch per lower-bound plan, distinct from the scaled bars' checker. */
export function hatches(plans: readonly string[], colours: ExportColours): string {
	return plans
		.map((plan, index) => {
			const ink = escapeXml(colours.ink(plan))
			return [
				`<pattern id="${hatchId(index)}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">`,
				`<line x1="1" y1="0" x2="1" y2="8" stroke="${ink}" stroke-width="2"/>`,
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
