import type { Page } from "@playwright/test"

/** The three headline figures at phone width: their top edges, and how far each value spills out of its cell. */
export interface StatFit {
	readonly tops: readonly number[]
	readonly over: readonly number[]
}

/**
 * Measures the Plan's three figures: each figure's cell top edge (one row when all three agree), and how much
 * wider than its cell each figure's line is (0 when it fits). The third figure is a link unless the one-plan
 * MVP hides that link, so the cell is read from the grid rather than by its href.
 */
export function measureStats(page: Page): Promise<StatFit> {
	return page.evaluate(() => {
		const grid = document.querySelector("main div.grid-cols-3")
		const cells = grid === null ? [] : [...grid.children]
		const values = cells.map((cell) => cell.querySelector("p.tabular-nums"))
		return {
			tops: cells.map((cell) => cell.getBoundingClientRect().top),
			over: values.map((value) => (value === null ? -1 : value.scrollWidth - value.clientWidth)),
		}
	})
}
