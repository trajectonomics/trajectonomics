import { describe, expect, test } from "bun:test"
import { reportingRunFixture } from "./fixtures.test-support"
import { spanFocusView } from "./focus"
import { type CashflowSpan, yearSpans } from "./span"
import { waterfallColumns, waterfallConnectors } from "./waterfall"

const SPANS = yearSpans(reportingRunFixture())

function focusOf(key: string) {
	const span: CashflowSpan | undefined = SPANS.find((one) => one.key === key)
	if (span === undefined) throw new Error(`the fixture has span ${key}`)
	const focus = spanFocusView(span, key, "THB", false)
	if (focus === null) throw new Error(`the fixture has a focus for ${key}`)
	return focus
}

describe("waterfallColumns", () => {
	test("opens on the CLI's money in, then its uses and its left over, with each amount", () => {
		const columns = waterfallColumns(focusOf("2026"), 360, 200)
		expect(columns.map((column) => [column.kind, column.key, column.name])).toEqual([
			["total", "income", "Money in"],
			["step", "tax", "tax"],
			["step", "spending", "spending"],
			["step", "saving", "saving"],
			["left", "left-over", "Left over"],
		])
		expect(columns.map((column) => column.amount)).toEqual([
			"124500.00",
			"4200.00",
			"50700.00",
			"64800.00",
			"4800.00",
		])
		expect(columns[0]?.h).toBeGreaterThan(columns[1]?.h ?? 0)
		expect(columns[0]?.h).toBeGreaterThan(columns.at(-1)?.h ?? 0)
	})

	test("the steps descend from the running level, and left over ends at it", () => {
		const columns = waterfallColumns(focusOf("2026"), 360, 200)
		const steps = columns.slice(1, -1)
		for (let index = 1; index < steps.length; index += 1) {
			expect(steps[index]?.y).toBeCloseTo((steps[index - 1]?.y ?? 0) + (steps[index - 1]?.h ?? 0))
		}
		const last = steps.at(-1)
		const left = columns.at(-1)
		expect(left?.y).toBeCloseTo((last?.y ?? 0) + (last?.h ?? 0))
		expect((left?.y ?? 0) + (left?.h ?? 0)).toBeCloseTo(200 - 34)
	})

	test("keeps every column and connector inside the box", () => {
		const columns = waterfallColumns(focusOf("2026"), 360, 200)
		for (const column of columns) {
			expect(column.x).toBeGreaterThanOrEqual(0)
			expect(column.x + column.w).toBeLessThanOrEqual(360)
			expect(column.y).toBeGreaterThanOrEqual(0)
			expect(column.y + column.h).toBeLessThanOrEqual(200)
		}
		const connectors = waterfallConnectors(columns)
		expect(connectors.length).toBe(columns.length - 1)
		for (let index = 0; index < connectors.length; index += 1) {
			const link = connectors[index]
			const column = columns[index]
			const next = columns[index + 1]
			expect(link?.y1).toBe(link?.y2)
			expect(link?.x1).toBeCloseTo((column?.x ?? 0) + (column?.w ?? 0))
			expect(link?.x2).toBe(next?.x)
		}
	})

	test("a short span draws its unmet amount below the zero line", () => {
		const columns = waterfallColumns(focusOf("2027"), 360, 200)
		expect(columns.map((column) => [column.kind, column.name, column.amount])).toEqual([
			["total", "Money in", "1000.00"],
			["unmet", "Unmet", "500.00"],
		])
		const moneyIn = columns[0]
		const unmet = columns[1]
		expect(moneyIn?.kind).toBe("total")
		expect(unmet?.h).toBeGreaterThan(0)
		expect(unmet?.y).toBeGreaterThan(moneyIn?.y ?? 0)
		expect(unmet?.y).toBeGreaterThanOrEqual((moneyIn?.y ?? 0) + (moneyIn?.h ?? 0))
		expect((unmet?.y ?? 0) + (unmet?.h ?? 0)).toBeLessThanOrEqual(200 - 34)
		// The Unmet bar hangs from the zero line, so no dashed level runs from Money in into empty space.
		expect(waterfallConnectors(columns)).toEqual([])
	})

	test("the first step starts at the top of Money in, and Money in fills the room above zero", () => {
		const key = SPANS.find(
			(span) => spanFocusView(span, span.key, "THB", false)?.short === false,
		)?.key
		const columns = waterfallColumns(focusOf(key ?? ""), 360, 200)
		const moneyIn = columns[0]
		expect(moneyIn?.y).toBe(18)
		expect(columns[1]?.y).toBe(moneyIn?.y)
		for (const column of columns) expect(column.h).toBeGreaterThanOrEqual(0)
	})
})
