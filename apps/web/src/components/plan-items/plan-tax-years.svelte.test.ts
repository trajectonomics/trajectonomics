import { afterEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import type { HouseholdDocument } from "../../lib/contract"
import { projectionRun } from "../../lib/view/compare/projection.test-support"
import { NO_PEOPLE, type PersonNames, personNames } from "../../lib/view/item-names"
import { walkedYear } from "../../lib/view/tax/brackets.test-support"
import PlanTaxYears from "./PlanTaxYears.svelte"

afterEach(() => setTestUrl("http://127.0.0.1/"))

const household: HouseholdDocument = {
	schemaVersion: 2,
	people: [
		{ id: "me", role: "holder", born: "1990-06", lifeExpectancy: 90 },
		{ id: "partner", role: "partner", born: "1992-02", lifeExpectancy: 88 },
	],
	anchors: [],
	owners: [],
}

function page(
	taxYears: readonly ReturnType<typeof walkedYear>[],
	people: PersonNames = NO_PEOPLE,
	over: Partial<Parameters<typeof projectionRun>[0]> = {},
): string {
	setTestUrl("http://127.0.0.1/projection/?demo=1&items=tax")
	return render(PlanTaxYears, {
		props: { run: projectionRun({ taxYears: [...taxYears], ...over }), people, claimsHolder: null },
	}).body
}

describe("the Plan's Tax tab", () => {
	test("draws the yearly table, both charts and the rate table for one Return", () => {
		const body = page([
			walkedYear(),
			walkedYear({ from: "2027-01-01" }),
			walkedYear({ from: "2028-01-01" }),
		])
		for (const text of [
			"Tax years, figures in THB",
			"Due and owed by tax year",
			"Taxable income by bracket",
			"Income, tax and rates by tax year",
			"How to read this chart",
		]) {
			expect(body).toContain(text)
		}
		expect(body).not.toContain("<h3")
		expect(body).toContain('href="/tax/?demo=1&amp;items=tax"')
		expect(body).toContain("This year's tax →")
	})

	test("heads one block per Return of a separate filing with the Tax page's names", () => {
		const body = page(
			[
				walkedYear({ filer: "me", levy: "th-2026-pit@me" }),
				walkedYear({ filer: "partner", levy: "th-2026-pit@partner" }),
			],
			personNames(household),
		)
		expect(body).toContain("<h3")
		expect(body).toContain(">You<")
		expect(body).toContain(">Your partner<")
		expect(body).toContain("th-2026-pit@me")
		expect(body).toContain("th-2026-pit@partner")
		expect(body.match(/Tax years, figures in THB/g)?.length).toBe(2)
	})

	test("keeps a refund's sign and explains the settled and partial marks", () => {
		const refund = walkedYear({ owed: "-12000.00", due: "0.00", prepaid: "12000.00" })
		const late = walkedYear({
			from: "2060-01-01",
			to: "2060-12-31",
			settlementDate: "2061-03-31",
			settled: false,
			partial: true,
		})
		const body = page([refund, late])
		expect(body).toContain(">Refund<")
		expect(body).toContain("−12,000.00")
		expect(body).toContain(">Settled<")
		expect(body).toContain(">Partial<")
		expect(body).toContain(
			"the settlement date falls inside the Projection, so its charge is included.",
		)
		expect(body).toContain(
			"the Projection ended before the period did, so the period is incomplete.",
		)
	})
})
