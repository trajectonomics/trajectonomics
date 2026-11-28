import { describe, expect, test } from "bun:test"
import { DEMO } from "../what-if/fixtures.test-support"
import { pickerModel, pickMonth } from "./picker"
import { viewingRange } from "./range"

const RANGE = viewingRange(DEMO.params)
/** The Demo snapshot with no plans, so the range ends at the As-of month, 2026-10. */
const NO_PLANS = viewingRange({ ...DEMO.params, scenarios: [] })

describe("the picker's model", () => {
	test("holds the chosen month and year, every year of the range, and the month's moved state", () => {
		const model = pickerModel("2030-06", RANGE)
		expect(model.monthValue).toBe("06")
		expect(model.yearValue).toBe("2030")
		expect(model.moved).toBe(true)
		expect(model.months.map((one) => one.label)).toEqual([
			"Jan",
			"Feb",
			"Mar",
			"Apr",
			"May",
			"Jun",
			"Jul",
			"Aug",
			"Sep",
			"Oct",
			"Nov",
			"Dec",
		])
		expect(model.years[0]).toEqual({ value: "2024", label: "2024" })
		expect(model.years.at(-1)).toEqual({ value: "2053", label: "2053" })
		expect(model.months.every((one) => !one.disabled)).toBe(true)
	})

	test("is not moved on the As-of month, so Today stays hidden", () => {
		expect(pickerModel("2026-10", RANGE).moved).toBe(false)
	})

	test("disables the months of the chosen year the range has not reached, at either end", () => {
		const first = pickerModel("2024-11", RANGE)
		expect(first.months.filter((one) => one.disabled).map((one) => one.value)).toEqual([
			"01",
			"02",
			"03",
			"04",
			"05",
			"06",
			"07",
			"08",
			"09",
			"10",
		])
		const last = pickerModel("2026-10", NO_PLANS)
		expect(last.years.map((one) => one.value)).toEqual(["2024", "2025", "2026"])
		expect(last.months.filter((one) => one.disabled).map((one) => one.value)).toEqual(["11", "12"])
	})
})

describe("picking a year and a month", () => {
	test("makes the month they name", () => {
		expect(pickMonth("2031", "06", RANGE)).toBe("2031-06")
	})

	test("clamps a month the range does not hold: a year past its end, and one before its start", () => {
		expect(pickMonth("2099", "06", RANGE)).toBe("2053-12")
		expect(pickMonth("2020", "01", RANGE)).toBe("2024-11")
	})

	test("a year's first month before the range lands on the first month, not the As-of month", () => {
		expect(pickMonth("2024", "01", RANGE)).toBe("2024-11")
	})
})
