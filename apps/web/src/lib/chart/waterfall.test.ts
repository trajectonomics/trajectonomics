import { describe, expect, test } from "bun:test"
import { waterfallConnectors, waterfallLayout } from "./waterfall"
import type { WaterfallEntry, WaterfallKind } from "./waterfall-types"

function entry(
	kind: WaterfallKind,
	key: string,
	name: string,
	amount: string,
	value: number,
): WaterfallEntry {
	return { kind, key, name, amount, value }
}

const WALK = [
	entry("total", "assessable", "Assessable income", "560000.00", 560000),
	entry("step", "expenses", "Expenses", "100000.00", 100000),
	entry("step", "allowances", "Allowances", "60000.00", 60000),
	entry("total", "taxable", "Taxable income", "400000.00", 400000),
]

describe("waterfallLayout", () => {
	test("steps walk down from the first total, and left over ends at the running level", () => {
		const { columns, connectors, zeroY } = waterfallLayout(
			[
				entry("total", "income", "Money in", "100.00", 100),
				entry("step", "tax", "tax", "20.00", 20),
				entry("step", "spending", "spending", "50.00", 50),
				entry("left", "left-over", "Left over", "30.00", 30),
			],
			360,
			200,
		)
		expect(columns.map((column) => [column.kind, column.key, column.name, column.amount])).toEqual([
			["total", "income", "Money in", "100.00"],
			["step", "tax", "tax", "20.00"],
			["step", "spending", "spending", "50.00"],
			["left", "left-over", "Left over", "30.00"],
		])
		expect(columns[0]?.y).toBe(18)
		expect(columns[1]?.y).toBe(columns[0]?.y)
		expect(columns[2]?.y).toBeCloseTo((columns[1]?.y ?? 0) + (columns[1]?.h ?? 0))
		expect(columns[3]?.y).toBeCloseTo((columns[2]?.y ?? 0) + (columns[2]?.h ?? 0))
		expect((columns[3]?.y ?? 0) + (columns[3]?.h ?? 0)).toBeCloseTo(zeroY)
		expect(connectors.length).toBe(columns.length - 1)
		for (const link of connectors) expect(link.y1).toBe(link.y2)
	})

	test("a later total is a subtotal: it stands on its own figure and resets the level", () => {
		const { columns, connectors } = waterfallLayout(
			[
				...WALK,
				entry("step", "next", "Next", "50000.00", 50000),
				entry("left", "end", "End", "350000.00", 350000),
			],
			360,
			200,
		)
		const taxable = columns[3]
		const next = columns[4]
		const end = columns[5]
		expect(taxable?.kind).toBe("total")
		expect(taxable?.h).toBeCloseTo((400000 * 148) / 560000, 2)
		// The step after the subtotal starts at the subtotal's own level, not at what the earlier steps left.
		expect(next?.y).toBeCloseTo(taxable?.y ?? 0)
		expect(taxable?.y).toBeCloseTo((columns[2]?.y ?? 0) + (columns[2]?.h ?? 0))
		expect(end?.y).toBeCloseTo((next?.y ?? 0) + (next?.h ?? 0))
		expect((end?.y ?? 0) + (end?.h ?? 0)).toBeCloseTo(166)
		expect(connectors.length).toBe(columns.length - 1)
	})

	test("a result is drawn from zero up and takes no connector into it", () => {
		const { columns, connectors, zeroY } = waterfallLayout(
			[...WALK, entry("result", "tax", "Tax due", "99000.00", 99000)],
			360,
			200,
		)
		const tax = columns.at(-1)
		expect(tax?.kind).toBe("result")
		expect(tax?.h).toBeGreaterThan(0)
		expect((tax?.y ?? 0) + (tax?.h ?? 0)).toBeCloseTo(zeroY)
		expect(connectors.length).toBe(columns.length - 2)
		expect(connectors.every((link) => link.x2 !== (tax?.x ?? -1))).toBe(true)
	})

	test("keeps every column and connector inside the box", () => {
		const { columns, connectors } = waterfallLayout(WALK, 360, 200)
		for (const column of columns) {
			expect(column.x).toBeGreaterThanOrEqual(0)
			expect(column.x + column.w).toBeLessThanOrEqual(360)
			expect(column.y).toBeGreaterThanOrEqual(0)
			expect(column.y + column.h).toBeLessThanOrEqual(200)
		}
		for (let index = 0; index < connectors.length; index += 1) {
			const link = connectors[index]
			const column = columns[index]
			expect(link?.y1).toBe(link?.y2)
			expect(link?.x1).toBeCloseTo((column?.x ?? 0) + (column?.w ?? 0))
			expect(link?.x2).toBe(columns[index + 1]?.x)
		}
	})

	test("a short span puts zero above the bottom so unmet hangs below it, with no connector", () => {
		const { columns, connectors, zeroY } = waterfallLayout(
			[
				entry("total", "income", "Money in", "1000.00", 1000),
				entry("unmet", "unmet", "Unmet", "500.00", 500),
			],
			360,
			200,
			{ short: true },
		)
		expect(zeroY).toBe(84.6)
		expect(columns[1]?.kind).toBe("unmet")
		expect(columns[1]?.y).toBe(zeroY)
		expect(columns[1]?.h).toBeGreaterThan(0)
		expect((columns[1]?.y ?? 0) + (columns[1]?.h ?? 0)).toBeLessThanOrEqual(166)
		expect(connectors).toEqual([])
	})

	test("a step larger than the level stops at it, and no bar draws below zero", () => {
		const { columns } = waterfallLayout(
			[
				entry("total", "income", "Money in", "100.00", 100),
				entry("step", "big", "Big", "200.00", 200),
				entry("left", "left-over", "Left over", "50.00", 50),
			],
			360,
			200,
		)
		for (const column of columns) expect(column.h).toBeGreaterThanOrEqual(0)
		expect(columns[1]?.h).toBeCloseTo(148)
		expect(columns[2]?.h).toBe(0)
	})

	test("a result taller than the first total sets the scale, so it stays inside the box", () => {
		const { columns, zeroY } = waterfallLayout(
			[
				entry("total", "assessable", "Assessable income", "0.00", 0),
				entry("total", "taxable", "Taxable income", "0.00", 0),
				entry("result", "tax", "Tax due", "5000.00", 5000),
			],
			360,
			200,
		)
		const tax = columns.at(-1)
		expect(tax?.h).toBeCloseTo(148)
		expect(tax?.y).toBeCloseTo(18)
		expect((tax?.y ?? 0) + (tax?.h ?? 0)).toBeCloseTo(zeroY)
	})

	test("a value below zero places no bar and never a negative height", () => {
		const { columns } = waterfallLayout(
			[
				entry("total", "income", "Money in", "100.00", 100),
				entry("step", "refund", "Refund", "-20.00", -20),
				entry("total", "sub", "Subtotal", "-10.00", -10),
				entry("left", "left-over", "Left over", "0.00", 0),
			],
			360,
			200,
		)
		for (const column of columns) expect(column.h).toBeGreaterThanOrEqual(0)
		expect(columns[1]?.h).toBe(0)
		expect(columns[2]?.h).toBe(0)
	})

	test("waterfallConnectors skips a result and an unmet bar", () => {
		const { columns } = waterfallLayout(
			[
				entry("total", "income", "Money in", "100.00", 100),
				entry("result", "tax", "Tax due", "20.00", 20),
				entry("unmet", "unmet", "Unmet", "5.00", 5),
			],
			360,
			200,
		)
		expect(waterfallConnectors(columns)).toEqual([])
	})
})
