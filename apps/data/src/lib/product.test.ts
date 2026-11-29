import { describe, expect, test } from "bun:test"
import { asOfLabel, metricFigure, metricLabel, progressFraction, sparklinePoints } from "./product"

describe("product display", () => {
	test("labels each metric in the person's words", () => {
		expect(metricLabel("weekly_people")).toBe("People using traj this week")
		expect(metricLabel("github_stars")).toBe("GitHub stars")
		expect(metricLabel("npm_weekly_downloads")).toBe("npm downloads, last 7 days")
		expect(metricLabel("arr_usd_cents")).toBe("Yearly recurring revenue")
	})

	test("formats counts and dollars, and never writes a zero for a missing figure", () => {
		expect(metricFigure("weekly_people", 7)).toBe("7")
		expect(metricFigure("weekly_people", 12_345)).toBe("12,345")
		expect(metricFigure("arr_usd_cents", 0)).toBe("$0")
		expect(metricFigure("arr_usd_cents", 120_000)).toBe("$1,200")
		expect(metricFigure("weekly_people", null)).toBe("Not measured yet")
		expect(metricFigure("arr_usd_cents", null)).toBe("Not measured yet")
	})

	test("fills a goal's bar from zero to one, and has no bar without a goal", () => {
		expect(progressFraction(5, 10)).toBe(0.5)
		expect(progressFraction(20, 10)).toBe(1)
		expect(progressFraction(-1, 10)).toBe(0)
		expect(progressFraction(5, null)).toBeNull()
	})

	test("draws a sparkline only from at least two days", () => {
		expect(sparklinePoints([{ day: "2026-11-25", value: 3 }])).toBeNull()
		expect(sparklinePoints([])).toBeNull()
		expect(
			sparklinePoints([
				{ day: "2026-11-24", value: 4 },
				{ day: "2026-11-25", value: 4 },
			]),
		).toBe("0,14 100,14")
		expect(
			sparklinePoints([
				{ day: "2026-11-24", value: 2 },
				{ day: "2026-11-25", value: 6 },
			]),
		).toBe("0,28 100,0")
	})

	test("writes an as-of stamp from the fetch time alone", () => {
		expect(asOfLabel("2026-11-25T12:34:56.000Z")).toBe("as of 2026-11-25 12:34 UTC")
		expect(asOfLabel("not a time")).toBeNull()
		expect(asOfLabel(null)).toBeNull()
	})
})
