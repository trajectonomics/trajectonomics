import { describe, expect, test } from "bun:test"
import { wealthLayout } from "./wealth-chart"
import type { WealthBand } from "./wealth-groups"
import type { WealthColumn, WealthPart } from "./wealth-points"

function column(
	date: string,
	kind: WealthColumn["kind"],
	net: string | null,
	parts: readonly [string, number][],
): WealthColumn {
	return {
		date,
		kind,
		net,
		parts: parts.map(
			([key, value]): WealthPart => ({
				key,
				label: key,
				amount: String(value),
				value,
				debt: value < 0,
			}),
		),
	}
}

const BAND: WealthBand = {
	key: "assets",
	label: "Assets",
	tone: "one",
	values: [100, 110, null, 120, 130],
}

describe("wealthLayout", () => {
	test("places history month-ends densely and plan year-ends at their true day spacing", () => {
		const columns = [
			column("2026-08-31", "history", "100.00", [["a", 100]]),
			column("2026-09-30", "history", "105.00", [["a", 105]]),
			column("2026-10-31", "history", "110.00", [["a", 110]]),
			column("2027-10-31", "plan", "120.00", [["a", 120]]),
			column("2028-10-31", "plan", "130.00", [["a", 130]]),
		]
		// Wide enough that every month-end keeps its own tick: a narrow chart drops crowded ones.
		const layout = wealthLayout(columns, [BAND], 6000, 240, null)
		const x = (label: string) => layout.ticks.find((tick) => tick.label === label)?.x
		expect(x("Aug 2026")).toBeLessThan(x("Sep 2026")!)
		expect(x("Oct 2028")! - x("Oct 2027")!).toBeGreaterThan(x("Sep 2026")! - x("Aug 2026")!)
		expect(x("Oct 2026") ?? null).toBe(layout.joinX)
		expect(layout.netPath.startsWith("M")).toBe(true)
		expect(layout.planNetPath.startsWith("M")).toBe(true)
		expect(layout.bands[0]?.history).not.toBe("")
		expect(layout.bands[0]?.plan).not.toBe("")
	})

	test("drops a tick that would print over the one before it, and keeps the plan's end", () => {
		const columns = [
			column("2026-08-31", "history", "100.00", [["a", 100]]),
			column("2026-09-30", "history", "105.00", [["a", 105]]),
			column("2026-10-31", "history", "110.00", [["a", 110]]),
			column("2056-10-31", "plan", "120.00", [["a", 120]]),
		]
		const ticks = wealthLayout(columns, [BAND], 360, 240, null).ticks
		for (let index = 1; index < ticks.length; index++) {
			expect((ticks[index]?.x ?? 0) - (ticks[index - 1]?.x ?? 0)).toBeGreaterThanOrEqual(64)
		}
		expect(ticks.at(-1)?.label).toBe("Oct 2056")
	})

	test("the plan's band and dashed line start at the join, so they meet history", () => {
		const columns = [
			column("2026-10-31", "history", "110.00", [["a", 110]]),
			column("2027-10-31", "plan", "120.00", [["a", 120]]),
		]
		const layout = wealthLayout(columns, [BAND], 600, 240, null)
		const joinX = (layout.joinX ?? 0).toFixed(2)
		expect(layout.planNetPath.startsWith(`M${joinX}`)).toBe(true)
		expect(layout.bands[0]?.plan).toContain(String(Math.round(layout.joinX ?? 0)))
	})

	test("draws no join rule for history alone, and no dashed line", () => {
		const layout = wealthLayout(
			[
				column("2026-09-30", "history", "100.00", [["a", 100]]),
				column("2026-10-31", "history", "110.00", [["a", 110]]),
			],
			[BAND],
			600,
			240,
			null,
		)
		expect(layout.joinX).toBeNull()
		expect(layout.planNetPath).toBe("")
	})

	test("shows the net line's gap where a month states no total, with its bands still drawn", () => {
		const columns = [
			column("2026-09-30", "history", "100.00", [["a", 100]]),
			column("2026-10-31", "history", null, [["a", 110]]),
			column("2026-11-30", "history", "120.00", [["a", 120]]),
		]
		const layout = wealthLayout(columns, [BAND], 600, 240, null)
		expect(layout.netPath.match(/M/g)?.length).toBe(2)
		expect(layout.bands[0]?.history).not.toBe("")
	})

	test("marks the viewing date, and drops a mark outside the columns", () => {
		const columns = [
			column("2026-09-30", "history", "100.00", [["a", 100]]),
			column("2027-10-31", "plan", "120.00", [["a", 120]]),
		]
		const layout = wealthLayout(columns, [BAND], 600, 240, "2027-10-31")
		expect(layout.markerX).not.toBeNull()
		expect(wealthLayout(columns, [BAND], 600, 240, "2050-01-01").markerX).toBeNull()
		expect(wealthLayout(columns, [BAND], 600, 240, null).markerX).toBeNull()
	})

	test("one column still draws a band and a figure-sized mark", () => {
		const layout = wealthLayout(
			[column("2026-10-31", "history", "100.00", [["a", 100]])],
			[BAND],
			360,
			220,
			"2026-10-31",
		)
		expect(layout.bands[0]?.history).not.toBe("")
		expect(layout.markerX).not.toBeNull()
		expect(layout.zeroY).toBeGreaterThan(0)
	})
})
