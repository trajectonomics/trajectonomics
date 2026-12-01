import { describe, expect, test } from "bun:test"
import { taxYear } from "./tax-fixtures.test-support"
import { firstFullTaxYear } from "./tax-year"

describe("the first full tax year", () => {
	test("takes the earliest full year at or after the As-of, and every row of it", () => {
		const years = [
			taxYear({ from: "2026-01-01", to: "2026-12-31", partial: true }),
			taxYear({ from: "2027-01-01", to: "2027-12-31", filer: "partner", due: "0.00" }),
			taxYear({ from: "2027-01-01", to: "2027-12-31", filer: "me" }),
			taxYear({ from: "2028-01-01", to: "2028-12-31" }),
		]
		const full = firstFullTaxYear(years, "2026-12-01")
		expect(full?.from).toBe("2027-01-01")
		expect(full?.years.map((year) => year.filer)).toEqual(["partner", "me"])
	})

	test("skips a full year the As-of is already past, and takes one starting on the As-of", () => {
		const years = [
			taxYear({ from: "2026-01-01", to: "2026-12-31" }),
			taxYear({ from: "2027-01-01", to: "2027-12-31" }),
		]
		expect(firstFullTaxYear(years, "2027-01-01")?.from).toBe("2027-01-01")
	})

	test("is null with no full year, or with none after the As-of", () => {
		expect(firstFullTaxYear([], "2026-12-01")).toBeNull()
		expect(
			firstFullTaxYear([taxYear({ from: "2026-01-01", partial: true })], "2026-12-01"),
		).toBeNull()
		expect(
			firstFullTaxYear([taxYear({ from: "2026-01-01", partial: false })], "2027-01-01"),
		).toBeNull()
	})

	test("compares the CLI's date strings, not numbers", () => {
		const years = [taxYear({ from: "2027-01-01" }), taxYear({ from: "2027-02-01", levy: "th-pit" })]
		expect(firstFullTaxYear(years, "2026-12-31")?.from).toBe("2027-01-01")
	})
})
