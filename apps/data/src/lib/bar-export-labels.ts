import type { BarMark } from "./bar-chart"
import type { ExportLayout } from "./bar-export-layout"
import { LINE_HEIGHT, PLOT_LEFT, PLOT_RIGHT_PAD, xOf } from "./bar-export-layout"
import { coord, escapeXml } from "./bar-export-text"
import { EXPORT_LABEL_FONT, EXPORT_LABEL_MIN_FONT } from "./bar-notes"
import { barMixLines } from "./bar-words"
import { modelName } from "./model-name"
import type { PlanBar } from "./plan-bars"

/**
 * A bar's whole label: the model then its plan on a model bar, the plan on a mixed bar, the tier as
 * its own whole line on both, then every mix line. Nothing is cut to fit a slot.
 */
export function exportLabelLines(bar: PlanBar): string[] {
	const lines = bar.model === null ? [bar.planName] : [modelName(bar.model), bar.planName]
	if (bar.tier !== null) lines.push(bar.tier)
	if (bar.model === null) lines.push(...barMixLines(bar))
	return lines
}

/** The largest font that fits a whole line in a slot, never below the readable floor. */
function labelFont(line: string, slotPx: number): number {
	const room = slotPx - 8
	const chars = Math.max(1, line.length)
	if (room >= chars * EXPORT_LABEL_FONT * 0.62) return EXPORT_LABEL_FONT
	return Math.max(EXPORT_LABEL_MIN_FONT, Math.floor(room / (chars * 0.62)))
}

/** A bar's whole label lines, plus its mix split, inside the slot of the row it was drawn in. */
export function nameLabels(mark: BarMark, layout: ExportLayout, muted: string, row = 0): string {
	const slotPx = (layout.width - PLOT_LEFT - PLOT_RIGHT_PAD) / layout.columns
	const lines = exportLabelLines(mark.bar)
	const x = xOf(mark.center, layout)
	const top = layout.labelTop + row * layout.rowStep
	return lines
		.map(
			(line, index) =>
				`<text x="${x}" y="${coord(top + index * LINE_HEIGHT)}" text-anchor="middle" font-size="${labelFont(line, slotPx)}" fill="${escapeXml(muted)}">${escapeXml(line)}</text>`,
		)
		.join("\n")
}
