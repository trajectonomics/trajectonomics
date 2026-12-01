import { describe, expect, test } from "bun:test"
import type { SetupRefusal } from "../../edit/setup-refusal"
import { drawnRows, refusalOnForm } from "./work-refusal"

const INCOME = {
	id: "in-1",
	label: "Salary",
	amount: "30000",
	frequency: "monthly",
	earned: true,
	owner: "me",
}

function refusedAt(row: string | null): SetupRefusal {
	return { row, message: "Refused.", hint: null, fromCli: true }
}

describe("where step Work shows a refusal", () => {
	const drawn = drawnRows([INCOME as never], [{ person: "me", amount: "15000" }])

	test("on the income or pot row the page draws", () => {
		expect(refusalOnForm(refusedAt("in-1"), drawn)).toBe(false)
		expect(refusalOnForm(refusedAt("pot-me"), drawn)).toBe(false)
	})

	test("above Next for a cost, a person, the stop age, a tax flag or no row", () => {
		for (const row of ["out-2", "me", "stop", "--social-security", null]) {
			expect(refusalOnForm(refusedAt(row), drawn)).toBe(true)
		}
	})

	test("above Next for a pot row while the pot is not asked", () => {
		expect(refusalOnForm(refusedAt("pot-me"), drawnRows([INCOME as never], null))).toBe(true)
	})

	test("nowhere without a refusal", () => {
		expect(refusalOnForm(null, drawn)).toBe(false)
	})
})
