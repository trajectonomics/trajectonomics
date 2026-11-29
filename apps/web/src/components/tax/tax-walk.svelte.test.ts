import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import { AMOUNT_MASK } from "../../lib/format"
import { ok, projectionRun } from "../../lib/view/compare/projection.test-support"
import { plainYear, walkedYear } from "../../lib/view/tax/brackets.test-support"
import { taxWalkEntries } from "../../lib/view/tax/walk-entries"
import TaxWalk from "./TaxWalk.svelte"
import { panel } from "./tax-panel.test-support"

const NEXT = { from: "2027-01-01", to: "2027-12-31", settlementDate: "2028-03-31" }

function page(taxYears = [walkedYear(), walkedYear(NEXT)]): string {
	return panel({ base: ok(projectionRun({ taxYears })) })
}

describe("the Tax page when the CLI walked the tax", () => {
	test("shows the walk, the brackets with the top rate marked, and the room to the next rate", () => {
		const body = page()
		expect(body).toContain("From income to taxable income")
		expect(body).toContain("Your brackets")
		expect(body).toContain("Your top rate")
		expect(body).toContain("more taxable income before the next rate")
		expect(body).toContain("100,000.00")
	})

	test("names the two rates beside the pyramid, before the walk", () => {
		const body = page()
		expect(body).toContain("data-tax-pyramid-facts")
		expect(body).toContain("Top rate")
		expect(body).toContain("3.12% of income paid in tax")
		expect(body).not.toContain("What this rate means")
		expect(body.indexOf("data-tax-pyramid-facts")).toBeLessThan(
			body.indexOf("From income to taxable income"),
		)
	})

	test("shows the CLI's note above the brackets", () => {
		const note = "The minimum tax applied: 6,000.00 (Section 48(2))."
		const body = page([walkedYear({ notes: [note] })])
		expect(body).toContain(note)
		expect(body.indexOf(note)).toBeLessThan(body.indexOf("Your brackets"))
	})

	test("lists the note alone when the CLI left the brackets and the top rate out", () => {
		const note = "The brackets do not set this year's tax."
		const { brackets: _b, marginalRateBps: _m, toNextBracket: _t, ...rest } = walkedYear()
		const body = page([{ ...rest, notes: [note] }])
		expect(body).toContain(note)
		expect(body).not.toContain("Your brackets")
		expect(body).not.toContain("The rate on the last baht")
		expect(body).not.toContain("Taxable income by bracket")
	})

	test("links to the allowances page", () => {
		const body = page()
		expect(body).toContain("Lower it with allowances")
		expect(body).toContain('href="/optimize/allowances/"')
	})

	test("charts every year by bracket, labelled future money, and tables each year's rates", () => {
		const body = page()
		expect(body).toContain('id="tax-bracket-chart-title"')
		expect(body).toContain("Future money")
		expect(body).toContain("Share of income paid")
		expect(body).toContain("Income, tax and rates by tax year")
		expect(body).toContain(">2027<")
		expect(body).toContain("How to read this chart")
		expect(body).toContain("fill-accent/20")
	})

	test("leaves out the room to the next rate in the highest bracket", () => {
		const { toNextBracket: _room, ...top } = walkedYear()
		expect(page([top])).not.toContain("more taxable income before the next rate")
	})

	test("lays its figures out to wrap on a phone: facts stack, and bars are a percent of the row", () => {
		const body = page()
		expect(body).toContain("sm:flex-row")
		expect(body).toContain("width: 100%")
		expect(body).not.toMatch(/min-w-\[\d/)
	})
})

describe("the Tax walk waterfall", () => {
	test("draws the walk as a picture and keeps every exact figure in view under it", () => {
		const body = page()
		expect(body).toContain("data-waterfall")
		expect(body).toContain('data-waterfall-column="result"')
		expect(body).toContain("Tax due: 17500.00 THB")
		expect(body).not.toContain('<dl class="sr-only"')
		expect(body).toContain("Less expenses")
	})

	test("Hide amounts masks every label", () => {
		const entries = taxWalkEntries(walkedYear())
		if (entries === null) throw new Error("the fixture has a walk")
		preferences.hidden = true
		let body = ""
		try {
			body = render(TaxWalk, { props: { lines: [], entries, currency: "THB" } }).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain(AMOUNT_MASK)
		expect(body).toContain("Assessable income: amount hidden")
		expect(body).not.toContain("560000.00")
		expect(body).not.toContain("560k")
	})
})

describe("the Tax page for hand-written tax rules", () => {
	test("shows the page as it was, with no new section and no error", () => {
		const body = page([plainYear(), plainYear(NEXT)])
		for (const text of [
			"This tax year",
			"Your brackets",
			"Lower it with allowances",
			"Taxable income by bracket",
			"Income, tax and rates by tax year",
			"Not stated",
		]) {
			expect(body).not.toContain(text)
		}
		expect(body).toContain("Tax years, figures in THB")
		expect(body).not.toContain('role="alert"')
	})
})
