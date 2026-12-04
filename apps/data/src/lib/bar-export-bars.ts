import type { BarMark } from "./bar-chart"
import { valueLabel } from "./bar-export-figure"
import type { ExportLayout } from "./bar-export-layout"
import { wOf, xOf, yOf } from "./bar-export-layout"
import { checkerId, hatchId } from "./bar-export-legend"
import type { ExportColours } from "./bar-export-parts"
import { coord, escapeXml } from "./bar-export-text"
import { ROUGH_DASH } from "./bar-notes"
import { barValueText } from "./bar-words"

/** One bar: its measured figure, whisker, checker or hatch, fade and value label. */
export function barPart(
	mark: BarMark,
	layout: ExportLayout,
	colours: ExportColours,
	checkerPlans: readonly string[],
	hatchPlans: readonly string[],
	row = 0,
): string {
	const ink = escapeXml(colours.ink(mark.bar.plan))
	return [
		`<g>`,
		`<title>${escapeXml(barValueText(mark.bar))}</title>`,
		whisker(mark, layout, colours.foreground, row),
		barShape(
			mark,
			layout,
			ink,
			checkerPlans.indexOf(mark.bar.plan),
			hatchPlans.indexOf(mark.bar.plan),
			row,
		),
		valueLabel(mark, layout, colours, row),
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
	row: number,
): string {
	const x = xOf(mark.x, layout)
	const y = yOf(mark.y, layout, row)
	const width = wOf(mark.width, layout)
	const height = coord(mark.height * layout.scaleY)
	if (mark.bar.kind === "collecting") {
		return `<rect x="${x}" y="${coord(Number(yOf(mark.base, layout, row)) - 6)}" width="${width}" height="6" fill="${ink}" fill-opacity="0.45"/>`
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
function whisker(mark: BarMark, layout: ExportLayout, foreground: string, row: number): string {
	if (mark.bar.kind !== "estimate" || mark.lowY === null) return ""
	const center = xOf(mark.center, layout)
	const ink = escapeXml(foreground)
	const top = mark.highY === null ? mark.openY : mark.highY
	const lines = [
		`<line x1="${center}" x2="${center}" y1="${yOf(top, layout, row)}" y2="${yOf(mark.lowY, layout, row)}" stroke="${ink}" stroke-width="1.5"/>`,
		`<line x1="${xOf(mark.center - 6, layout)}" x2="${xOf(mark.center + 6, layout)}" y1="${yOf(mark.lowY, layout, row)}" y2="${yOf(mark.lowY, layout, row)}" stroke="${ink}" stroke-width="1.5"/>`,
	]
	if (mark.highY === null) {
		lines.push(
			`<polygon points="${center},${yOf(mark.openY, layout, row)} ${xOf(mark.center - 5, layout)},${yOf(mark.openY + 9, layout, row)} ${xOf(mark.center + 5, layout)},${yOf(mark.openY + 9, layout, row)}" fill="${ink}"/>`,
		)
	} else {
		lines.push(
			`<line x1="${xOf(mark.center - 6, layout)}" x2="${xOf(mark.center + 6, layout)}" y1="${yOf(mark.highY, layout, row)}" y2="${yOf(mark.highY, layout, row)}" stroke="${ink}" stroke-width="1.5"/>`,
		)
	}
	return lines.join("\n")
}
