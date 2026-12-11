import { describe, expect, test } from "bun:test"
import { plainYear } from "../tax/brackets.test-support"
import { DEMO } from "../what-if/fixtures.test-support"
import type { ViewingRange } from "./range"
import { taxYearChoices, taxYearClosed, taxYearMatches, taxYearMonth } from "./tax-year"
import { taxYearsFor, usesTaxYearMode } from "./tax-year-source"

const RANGE: ViewingRange = { first: "2024-11", asOf: "2026-10", last: "2053-12" }
const Y2025 = plainYear({ from: "2025-01-01", to: "2025-12-31", settlementDate: "2026-03-31" })
const Y2026 = plainYear()
const Y2027 = plainYear({
	from: "2027-01-01",
	to: "2027-12-31",
	settlementDate: "2028-03-31",
	owed: "91080.00",
})
const YEARS = [Y2025, Y2026, Y2027]

// A 6 Apr – 5 Apr year shares April with the next one, and the Tax page shows the later year there.
const UK = [
	plainYear({ from: "2025-04-06", to: "2026-04-05", settlementDate: "2027-01-31" }),
	plainYear({ from: "2026-04-06", to: "2027-04-05", settlementDate: "2028-01-31" }),
	plainYear({ from: "2027-04-06", to: "2028-04-05", settlementDate: "2029-01-31" }),
]

describe("a tax year that ends mid-month", () => {
	test("each choice's month reads back as the same year in the closed input", () => {
		for (const [asOf, date] of [
			["2026-10", null],
			["2026-04", "2026-04-02"],
		] as const) {
			const range = { ...RANGE, asOf }
			const choices = taxYearChoices(UK, range, asOf, date)
			expect(choices).toHaveLength(3)
			UK.forEach((year) => {
				const choice = choices.find((one) => one.id === `tax-year:${year.from}`)
				expect(choice).toBeDefined()
				expect(taxYearClosed(UK, choice?.month ?? "", asOf, date)).toStartWith(
					`Tax year 6 Apr ${year.from.slice(0, 4)}`,
				)
			})
		}
	})

	test("the earlier year writes March, not the April the next year holds", () => {
		expect(taxYearMonth(UK[0] ?? Y2026, UK, "2026-10", RANGE)).toBe("2026-03")
	})

	test("at an April As-of, this tax year is the one that holds the As-of date", () => {
		const range = { ...RANGE, asOf: "2026-04" }
		const before = taxYearChoices(UK, range, "2026-04", "2026-04-02")
		expect(before[0]?.label).toBe("This tax year")
		expect(before[0]?.id).toBe("tax-year:2025-04-06")
		const on = taxYearChoices(UK, range, "2026-04", "2026-04-06")
		expect(on[0]?.label).toBe("This tax year")
		expect(on[0]?.id).toBe("tax-year:2026-04-06")
		expect(new Set(on.map((one) => one.month)).size).toBe(3)
	})

	test("a typed year goes to the year that starts in it, listed once", () => {
		const choices = taxYearChoices(UK, RANGE, "2026-10")
		const found = taxYearMatches("2027", choices, UK, RANGE)
		expect(found[0]?.label).toBe("Go to Tax year 6 Apr 2027 – 5 Apr 2028")
		expect(found.filter((one) => one.month === found[0]?.month)).toHaveLength(1)
	})
})

