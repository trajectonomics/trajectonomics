import type { ChartPalette } from "../../lib/chart"

/**
 * The stroke colour of a series, by its place in the chart. Brand tokens only. The first two series
 * differ in colour too; a dashed series is told apart by its dash, not its colour alone.
 */
const STROKES = ["stroke-foreground", "stroke-accent", "stroke-muted-foreground"] as const

/** Compare's sides: the chart roles, in the order the sides are drawn. */
const COMPARE_STROKES = [
	"stroke-chart-1",
	"stroke-chart-2",
	"stroke-chart-3",
	"stroke-chart-4",
	"stroke-chart-5",
] as const

/** The stroke colours of a chart of many series: four tokens, then the same four again, told apart by dash or fade. */
const WIDE_STROKES = [
	"stroke-primary",
	"stroke-accent",
	"stroke-muted-foreground",
	"stroke-ring",
] as const

/** The fills that go with `WIDE_STROKES`, for bars and bands. */
const WIDE_FILLS = ["fill-primary", "fill-accent", "fill-muted-foreground", "fill-ring"] as const

/** The Tailwind stroke class of the series at an index, from the palette its chart named. */
export function strokeClass(index: number, palette?: ChartPalette): string {
	if (palette === "compare")
		return COMPARE_STROKES[index % COMPARE_STROKES.length] ?? "stroke-chart-1"
	if (palette === "wide") return WIDE_STROKES[index % WIDE_STROKES.length] ?? "stroke-primary"
	return STROKES[Math.min(index, STROKES.length - 1)] ?? "stroke-foreground"
}

/** The Tailwind fill class of a bar or band at an index, from the longer palette. */
export function fillClass(index: number): string {
	return WIDE_FILLS[index % WIDE_FILLS.length] ?? "fill-primary"
}

/**
 * The second round's opacity and a faded (part-period) bar's, by colour in `WIDE_FILLS` order. Each colour is
 * held at the lowest opacity that still clears 3:1 on cream (#faf7f0): the dark primary needs least, the ring
 * most. A faded bar stays under both rounds of its own colour, and the second round under the first.
 */
const SECOND_ROUND = [0.6, 0.85, 0.8, 0.88] as const
const FADED = [0.5, 0.78, 0.7, 0.82] as const

/** The opacity of a bar or band: the palette's second round is lighter, so no colour is used twice alike. */
export function fillOpacity(index: number, faded = false): number {
	const at = index % WIDE_FILLS.length
	if (faded) return FADED[at] ?? 0.82
	return index >= WIDE_FILLS.length ? (SECOND_ROUND[at] ?? 0.88) : 0.9
}

/** The dash pattern of a series: solid, dashed, dotted, or both (a dash and a dot), so four lines of one colour tell apart. */
export function dashPattern(dashed: boolean, dotted = false): string | undefined {
	if (dashed && dotted) return "10 3 2 3"
	if (dotted) return "2 3"
	return dashed ? "6 4" : undefined
}
