import { describe, expect, test } from "bun:test"
import { plainYear, walkedYear } from "./brackets.test-support"
import { taxWalkEntries } from "./walk-entries"

describe("taxWalkEntries", () => {
	test("lays out the CLI's walk and tax due, with no figure of its own", () => {
		expect(taxWalkEntries(walkedYear())).toEqual([
			{
				kind: "total",
				key: "assessable",
				name: "Assessable income",
				amount: "560000.00",
				value: 560000,
			},
			{ kind: "step", key: "expenses", name: "Expenses", amount: "100000.00", value: 100000 },
			{ kind: "step", key: "allowances", name: "Allowances", amount: "60000.00", value: 60000 },
			{ kind: "total", key: "taxable", name: "Taxable income", amount: "400000.00", value: 400000 },
			{ kind: "result", key: "tax", name: "Tax due", amount: "17500.00", value: 17500 },
		])
	})

	test("returns null for a year the CLI did not walk", () => {
		expect(taxWalkEntries(plainYear())).toBeNull()
	})

	test("keeps a zero deduction as a zero-height step", () => {
		const year = walkedYear({ walk: { ...walkedYear().walk!, expenses: "0.00" } })
		const entries = taxWalkEntries(year)
		expect(entries?.[1]).toEqual({
			kind: "step",
			key: "expenses",
			name: "Expenses",
			amount: "0.00",
			value: 0,
		})
		expect(entries?.[3]?.amount).toBe("400000.00")
	})
})
