import { describe, expect, test } from "bun:test"
import { plainYear, schedule, walkedYear } from "./brackets.test-support"
import { taxPyramid } from "./pyramid"

describe("taxPyramid", () => {
	test("stacks every bracket lowest first, filling only the income that reached it", () => {
		const pyramid = taxPyramid(walkedYear())
		if (pyramid === null) throw new Error("the walked year has brackets")
		expect(pyramid.bands.map((band) => band.rate)).toEqual([
			"0%",
			"5%",
			"10%",
			"15%",
			"20%",
			"25%",
			"30%",
			"35%",
		])
		expect(pyramid.bands.map((band) => band.fill)).toEqual([1, 1, 0.5, 0, 0, 0, 0, 0])
		expect(pyramid.bands.map((band) => band.reached)).toEqual([
			true,
			true,
			true,
			false,
			false,
			false,
			false,
			false,
		])
		expect(pyramid.topRate).toBe("10%")
		expect(pyramid.share).toBe("3.12%")
	})

	test("keeps the CLI's strings on each band and prints no computed figure", () => {
		const pyramid = taxPyramid(walkedYear())
		const band = pyramid?.bands[2]
		expect(band?.from).toBe("300000.00")
		expect(band?.upTo).toBe("500000.00")
		expect(band?.income).toBe("100000.00")
	})

	test("tapers from a full-width bottom to a 45% top and fits the whole stack in the total", () => {
		const pyramid = taxPyramid(walkedYear(), 168)
		if (pyramid === null) throw new Error("the walked year has brackets")
		expect(pyramid.bands[0]?.w).toBe(100)
		expect(pyramid.bands.at(-1)?.w).toBe(45)
		for (let index = 1; index < pyramid.bands.length; index++) {
			const lower = pyramid.bands[index - 1]
			const upper = pyramid.bands[index]
			if (lower === undefined || upper === undefined) throw new Error("the bands are ordered")
			expect(upper.w).toBeLessThan(lower.w)
		}
		expect(pyramid.bands.reduce((sum, band) => sum + band.h, 0)).toBeCloseTo(168, 6)
		for (const band of pyramid.bands) expect(band.h).toBeGreaterThanOrEqual(21)
	})

	test("takes the open top bracket's height and span from the one below, and fills it by its income", () => {
		const slices: (readonly [string, string])[] = [
			["150000.00", "0.00"],
			["150000.00", "7500.00"],
			["200000.00", "20000.00"],
			["250000.00", "37500.00"],
			["250000.00", "50000.00"],
			["1000000.00", "250000.00"],
			["3000000.00", "900000.00"],
			["1000000.00", "350000.00"],
		]
		const pyramid = taxPyramid(walkedYear({ brackets: schedule(slices), marginalRateBps: 3500 }))
		const open = pyramid?.bands.at(-1)
		const below = pyramid?.bands.at(-2)
		expect(open?.upTo).toBeNull()
		expect(open?.fill).toBeCloseTo(1 / 3, 6)
		expect(open?.h).toBe(below?.h)
	})

	test("has no fill anywhere when income is below the first bracket", () => {
		const pyramid = taxPyramid(walkedYear({ brackets: schedule([]) }))
		expect(pyramid?.bands).toHaveLength(8)
		expect(pyramid?.bands.every((band) => band.fill === 0)).toBe(true)
	})

	test("a single open bracket fills the whole height and the whole band", () => {
		const year = walkedYear()
		const only = year.brackets?.[0]
		if (only === undefined) throw new Error("the walked year has brackets")
		const pyramid = taxPyramid(
			{ ...year, brackets: [{ ...only, upTo: null, income: "50000.00" }] },
			160,
		)
		expect(pyramid?.bands).toHaveLength(1)
		expect(pyramid?.bands[0]?.h).toBe(160)
		expect(pyramid?.bands[0]?.fill).toBe(1)
	})

	test("is absent for a hand-written Levy, which states no brackets or rates", () => {
		expect(taxPyramid(plainYear())).toBeNull()
	})

	test("leaves the two rates out when the CLI did not state them", () => {
		const year = walkedYear()
		const { marginalRateBps: _marginal, effectiveRateBps: _effective, ...rest } = year
		const pyramid = taxPyramid(rest)
		expect(pyramid?.topRate).toBeNull()
		expect(pyramid?.share).toBeNull()
	})
})
