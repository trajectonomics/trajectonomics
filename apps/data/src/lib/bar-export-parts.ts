import { BAR_HEIGHT, BAR_PADDING, BAR_WIDTH, type BarGeometry } from "./bar-chart"
import { coord, escapeXml } from "./bar-export-text"
import { EXPORT_LABEL_FONT } from "./bar-notes"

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

/** The exported chart's coordinate system, scaled from the on-screen geometry. */
export type ExportLayout = {
	width: number
	height: number
	plotTop: number
	base: number
	labelTop: number
	notesTop: number
	sourceY: number
	scaleX: number
	scaleY: number
}

export const PLOT_LEFT = 64
export const LINE_HEIGHT = 16

export const PLOT_RIGHT_PAD = 16
const PLOT_HEIGHT = 300

/**
 * Width grows with the longest whole line a label must show, so a tier is never cut to fit.
 * Height fits the title, plot, three label lines (the mix line is the third on a mixed bar) and
 * the notes.
 */
export function exportLayout(
	count: number,
	noteCount: number,
	chartWidth: number = BAR_WIDTH,
	maxLabelChars = 0,
): ExportLayout {
	const slot = Math.max(64, Math.ceil(maxLabelChars * EXPORT_LABEL_FONT * 0.62 + 8))
	const width = Math.max(720, slot * count + 96)
	const plotTop = 108
	const base = plotTop + PLOT_HEIGHT
	const labelTop = base + 20
	const notesTop = labelTop + 3 * LINE_HEIGHT + 12
	const sourceY = notesTop + noteCount * LINE_HEIGHT + 22
	return {
		width,
		height: sourceY + 22,
		plotTop,
		base,
		labelTop,
		notesTop,
		sourceY,
		scaleX:
			(width - PLOT_LEFT - PLOT_RIGHT_PAD) / (chartWidth - BAR_PADDING.left - BAR_PADDING.right),
		scaleY: PLOT_HEIGHT / (BAR_HEIGHT - BAR_PADDING.top - BAR_PADDING.bottom),
	}
}

/** The on-screen x coordinate moved into the export's plot. */
export function xOf(x: number, layout: ExportLayout): string {
	return coord(PLOT_LEFT + (x - BAR_PADDING.left) * layout.scaleX)
}

/** The on-screen y coordinate moved into the export's plot. */
export function yOf(y: number, layout: ExportLayout): string {
	return coord(layout.plotTop + (y - BAR_PADDING.top) * layout.scaleY)
}

/** A bar's width moved into the export's plot. */
export function wOf(width: number, layout: ExportLayout): string {
	return coord(width * layout.scaleX)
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

/** The y gridlines and their axis labels, from the chart's own ticks. */
export function gridLines(
	chart: BarGeometry,
	layout: ExportLayout,
	colours: ExportColours,
): string {
	return chart.yTicks
		.map((tick) => {
			const y = yOf(tick.y, layout)
			const line = `<line x1="${PLOT_LEFT}" x2="${coord(layout.width - PLOT_RIGHT_PAD)}" y1="${y}" y2="${y}" stroke="${escapeXml(colours.grid)}" stroke-width="1"/>`
			const label = `<text x="${PLOT_LEFT - 8}" y="${y}" text-anchor="end" dominant-baseline="middle" font-size="10" fill="${escapeXml(colours.muted)}">${escapeXml(tick.label)}</text>`
			return `${line}\n${label}`
		})
		.join("\n")
}
