import type { ProjectionCompare } from "../../contract"

/** One side of a compare as the page names it: its letter, Scenario, line style and colour. */
export interface CompareSideHeading {
	readonly letter: "A" | "B"
	readonly name: string
	readonly dashed: boolean
	/** The brand chart role this side draws in, on its swatch and its chart series. */
	readonly colour: "chart-1" | "chart-2"
}

/** The two sides of a compare: A is chart-1 and solid, B chart-2 and dashed, everywhere on the page. */
export function compareSides(
	data: ProjectionCompare,
): readonly [CompareSideHeading, CompareSideHeading] {
	const { a, b } = data.sides
	return [
		{ letter: "A", name: a.scenario.name, dashed: false, colour: "chart-1" },
		{ letter: "B", name: b.scenario.name, dashed: true, colour: "chart-2" },
	]
}
