import { describe, expect, test } from "bun:test"
import type { TaxBracket } from "../../contract"
import { plainYear, schedule, walkedYear } from "./brackets.test-support"
import { rateSteps } from "./rate-steps"

describe("rateSteps", () => {
	test("draws the reached brackets with the CLI's rates and strings", () => {
		const steps = rateSteps(walkedYear())
		if (steps === null) throw new Error("the walked year has brackets")
		expect(steps.steps).toHaveLength(3)
		expect(steps.steps.map((step) => step.fill)).toEqual([1, 1, 0.5])
		expect(steps.steps.map((step) => step.height)).toEqual([0, 14.29, 28.57])
		expect(steps.steps.map((step) => step.marginal)).toEqual([false, false, true])
		expect(steps.steps.map((step) => step.reached)).toEqual([true, true, true])
		expect(steps.steps.map((step) => step.rate)).toEqual(["0%", "5%", "10%"])
		expect(steps.yourRate).toBe("10%")
		expect(steps.topRate).toBe("35%")
		expect(steps.share).toBe("3.12%")
		expect(steps.next).toEqual({ amount: "100000.00", rate: "15%" })
		expect(steps.marker).toBe(80)
		expect(steps.taxable).toBe("400000.00")
		const marginal = steps.steps[2]
		expect(marginal?.key).toBe("2-300000.00-1000")
		expect(marginal?.from).toBe("300000.00")
		expect(marginal?.upTo).toBe("500000.00")
		expect(marginal?.income).toBe("100000.00")
		expect(marginal?.tax).toBe("10000.00")
		expect(marginal?.x).toBe(60)
		expect(marginal?.width).toBe(40)
	})

	test("puts income labels at the bracket edges, keeping the taxable income's marker", () => {
		const steps = rateSteps(walkedYear())
		if (steps === null) throw new Error("the walked year has brackets")
		expect(steps.edges).toEqual([
			{ key: "0-0.00-0", amount: "150000.00", x: 30, align: "middle", marker: false },
			{ key: "1-150000.00-500", amount: "300000.00", x: 60, align: "middle", marker: false },
			{ key: "marker", amount: "400000.00", x: 80, align: "middle", marker: true },
			{ key: "2-300000.00-1000", amount: "500000.00", x: 100, align: "end", marker: false },
		])
	})

	test("keeps no figure it computed: every string is the CLI's own", () => {
		const steps = rateSteps(walkedYear())
		const year = walkedYear()
		expect(steps?.steps.map((step) => [step.from, step.upTo, step.income, step.tax])).toEqual(
			(year.brackets ?? [])
				.slice(0, 3)
				.map((bracket) => [bracket.from, bracket.upTo, bracket.income, bracket.tax]),
		)
		expect(steps?.steps.map((step) => step.rate)).toEqual(["0%", "5%", "10%"])
		expect(steps?.next?.amount).toBe(year.toNextBracket)
	})

	test("a zero income has one empty step at zero, no share and room to the next rate", () => {
		const { marginalRateBps: _marginal, effectiveRateBps: _effective, ...rest } = walkedYear()
		const steps = rateSteps({
			...rest,
			brackets: schedule([]),
			walk: { assessable: "0.00", expenses: "0.00", allowances: "0.00", taxableIncome: "0.00" },
			toNextBracket: "150000.00",
		})
		expect(steps?.steps).toHaveLength(1)
		expect(steps?.steps[0]?.width).toBe(100)
		expect(steps?.steps[0]?.fill).toBe(0)
		expect(steps?.marker).toBe(0)
		expect(steps?.yourRate).toBe("0%")
		expect(steps?.share).toBeNull()
		expect(steps?.next).toEqual({ amount: "150000.00", rate: "5%" })
		expect(steps?.edges[0]).toEqual({
			key: "marker",
			amount: "0.00",
			x: 0,
			align: "start",
			marker: true,
		})
	})

	test("an open top bracket ends the axis at the income, with the marker at 100 and no next rate", () => {
		const year = walkedYear()
		const { toNextBracket: _room, ...rest } = year
		const steps = rateSteps({
			...rest,
			brackets: schedule([
				["150000.00", "0.00"],
				["150000.00", "0.00"],
				["200000.00", "0.00"],
				["250000.00", "0.00"],
				["170000.00", "0.00"],
				["1000000.00", "0.00"],
				["3000000.00", "0.00"],
				["1000000.00", "0.00"],
			]),
			walk: {
				assessable: "0.00",
				expenses: "0.00",
				allowances: "0.00",
				taxableIncome: "6000000.00",
			},
			marginalRateBps: 3500,
		})
		if (steps === null) throw new Error("the walked year has brackets")
		expect(steps.steps).toHaveLength(8)
		expect(steps.steps[7]?.upTo).toBeNull()
		expect(steps.steps[7]?.fill).toBe(1)
		expect(steps.marker).toBe(100)
		expect(steps.yourRate).toBe("35%")
		expect(steps.next).toBeNull()
		expect(steps.edges.at(-1)?.x).toBe(100)
	})

	test("an income just into the open top bracket keeps that step wide enough to see", () => {
		const year = walkedYear()
		const { toNextBracket: _room, ...rest } = year
		const steps = rateSteps({
			...rest,
			brackets: schedule([
				["150000.00", "0.00"],
				["150000.00", "0.00"],
				["200000.00", "0.00"],
				["250000.00", "0.00"],
				["250000.00", "0.00"],
				["1000000.00", "0.00"],
				["3000000.00", "0.00"],
				["1000.00", "0.00"],
			]),
			marginalRateBps: 3500,
		})
		if (steps === null) throw new Error("the walked year has brackets")
		expect(steps.steps[7]?.width).toBeGreaterThanOrEqual(2.9)
		expect(steps.steps[7]?.fill).toBeLessThan(1)
		expect(steps.marker).toBeLessThan(100)
	})

	test("a single open bracket with no income is one full-width, unshaded step", () => {
		const bracket = walkedYear().brackets?.[0]
		if (bracket === undefined) throw new Error("the walked year has brackets")
		const steps = rateSteps({
			...walkedYear(),
			brackets: [{ ...bracket, upTo: null, income: "0.00" }],
		})
		expect(steps?.steps).toHaveLength(1)
		expect(steps?.steps[0]?.width).toBe(100)
		expect(steps?.steps[0]?.fill).toBe(0)
		expect(steps?.marker).toBe(0)
		expect(steps?.edges).toEqual([])
	})

	test("a narrow step loses its label unless it is marginal", () => {
		const brackets: TaxBracket[] = [
			{ from: "0.00", upTo: "1000.00", rateBps: 0, income: "1000.00", tax: "0.00" },
			{ from: "1000.00", upTo: "2000000000.00", rateBps: 500, income: "1000.00", tax: "50.00" },
			{
				from: "2000000000.00",
				upTo: "2000000001.00",
				rateBps: 1000,
				income: "1000.00",
				tax: "10.00",
			},
		]
		const steps = rateSteps(walkedYear({ brackets }))
		expect(steps?.steps[0]?.label).toBe(false)
		expect(steps?.steps[1]?.label).toBe(true)
		expect(steps?.steps[2]?.label).toBe(true)
	})

	test("is absent for a Levy that states no brackets", () => {
		expect(rateSteps(plainYear())).toBeNull()
		expect(rateSteps(plainYear({ brackets: [] }))).toBeNull()
	})
})
