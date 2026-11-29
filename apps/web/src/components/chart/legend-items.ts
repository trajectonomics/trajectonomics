import type { ChartPalette, LineSeries } from "../../lib/chart"
import { strokeClass } from "./series-style"
import type { LegendItem } from "./types"

/** The legend's rows: each series' name, whether it is dashed, and its stroke or its bar's fill. */
export function legendItems(
	series: readonly LineSeries[],
	palette?: ChartPalette,
	fills?: readonly string[],
): LegendItem[] {
	return series.map((line, index) => ({
		name: line.name,
		dashed: line.dashed ?? false,
		dotted: line.dotted ?? false,
		stroke: strokeClass(index, palette),
		fill: fills?.[index],
	}))
}
