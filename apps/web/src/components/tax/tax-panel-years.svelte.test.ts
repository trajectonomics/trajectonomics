import { describe, expect, test } from "bun:test"
import { ok, projectionRun } from "../../lib/view/compare/projection.test-support"
import { walkedYear } from "../../lib/view/tax/brackets.test-support"
import { panel, year } from "./tax-panel.test-support"

const zero = { label: "income.section40_2", basis: "gross" as const, amount: "0.00" }
const paid = { label: "income.section40_1", basis: "gross" as const, amount: "850000.00" }
const carryIn = [
	{
		levy: "th-2026-pit",
		periodStart: "2026-01-01",
		tallies: [paid, zero],
		prepaid: "0.00",
		source: "flag" as const,
	},
	{
		levy: "th-2026-pit",
		periodStart: "2030-01-01",
		tallies: [{ ...paid, label: "future.income", amount: "5000.00" }],
		prepaid: "12000.00",
		source: "document" as const,
	},
]
const later = walkedYear({
	from: "2030-01-01",
	to: "2030-12-31",
	settlementDate: "2031-03-31",
	owed: "120000.00",
})

describe("TaxPanel: the Carry-in of the year in view", () => {
	test("echoes only the As-of year's non-zero lines, with no zero Prepaid", () => {
		const body = panel({ base: ok(projectionRun({ taxYears: [walkedYear()], carryIn })) })
		expect(body).toContain("Carry-in records")
		expect(body).toContain("income.section40_1")
		expect(body).not.toContain("income.section40_2")
		expect(body).not.toContain("future.income")
		expect(body).not.toContain(">Prepaid<")
	})

	test("shows Prepaid when the record states one", () => {
		const body = panel({
			base: ok(
				projectionRun({
					taxYears: [walkedYear()],
					carryIn: [{ ...carryIn[0]!, prepaid: "12000.00" }],
				}),
			),
		})
		expect(body).toContain(">Prepaid<")
		expect(body).toContain("12,000.00")
	})

	test("draws no article at a past ?at= year", () => {
		const body = panel(
			{
				base: ok(projectionRun({ taxYears: [walkedYear(), later], carryIn })),
			},
			"",
			{},
			{},
			{},
			"",
			["base"],
			"2030-06",
		)
		expect(body).not.toContain("Carry-in records")
		expect(body).toContain("Tax for 2030")
	})

	test("draws no article when every line of the As-of record is zero", () => {
		const empty = [{ ...carryIn[0]!, tallies: [zero] }]
		expect(
			panel({ base: ok(projectionRun({ taxYears: [walkedYear()], carryIn: empty })) }),
		).not.toContain("Carry-in records")
		expect(panel({ base: ok(projectionRun({ taxYears: [year()], carryIn })) })).not.toContain(
			"Carry-in records",
		)
	})

	test("leaves the yearly chart and table to the Plan's Tax tab", () => {
		const three = [year(), year({ from: "2027-01-01" }), year({ from: "2028-01-01" })]
		const body = panel({ base: ok(projectionRun({ taxYears: three })) })
		expect(body).not.toContain('id="tax-chart-title"')
		expect(body).toContain("Tax across every year →")
		expect(panel({ base: ok(projectionRun({ tax: "not_applied", taxYears: [] })) })).not.toContain(
			"Tax across every year →",
		)
	})
})
