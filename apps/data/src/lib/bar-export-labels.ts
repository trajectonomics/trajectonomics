import type { BarMark } from "./bar-chart"
import { type ExportLayout, PLOT_LEFT, PLOT_RIGHT_PAD, xOf } from "./bar-export-parts"
import { coord, escapeXml } from "./bar-export-text"
import { EXPORT_LABEL_FONT, EXPORT_LABEL_MIN_FONT } from "./bar-notes"
import { barMixLines } from "./bar-words"
import { modelName } from "./model-name"
import type { PlanBar } from "./plan-bars"

/**
 * A bar's label: the model then its plan on a model bar; the plan on a mixed bar. The tier is its
 * own whole line on both, so no tier is ever cut mid-word to fit a slot.
 */
export function exportLabelLines(bar: PlanBar): string[] {
	if (bar.model !== null) {
		const lines = [modelName(bar.model), bar.planName]
		if (bar.tier !== null) lines.push(bar.tier)
		return lines
	}
	const lines = [bar.planName]
	if (bar.tier !== null) lines.push(bar.tier)
	return lines
}

/** The largest font that fits a whole line in a slot, never below the readable floor. */
function labelFont(line: string, slotPx: number): number {
	const room = slotPx - 8
	const chars = Math.max(1, line.length)
	if (room >= chars * EXPORT_LABEL_FONT * 0.62) return EXPORT_LABEL_FONT
	return Math.max(EXPORT_LABEL_MIN_FONT, Math.floor(room / (chars * 0.62)))
}

/** A bar's whole label lines, plus the mix split under a mixed bar, inside its export slot. */
export function nameLabels(
	mark: BarMark,
	layout: ExportLayout,
	count: number,
	muted: string,
): string {
	const slotPx = (layout.width - PLOT_LEFT - PLOT_RIGHT_PAD) / count
	const lines = exportLabelLines(mark.bar)
	if (mark.bar.model === null) {
		const mix = barMixLines(mark.bar)[0]
		if (mix !== undefined) lines.push(mix)
	}
	const x = xOf(mark.center, layout)
	return lines
		.map(
			(line, index) =>
				`<text x="${x}" y="${coord(layout.labelTop + index * 16)}" text-anchor="middle" font-size="${labelFont(line, slotPx)}" fill="${escapeXml(muted)}">${escapeXml(line)}</text>`,
		)
		.join("\n")
}
