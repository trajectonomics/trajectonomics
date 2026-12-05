import type { BarGeometry } from "./bar-chart"
import { type ExportLayout, PLOT_LEFT, PLOT_RIGHT_PAD, yOf } from "./bar-export-layout"
import { coord, escapeXml } from "./bar-export-text"

/** Every colour the standalone chart needs; the page supplies resolved values, never roles. */
export type ExportColours = {
	background: string
	foreground: string
	muted: string
	grid: string
	ink: (plan: string) => string
}

/** The words and colours that make a chart shareable on its own. */
export type ExportOptions = {
	title: string
	subtitle: string
	source: string
	notes: string[]
	colours: ExportColours
}

/** The canvas, the title and the subtitle: no CSS variables paint any of it. */
export function header(layout: ExportLayout, options: ExportOptions): string {
	const { colours } = options
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" font-family="ui-sans-serif, system-ui, sans-serif">`,
		`<rect x="0" y="0" width="${layout.width}" height="${layout.height}" fill="${escapeXml(colours.background)}"/>`,
		`<text x="${PLOT_LEFT}" y="34" font-size="20" font-weight="600" fill="${escapeXml(colours.foreground)}">${escapeXml(options.title)}</text>`,
		`<text x="${PLOT_LEFT}" y="58" font-size="12" fill="${escapeXml(colours.muted)}">${escapeXml(options.subtitle)}</text>`,
	].join("\n")
}

/** The y gridlines and their axis labels, from the chart's own ticks, in the given row. */
export function gridLines(
	chart: BarGeometry,
	layout: ExportLayout,
	colours: ExportColours,
	row = 0,
): string {
	return chart.yTicks
		.map((tick) => {
			const y = yOf(tick.y, layout, row)
			const line = `<line x1="${PLOT_LEFT}" x2="${coord(layout.width - PLOT_RIGHT_PAD)}" y1="${y}" y2="${y}" stroke="${escapeXml(colours.grid)}" stroke-width="1"/>`
			const label = `<text x="${PLOT_LEFT - 8}" y="${y}" text-anchor="end" dominant-baseline="middle" font-size="10" fill="${escapeXml(colours.muted)}">${escapeXml(tick.label)}</text>`
			return `${line}\n${label}`
		})
		.join("\n")
}
