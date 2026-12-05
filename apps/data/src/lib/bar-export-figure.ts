import type { BarMark } from "./bar-chart"
import type { ExportLayout } from "./bar-export-layout"
import { xOf, yOf } from "./bar-export-layout"
import type { ExportColours } from "./bar-export-parts"
import { coord, escapeXml } from "./bar-export-text"
import { barFigureText } from "./bar-words"

/** The figure above a bar, with its provenance above or below it. */
export function valueLabel(
	mark: BarMark,
	layout: ExportLayout,
	colours: ExportColours,
	row = 0,
): string {
	const x = xOf(mark.center, layout)
	const y = yOf(mark.valueY, layout, row)
	const text = mark.bar.collecting
		? `<tspan x="${x}">${mark.bar.collecting.seen} of ${mark.bar.collecting.of}</tspan><tspan x="${x}" dy="1.1em">days</tspan>`
		: escapeXml(
				mark.bar.kind === "estimate" ? `≈ ${barFigureText(mark.bar)}` : barFigureText(mark.bar),
			)
	// A lower bound is often a sliver: lift its figure so the provenance sits above the hatch.
	const figureY = mark.bar.kind === "fallback" ? coord(Number(y) - 16) : y
	const lines = [
		`<text x="${x}" y="${figureY}" text-anchor="middle" font-size="11" font-weight="600" fill="${escapeXml(colours.foreground)}">${text}</text>`,
	]
	if (mark.bar.rough) {
		lines.push(
			`<text x="${x}" y="${y}" dy="-1.35em" text-anchor="middle" font-size="9" fill="${escapeXml(colours.muted)}">barely used</text>`,
		)
	}
	if (mark.bar.kind === "fallback") {
		lines.push(
			`<text x="${x}" y="${y}" dy="-0.15em" text-anchor="middle" font-size="9" fill="${escapeXml(colours.muted)}">most we used</text>`,
		)
	}
	return lines.join("\n")
}
