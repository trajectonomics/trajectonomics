import type { BarMark } from "./bar-chart"
import { checkerId, hatchId } from "./bar-export-legend"
import { type ExportColours, type ExportLayout, wOf, xOf, yOf } from "./bar-export-parts"
import { coord, escapeXml } from "./bar-export-text"
import { ROUGH_DASH } from "./bar-notes"
import { barFigureText, barValueText } from "./bar-words"

/** One bar: its measured figure, whisker, checker or hatch, fade and value label. */
export function barPart(
	mark: BarMark,
	layout: ExportLayout,
	colours: ExportColours,
	checkerPlans: readonly string[],
	hatchPlans: readonly string[],
): string {
	const ink = escapeXml(colours.ink(mark.bar.plan))
	return [
		`<g>`,
		`<title>${escapeXml(barValueText(mark.bar))}</title>`,
		whisker(mark, layout, colours.foreground),
		barShape(
			mark,
			layout,
			ink,
			checkerPlans.indexOf(mark.bar.plan),
			hatchPlans.indexOf(mark.bar.plan),
		),
		valueLabel(mark, layout, colours),
		"</g>",
	].join("\n")
}

/** A measured bar, a scaled checker, a hatched lower bound, a faded rough bar or a stub. */
function barShape(
	mark: BarMark,
	layout: ExportLayout,
	ink: string,
	checkerIndex: number,
	hatchIndex: number,
): string {
	const x = xOf(mark.x, layout)
	const y = yOf(mark.y, layout)
	const width = wOf(mark.width, layout)
	const height = coord(mark.height * layout.scaleY)
	if (mark.bar.kind === "collecting") {
		return `<rect x="${x}" y="${coord(Number(yOf(mark.base, layout)) - 6)}" width="${width}" height="6" fill="${ink}" fill-opacity="0.45"/>`
	}
	if (mark.bar.kind === "none") return ""
	if (mark.bar.kind === "fallback") {
		const fill = hatchIndex >= 0 ? `url(#${hatchId(hatchIndex)})` : ink
		return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" stroke="${ink}" stroke-width="1"/>`
	}
	const scaled = mark.bar.scaledFrom !== null && checkerIndex >= 0
	const fill = scaled ? `url(#${checkerId(checkerIndex)})` : ink
	const rough = mark.bar.rough
		? ` fill-opacity="0.45" stroke="${ink}" stroke-width="1" stroke-dasharray="${ROUGH_DASH}"`
		: ""
	return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"${rough}/>`
}

/** The meter's range: a capped whisker, or an arrow pointing to the chart's top when open. */
function whisker(mark: BarMark, layout: ExportLayout, foreground: string): string {
	if (mark.bar.kind !== "estimate" || mark.lowY === null) return ""
	const center = xOf(mark.center, layout)
	const ink = escapeXml(foreground)
	const top = mark.highY === null ? mark.openY : mark.highY
	const lines = [
		`<line x1="${center}" x2="${center}" y1="${yOf(top, layout)}" y2="${yOf(mark.lowY, layout)}" stroke="${ink}" stroke-width="1.5"/>`,
		`<line x1="${xOf(mark.center - 6, layout)}" x2="${xOf(mark.center + 6, layout)}" y1="${yOf(mark.lowY, layout)}" y2="${yOf(mark.lowY, layout)}" stroke="${ink}" stroke-width="1.5"/>`,
	]
	if (mark.highY === null) {
		lines.push(
			`<polygon points="${center},${yOf(mark.openY, layout)} ${xOf(mark.center - 5, layout)},${yOf(mark.openY + 9, layout)} ${xOf(mark.center + 5, layout)},${yOf(mark.openY + 9, layout)}" fill="${ink}"/>`,
		)
	} else {
		lines.push(
			`<line x1="${xOf(mark.center - 6, layout)}" x2="${xOf(mark.center + 6, layout)}" y1="${yOf(mark.highY, layout)}" y2="${yOf(mark.highY, layout)}" stroke="${ink}" stroke-width="1.5"/>`,
		)
	}
	return lines.join("\n")
}

/** The figure above a bar, with its provenance above or below it. */
function valueLabel(mark: BarMark, layout: ExportLayout, colours: ExportColours): string {
	const x = xOf(mark.center, layout)
	const y = yOf(mark.valueY, layout)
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