describe("the tax years in the viewing menu", () => {
	test("calendar years are labelled by the CLI's period words, the As-of year first", () => {
		expect(taxYearChoices(YEARS, RANGE, "2026-10")).toEqual([
			{
				id: "tax-year:2026-01-01",
				label: "This tax year",
				detail: "2026",
				month: "2026-10",
				kind: "tax-year",
			},
			{
				id: "tax-year:2025-01-01",
				label: "Tax year 2025",
				detail: "2025",
				month: "2025-12",
				kind: "tax-year",
			},
			{
				id: "tax-year:2027-01-01",
				label: "Tax year 2027",
				detail: "2027",
				month: "2027-12",
				kind: "tax-year",
			},
		])
	})

	test("a 1 Apr year keeps its dates and writes its last month", () => {
		const apr26 = plainYear({ from: "2026-04-01", to: "2027-03-31" })
		const apr27 = plainYear({
			from: "2027-04-01",
			to: "2028-03-31",
			settlementDate: "2029-03-31",
		})
		expect(taxYearChoices([apr26, apr27], RANGE, "2026-10")).toEqual([
			{
				id: "tax-year:2026-04-01",
				label: "This tax year",
				detail: "1 Apr 2026 – 31 Mar 2027",
				month: "2026-10",
				kind: "tax-year",
			},
			{
				id: "tax-year:2027-04-01",
				label: "Tax year 1 Apr 2027 – 31 Mar 2028",
				detail: "1 Apr 2027 – 31 Mar 2028",
				month: "2028-03",
				kind: "tax-year",
			},
		])
	})

	test("the As-of year writes the As-of month, and others their last month inside the range", () => {
		expect(taxYearMonth(Y2026, YEARS, "2026-10", RANGE)).toBe("2026-10")
		expect(taxYearMonth(Y2025, YEARS, "2026-10", RANGE)).toBe("2025-12")
		expect(taxYearMonth(Y2027, YEARS, "2026-10", RANGE)).toBe("2027-12")
		expect(taxYearMonth(Y2027, YEARS, "2026-10", { ...RANGE, last: "2027-06" })).toBe("2027-06")
	})

	test("the closed label names the tax year, and a month outside the years reads the nearest one", () => {
		expect(taxYearClosed(YEARS, "2026-10", "2026-10")).toBe("Tax year 2026")
		expect(taxYearClosed(YEARS, "2026-03", "2026-10")).toBe("Tax year 2026")
		expect(taxYearClosed(YEARS, "2027-06", "2026-10")).toBe("Tax year 2027")
		expect(taxYearClosed(YEARS, "2024-11", "2026-10")).toBe("Tax year 2025")
	})

	test("drops a year whose month is outside the range", () => {
		const near = { ...RANGE, first: "2026-01" }
		expect(taxYearChoices(YEARS, near, "2026-10").map((one) => one.id)).toEqual([
			"tax-year:2026-01-01",
			"tax-year:2027-01-01",
		])
	})
})

describe("typing in tax year mode", () => {
	const choices = taxYearChoices(YEARS, RANGE, "2026-10")

	test("an empty text offers every year, in reading order", () => {
		expect(taxYearMatches("", choices, YEARS, RANGE)).toEqual(choices)
	})

	test("a four-digit year jumps to the year whose start or end falls in it", () => {
		expect(taxYearMatches("2025", choices, YEARS, RANGE)[0]).toEqual({
			id: "typed",
			label: "Go to Tax year 2025",
			detail: "",
			month: "2025-12",
			kind: "typed",
		})
		const apr = plainYear({ from: "2026-04-01", to: "2027-03-31" })
		const aprChoices = taxYearChoices([apr], RANGE, "2026-10")
		expect(taxYearMatches("2027", aprChoices, [apr], RANGE)[0]?.month).toBe("2026-10")
	})

	test("a typed month jumps to the year holding it, writing that year's stable month", () => {
		expect(taxYearMatches("2027-06", choices, YEARS, RANGE)[0]).toEqual({
			id: "typed",
			label: "Go to Tax year 2027",
			detail: "",
			month: "2027-12",
			kind: "typed",
		})
		expect(taxYearMatches("Mar 2026", choices, YEARS, RANGE)[0]?.month).toBe("2026-10")
	})

	test("other text filters by label and date, and text matching nothing gives no choices", () => {
		expect(taxYearMatches("2027", choices, YEARS, RANGE).map((one) => one.id)).toEqual(["typed"])
		expect(taxYearMatches("this", choices, YEARS, RANGE).map((one) => one.id)).toEqual([
			"tax-year:2026-01-01",
		])
		expect(taxYearMatches("nonsense", choices, YEARS, RANGE)).toEqual([])
		expect(taxYearMatches("2025", [], [], RANGE)).toEqual([])
	})
})

describe("where the years come from", () => {
	test("the years are the selected plan's first Levy, deduplicated by their start", () => {
		const years = taxYearsFor(DEMO, "base", "")
		expect(years).toHaveLength(28)
		expect(new Set(years.map((one) => one.from)).size).toBe(28)
		expect(years[0]?.levy).toBe("th-2026-pit")
	})

	test("a separate filing uses the Return the address names", () => {
		const mine = taxYearsFor(DEMO, "separate", "me")
		const partner = taxYearsFor(DEMO, "separate", "partner")
		expect(mine[0]?.filer).toBe("me")
		expect(partner[0]?.filer).toBe("partner")
		expect(mine.some((one) => one.filer === "partner")).toBe(false)
	})

	test("a plan with no tax years falls back to month mode", () => {
		expect(taxYearsFor(DEMO, "not-a-plan", "")).toEqual([])
		expect(usesTaxYearMode("/tax/", [])).toBe(false)
		expect(usesTaxYearMode("/tax/", YEARS)).toBe(true)
		expect(usesTaxYearMode("/net-worth/", YEARS)).toBe(false)
	})
})
