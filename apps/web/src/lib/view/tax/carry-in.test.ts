import { describe, expect, test } from "bun:test"
import type { CarryInRecord, TaxYear } from "../../contract"
import { currentCarryIn } from "./carry-in"

const AS_OF = "2026-12-01"

function year(over: Partial<TaxYear> = {}): TaxYear {
	return {
		levy: "th-2026-pit",
		from: "2026-01-01",
		to: "2026-12-31",
		settlementDate: "2027-03-31",
		due: "89000.00",
		prepaid: "0.00",
		owed: "89000.00",
		settled: true,
		partial: false,
		assumptions: [],
		...over,
	}
}

const RECORD: CarryInRecord = {
	levy: "th-2026-pit",
	periodStart: "2026-01-01",
	tallies: [
		{ label: "income.section40_1", basis: "gross", amount: "900000.00" },
		{ label: "income.section40_2", basis: "gross", amount: "0.00" },
	],
	prepaid: "0.00",
	source: "flag",
}

describe("currentCarryIn", () => {
	test("keeps only the non-zero lines and drops a zero prepaid", () => {
		const [row] = currentCarryIn([RECORD], year(), true, AS_OF)
		expect(row?.prepaid).toBeNull()
		expect(row?.tallies.map((tally) => tally.label)).toEqual(["income.section40_1"])
		expect(row?.tallies[0]?.amount).toBe("900000.00")
	})

	test("shows a non-zero prepaid as the CLI stated it", () => {
		const [row] = currentCarryIn([{ ...RECORD, prepaid: "1500.00" }], year(), true, AS_OF)
		expect(row?.prepaid).toBe("1500.00")
	})

	test("drops a record of another levy or another period", () => {
		const other: TaxYear = year({ levy: "th-2026-pit@partner" })
		expect(currentCarryIn([RECORD], other, true, AS_OF)).toEqual([])
		expect(currentCarryIn([RECORD], year({ from: "2027-01-01" }), true, AS_OF)).toEqual([])
	})

	test("draws nothing for a year that does not hold the As-of", () => {
		expect(currentCarryIn([RECORD], year(), false, AS_OF)).toEqual([])
		expect(currentCarryIn([RECORD], null, true, AS_OF)).toEqual([])
	})

	test("keeps an assumed empty record so its note shows", () => {
		const assumed: CarryInRecord = { ...RECORD, tallies: [], source: "assumed" }
		const [row] = currentCarryIn([assumed], year(), true, AS_OF)
		expect(row?.note).toBe("No income before 2026-12-01 is counted in the 2026 tax year.")
		expect(row?.tallies).toEqual([])
		expect(row?.prepaid).toBeNull()
	})

	test("draws nothing when every line and the prepaid are zero", () => {
		const empty: CarryInRecord = {
			...RECORD,
			tallies: [{ label: "income.section40_2", basis: "gross", amount: "0.00" }],
		}
		expect(currentCarryIn([empty], year(), true, AS_OF)).toEqual([])
	})
})
