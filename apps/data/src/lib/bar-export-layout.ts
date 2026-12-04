import { BAR_HEIGHT, BAR_PADDING, BAR_WIDTH, barMinWidth } from "./bar-chart"
import { coord } from "./bar-export-text"
import { EXPORT_LABEL_FONT } from "./bar-notes"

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
	/** How many rows the bars wrap into, and the slots each row holds. */
	rows: number
	columns: number
	/** The distance from one row's plot top to the next row's. */
	rowStep: number
}

export const PLOT_LEFT = 64
export const LINE_HEIGHT = 16

export const PLOT_RIGHT_PAD = 16
const PLOT_HEIGHT = 300
const HEADER_HEIGHT = 108
const LABEL_GAP = 20
const LABEL_TAIL = 12
const ROW_GAP = 24
const SOURCE_GAP = 22
const FOOTER = 22
/** The least label lines a slot reserves: a label reads differently from its mix, one per line. */
const LABEL_MIN_LINES = 3
const SLOT_MIN = 64
const WIDTH_MIN = 720
/** The pad past the last bar's slot, so a label at the edge still has air. */
const EDGE_PAD = 16
/** The width the image may not pass: its 11px labels then still read at a 1200px preview. */
const WIDTH_MAX = 1200
/** The widest the picture may be against its own height, so it stays shareable. */
const ASPECT_MAX = 2

/** One arrangement of the bars: how many rows and slots, and the picture's size. */
type ExportShape = {
	rows: number
	columns: number
	width: number
	notesTop: number
	height: number
}

/** The picture a given row count makes, with the bars spread evenly over the rows. */
function shapeOf(
	wantedRows: number,
	count: number,
	slot: number,
	noteCount: number,
	labelLines: number,
	rowStep: number,
): ExportShape {
	const columns = Math.max(1, Math.ceil(count / Math.max(1, wantedRows)))
	const rows = Math.max(1, Math.ceil(count / columns))
	const width = Math.max(WIDTH_MIN, slot * columns + PLOT_LEFT + PLOT_RIGHT_PAD + EDGE_PAD)
	const lastLabelTop = HEADER_HEIGHT + (rows - 1) * rowStep + PLOT_HEIGHT + LABEL_GAP
	const notesTop = lastLabelTop + labelLines * LINE_HEIGHT + LABEL_TAIL
	const height = notesTop + noteCount * LINE_HEIGHT + SOURCE_GAP + FOOTER
	return { rows, columns, width, notesTop, height }
}

/**
 * Width grows with the longest whole line a label must show, so a tier or a mix line is never cut
 * to fit. When the bars would make the picture wider than it is tall, they wrap into rows with a
 * shared scale, and the height grows to hold every row's label lines and the notes.
 */
export function exportLayout(
	count: number,
	noteCount: number,
	maxLabelChars = 0,
	maxLabelLines = LABEL_MIN_LINES,
): ExportLayout {
	const slot = Math.max(SLOT_MIN, Math.ceil(maxLabelChars * EXPORT_LABEL_FONT * 0.62 + 8))
	const labelLines = Math.max(LABEL_MIN_LINES, maxLabelLines)
	const rowStep = PLOT_HEIGHT + LABEL_GAP + labelLines * LINE_HEIGHT + ROW_GAP
	const bars = Math.max(0, Math.trunc(count))
	let shape = shapeOf(1, bars, slot, noteCount, labelLines, rowStep)
	for (let wantedRows = 1; wantedRows <= Math.max(1, bars); wantedRows += 1) {
		shape = shapeOf(wantedRows, bars, slot, noteCount, labelLines, rowStep)
		if (shape.width <= WIDTH_MAX && shape.width <= ASPECT_MAX * shape.height) break
	}
	const plotTop = HEADER_HEIGHT
	const labelTop = plotTop + PLOT_HEIGHT + LABEL_GAP
	const rowWidth = Math.max(BAR_WIDTH, barMinWidth(shape.columns))
	return {
		width: shape.width,
		height: shape.height,
		plotTop,
		base: plotTop + PLOT_HEIGHT,
		labelTop,
		notesTop: shape.notesTop,
		sourceY: shape.notesTop + noteCount * LINE_HEIGHT + SOURCE_GAP,
		rows: shape.rows,
		columns: shape.columns,
		rowStep,
		scaleX:
			(shape.width - PLOT_LEFT - PLOT_RIGHT_PAD) /
			(rowWidth - BAR_PADDING.left - BAR_PADDING.right),
		scaleY: PLOT_HEIGHT / (BAR_HEIGHT - BAR_PADDING.top - BAR_PADDING.bottom),
	}
}

/** The on-screen x coordinate moved into the export's plot. */
export function xOf(x: number, layout: ExportLayout): string {
	return coord(PLOT_LEFT + (x - BAR_PADDING.left) * layout.scaleX)
}

/** The on-screen y coordinate moved into the export's plot, in the row the bar was drawn in. */
export function yOf(y: number, layout: ExportLayout, row = 0): string {
	return coord(layout.plotTop + row * layout.rowStep + (y - BAR_PADDING.top) * layout.scaleY)
}

/** A bar's width moved into the export's plot. */
export function wOf(width: number, layout: ExportLayout): string {
	return coord(width * layout.scaleX)
}
