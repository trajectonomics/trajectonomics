import type { BarMark } from "./bar-chart"
import { checkerId } from "./bar-export-legend"
import { type ExportColours, type ExportLayout, wOf, xOf, yOf } from "./bar-export-parts"
import { coord, escapeXml, wrapLabel } from "./bar-export-text"
import { barFigureText, barValueText } from "./bar-words"
import { modelName } from "./model-name"
import { planTierName } from "./plans"

/** One bar: its measured figure, whisker, checker, fade and value label. */
export function barPart(
	mark: BarMark,
	layout: ExportLayout,
	colours: ExportColours,
	plans: readonly string[],
): string {
	const ink = escapeXml(colours.ink(mark.bar.plan))
	return [
		`<g>`,
		`<title>${escapeXml(barValueText(mark.bar))}</title>`,
		whisker(mark, layout, colours.foreground),
		barShape(mark, layout, ink, plans.indexOf(mark.bar.plan)),
		valueLabel(mark, layout, colours),
		"</g>",
	].join("\n")
}

/** A measured bar, a scaled checker, a faded rough bar, or a collecting stub. */
function barShape(mark: BarMark, layout: ExportLayout, ink: string, planIndex: number): string {
	if (mark.bar.kind === "collecting") {
		return `<rect x="${xOf(mark.x, layout)}" y="${coord(Number(yOf(mark.base, layout)) - 6)}" width="${wOf(mark.width, layout)}" height="6" fill="${ink}" fill-opacity="0.45"/>`
	}
	if (mark.bar.kind === "none") return ""
	const scaled = mark.bar.scaledFrom !== null && planIndex >= 0
	const fill = scaled ? `url(#${checkerId(planIndex)})` : ink
	const rough = mark.bar.rough
		? ` fill-opacity="0.45" stroke="${ink}" stroke-width="1" stroke-dasharray="4 3"`
		: ""
	return `<rect x="${xOf(mark.x, layout)}" y="${yOf(mark.y, layout)}" width="${wOf(mark.width, layout)}" height="${coord(mark.height * layout.scaleY)}" fill="${fill}"${rough}/>`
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

/** The figure above a bar, with "barely used" above a rough one. */
function valueLabel(mark: BarMark, layout: ExportLayout, colours: ExportColours): string {
	const x = xOf(mark.center, layout)
	const y = yOf(mark.valueY, layout)
	const text = mark.bar.collecting
		? `<tspan x="${x}">${mark.bar.collecting.seen} of ${mark.bar.collecting.of}</tspan><tspan x="${x}" dy="1.1em">days</tspan>`
		: escapeXml(
				mark.bar.kind === "estimate" ? `≈ ${barFigureText(mark.bar)}` : barFigureText(mark.bar),
			)
	const lines = [
		`<text x="${x}" y="${y}" text-anchor="middle" font-size="11" font-weight="600" fill="${escapeXml(colours.foreground)}">${text}</text>`,
	]
	if (mark.bar.rough) {
		lines.push(
			`<text x="${x}" y="${y}" dy="-1.35em" text-anchor="middle" font-size="9" fill="${escapeXml(colours.muted)}">barely used</text>`,
		)
	}
	return lines.join("\n")
}

/** A bar's model name, then its plan and tier, wrapped into at most three short lines. */
export function nameLabels(
	mark: BarMark,
	layout: ExportLayout,
	count: number,
	muted: string,
): string {
	const name = mark.bar.model !== null ? modelName(mark.bar.model) : mark.bar.planName
	const sub = planTierName(mark.bar.planName, mark.bar.tier)
	const perLine = Math.max(8, Math.floor((layout.width - 80) / count / 6))
	const lines = wrapLabel(name, perLine).slice(0, 2)
	if (sub !== name && lines.length < 3) {
		lines.push(...wrapLabel(sub, perLine).slice(0, 3 - lines.length))
	}
	const x = xOf(mark.center, layout)
	return lines
		.map(
			(line, index) =>
				`<text x="${x}" y="${coord(layout.labelTop + index * 16)}" text-anchor="middle" font-size="11" fill="${escapeXml(muted)}">${escapeXml(line)}</text>`,
		)
		.join("\n")
}
