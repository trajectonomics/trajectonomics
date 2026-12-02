import { describe, expect, test } from "bun:test"
import { walkedYear } from "./brackets.test-support"
import { incomeBar } from "./income-bar"

const WALK = walkedYear().walk!
const DUE = walkedYear().due

describe("incomeBar", () => {
	test("lays the CLI's walk on one bar, in the order the CLI states it", () => {
		const bar = incomeBar(WALK, DUE)
		expect(bar).not.toBeNull()
		expect(bar?.assessable).toBe("560000.00")
		expect(bar?.parts.map((part) => [part.key, part.name, part.start, part.width])).toEqual([
			["expenses", "Expenses", 0, 17.86],
			["allowances", "Allowances", 17.86, 10.71],
			["taxable", "Taxable income", 28.57, 71.43],
		])
		expect(bar?.tax).toEqual({
			amount: "17500.00",
			start: 28.57,
			width: 3.13,
			owes: true,
			side: "after",
			labelAt: 31.7,
		})
	})

	test("keeps every displayed amount as the CLI's own string", () => {
		const bar = incomeBar(WALK, DUE)
		expect(bar?.parts.map((part) => part.amount)).toEqual(["100000.00", "60000.00", "400000.00"])
		expect(bar?.tax.amount).toBe("17500.00")
	})

	test("clamps deductions past the income, and the tax to the room left", () => {
		const bar = incomeBar({ ...WALK, allowances: "900000.00" }, "990000.00")
		expect(bar?.parts.map((part) => [part.start, part.width])).toEqual([
			[0, 17.86],
			[17.86, 82.14],
			[100, 0],
		])
		expect(bar?.tax).toMatchObject({ start: 100, width: 0, side: "before", labelAt: 100 })
		expect(bar?.parts[2]?.amount).toBe("400000.00")
		expect(bar?.tax.amount).toBe("990000.00")
	})

	test("draws a zero-width allowance but still names it", () => {
		const bar = incomeBar({ ...WALK, allowances: "0.00" }, DUE)
		expect(bar?.parts[1]).toMatchObject({
			key: "allowances",
			name: "Allowances",
			amount: "0.00",
			width: 0,
		})
		expect(bar?.parts[2]?.start).toBe(17.86)
	})

	test("has no bar when assessable income is not above zero", () => {
		expect(incomeBar({ ...WALK, assessable: "0.00" }, DUE)).toBeNull()
		expect(incomeBar({ ...WALK, assessable: "-1.00" }, DUE)).toBeNull()
	})

	test("puts the tax label before the bar past 70 percent", () => {
		const bar = incomeBar({ ...WALK, expenses: "200000.00" }, "500000.00")
		expect(bar?.tax).toMatchObject({ start: 46.43, width: 53.57, side: "before", labelAt: 46.43 })
	})

	test("puts the tax label under the bar when neither side has room", () => {
		const walk = { ...WALK, expenses: "0.00", allowances: "0.00", taxableIncome: WALK.assessable }
		const bar = incomeBar(walk, "500000.00")
		expect(bar?.tax).toMatchObject({ start: 0, width: 89.29, side: "under", labelAt: 0 })
	})

	test("draws no tax bar when no tax is due, with the label at the taxable part's start", () => {
		const bar = incomeBar(WALK, "0.00")
		expect(bar?.tax).toMatchObject({
			amount: "0.00",
			start: 28.57,
			width: 0,
			owes: false,
			side: "after",
			labelAt: 28.57,
		})
	})

	test("keeps a zero-width taxable part when the deductions take all the income", () => {
		const bar = incomeBar({ ...WALK, allowances: "460000.00", taxableIncome: "0.00" }, "0.00")
		expect(bar?.parts.at(-1)).toMatchObject({
			key: "taxable",
			amount: "0.00",
			start: 100,
			width: 0,
		})
	})
})
